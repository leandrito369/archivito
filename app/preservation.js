/* Archivito 0.4B — preservación local: SHA-256 persistido por cara, detector de duplicados
   y papelera / borrado recuperable. Sin DOM, sin red ni escrituras directas en IndexedDB.
   Compatible con navegador (globalThis) y Node (CommonJS). */
(function (root) {
  "use strict";

  const HEX_SHA256 = /^[0-9a-f]{64}$/;
  const ORIGINAL_SIDES = Object.freeze(["front", "back"]);
  const ALL_SIDES = Object.freeze(["front", "back", "frontDerived", "backDerived"]);

  function isSha256Hex(value) {
    return typeof value === "string" && HEX_SHA256.test(value);
  }

  function validSha256OrNull(value) {
    return isSha256Hex(value) ? value : null;
  }

  function shortHash(hex) {
    return isSha256Hex(hex) ? `${hex.slice(0, 8)}…${hex.slice(-6)}` : "";
  }

  function hashKeyFor(side) {
    return `${side}Sha256`;
  }

  function isBlobLike(value) {
    return value != null && typeof value === "object" && typeof value.arrayBuffer === "function";
  }

  function isValidIsoDate(value) {
    return typeof value === "string" && value.length >= 10 && value.length <= 40 && Number.isFinite(Date.parse(value));
  }

  function isTrashed(record) {
    return isValidIsoDate(record?.deletedAt);
  }

  function pagesOfRecord(record) {
    if (Array.isArray(record?.pages) && record.pages.length) return record.pages;
    if (record?.front || record?.back) {
      return [{ id: "legacy", front: record.front || null, back: record.back || null, thumb: record.thumb || null }];
    }
    return [];
  }

  function toBufferBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new Error("Entrada binaria inválida para SHA-256.");
  }

  async function sha256Bytes(input) {
    if (!root.crypto?.subtle) {
      throw new Error("Web Crypto no está disponible para calcular SHA-256.");
    }
    const bytes = toBufferBytes(input);
    const digest = new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
  }

  async function sha256Blob(blob) {
    if (!isBlobLike(blob)) throw new Error("Se esperaba una fotografía Blob para calcular SHA-256.");
    return sha256Bytes(await blob.arrayBuffer());
  }

  async function resolveSideHash(page, previousPage, side) {
    const key = hashKeyFor(side);
    const blob = page[side];
    if (!isBlobLike(blob)) {
      return [key, null];
    }
    if (previousPage && previousPage[side] === blob && isSha256Hex(previousPage[key])) {
      return [key, previousPage[key]];
    }
    return [key, await sha256Blob(blob)];
  }

  async function stampPageHashes(page, previousPage = null) {
    if (!page || typeof page !== "object") {
      throw new Error("Hoja inválida para calcular hashes.");
    }
    const entries = await Promise.all(ALL_SIDES.map(side => resolveSideHash(page, previousPage, side)));
    return { ...page, ...Object.fromEntries(entries) };
  }

  async function stampRecordHashes(record, previousRecord = null) {
    if (!record || typeof record !== "object") throw new Error("Recuerdo inválido para calcular hashes.");
    const sourcePages = pagesOfRecord(record);
    const prevById = new Map();
    for (const prev of pagesOfRecord(previousRecord)) {
      if (prev && typeof prev.id === "string") prevById.set(prev.id, prev);
    }
    const pages = [];
    for (const page of sourcePages) {
      pages.push(await stampPageHashes(page, prevById.get(page.id) || null));
    }
    return { ...record, pages };
  }

  function applyVerifiedManifestHashes(record, manifest) {
    if (!record || !manifest || record.id !== manifest.id || !Array.isArray(manifest.pages)) {
      throw new Error("Manifiesto incompatible para persistir hashes.");
    }
    const sourcePages = pagesOfRecord(record);
    if (sourcePages.length !== manifest.pages.length) {
      throw new Error("Cantidad de hojas del manifiesto incompatible.");
    }
    const pages = sourcePages.map((page, index) => {
      const entry = manifest.pages[index];
      if (!entry || entry.id !== page.id) throw new Error("Identificador de hoja incompatible en manifiesto.");
      const next = { ...page };
      for (const side of ALL_SIDES) {
        const key = hashKeyFor(side);
        const value = entry[side];
        if (value === null || value === undefined) {
          next[key] = null;
        } else if (isSha256Hex(value)) {
          next[key] = value;
        } else {
          throw new Error("Hash SHA-256 inválido en el manifiesto.");
        }
      }
      return next;
    });
    return { ...record, pages };
  }

  function recordNeedsHashBackfill(record) {
    for (const page of pagesOfRecord(record)) {
      for (const side of ALL_SIDES) {
        if (isBlobLike(page?.[side]) && !isSha256Hex(page[hashKeyFor(side)])) {
          return true;
        }
      }
    }
    return false;
  }

  async function verifyFaceIntegrity(record, page, pageIndex, side) {
    const expected = validSha256OrNull(page?.[hashKeyFor(side)]);
    const blob = page?.[side];
    if (!isBlobLike(blob)) {
      if (!expected) return { status: "empty" };
      return {
        status: "mismatch",
        mismatch: {
          recordId: record.id,
          title: String(record.title || "Sin título"),
          pageIndex,
          pageId: page.id || `p-${pageIndex}`,
          side,
          expected,
          actual: null
        }
      };
    }
    if (!expected) return { status: "missing" };
    const actual = await sha256Blob(blob);
    if (actual === expected) return { status: "verified" };
    return {
      status: "mismatch",
      mismatch: {
        recordId: record.id,
        title: String(record.title || "Sin título"),
        pageIndex,
        pageId: page.id || `p-${pageIndex}`,
        side,
        expected,
        actual
      }
    };
  }

  async function verifyRecordIntegrity(record) {
    const mismatches = [];
    let verifiedCount = 0;
    let missingCount = 0;
    const pages = pagesOfRecord(record);
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
      for (const side of ALL_SIDES) {
        const outcome = await verifyFaceIntegrity(record, pages[pageIndex], pageIndex, side);
        if (outcome.status === "verified") verifiedCount += 1;
        else if (outcome.status === "missing") missingCount += 1;
        else if (outcome.status === "mismatch") mismatches.push(outcome.mismatch);
      }
    }
    return { ok: mismatches.length === 0, verifiedCount, missingCount, mismatches };
  }

  async function verifyLibraryIntegrity(records) {
    if (!Array.isArray(records)) throw new Error("Lista de recuerdos inválida.");
    const mismatches = [];
    let verifiedCount = 0;
    let missingCount = 0;
    for (const record of records) {
      const result = await verifyRecordIntegrity(record);
      verifiedCount += result.verifiedCount;
      missingCount += result.missingCount;
      mismatches.push(...result.mismatches);
    }
    return {
      ok: mismatches.length === 0,
      totalRecords: records.length,
      verifiedCount,
      missingCount,
      mismatches
    };
  }

  function makeOccurrence(record, page, pageIndex, side, inTrash) {
    return {
      recordId: record.id,
      title: String(record.title || "Sin título"),
      date: String(record.date || ""),
      pageIndex,
      pageId: page.id || `p-${pageIndex}`,
      side,
      inTrash
    };
  }

  function indexOriginalPage(record, page, pageIndex, inTrash, state) {
    for (const side of ORIGINAL_SIDES) {
      const sha = validSha256OrNull(page?.[hashKeyFor(side)]);
      if (!sha) {
        if (isBlobLike(page?.[side])) state.missingOriginalHashes += 1;
        continue;
      }
      state.indexedOriginalFaces += 1;
      const list = state.byHash.get(sha);
      const entry = makeOccurrence(record, page, pageIndex, side, inTrash);
      if (list) list.push(entry);
      else state.byHash.set(sha, [entry]);
    }
  }

  function findDuplicateOriginals(records, { includeTrashed = false } = {}) {
    if (!Array.isArray(records)) throw new Error("Lista de recuerdos inválida.");
    const state = { byHash: new Map(), indexedOriginalFaces: 0, missingOriginalHashes: 0 };

    for (const record of records) {
      const trashed = isTrashed(record);
      if (trashed && !includeTrashed) continue;
      const pages = pagesOfRecord(record);
      for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
        indexOriginalPage(record, pages[pageIndex], pageIndex, trashed, state);
      }
    }

    const groups = [];
    let totalDuplicateFaces = 0;
    for (const [sha256, occurrences] of state.byHash.entries()) {
      if (occurrences.length < 2) continue;
      const distinctRecordIds = Array.from(new Set(occurrences.map(o => o.recordId)));
      totalDuplicateFaces += occurrences.length;
      groups.push({
        sha256,
        shortHash: shortHash(sha256),
        count: occurrences.length,
        occurrences,
        distinctRecordIds,
        sameRecordOnly: distinctRecordIds.length === 1
      });
    }
    groups.sort((a, b) => (b.count - a.count) || a.sha256.localeCompare(b.sha256));

    return {
      groups,
      totalGroups: groups.length,
      totalDuplicateFaces,
      indexedOriginalFaces: state.indexedOriginalFaces,
      missingOriginalHashes: state.missingOriginalHashes
    };
  }

  function isExcludedSlot(recordId, pageId, side, exclude) {
    return Boolean(
      exclude.excludeRecordId &&
      recordId === exclude.excludeRecordId &&
      exclude.excludePageId &&
      pageId === exclude.excludePageId &&
      exclude.excludeSide === side
    );
  }

  function matchRecordFaces(record, sha256, exclude, matches) {
    const trashed = isTrashed(record);
    const pages = pagesOfRecord(record);
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
      const page = pages[pageIndex];
      for (const side of ORIGINAL_SIDES) {
        if (isExcludedSlot(record.id, page.id, side, exclude)) continue;
        if (page?.[hashKeyFor(side)] === sha256) {
          matches.push(makeOccurrence(record, page, pageIndex, side, trashed));
        }
      }
    }
  }

  function findMatchesForHash(records, sha256, exclude = {}) {
    if (!Array.isArray(records) || !isSha256Hex(sha256)) return [];
    const matches = [];
    for (const record of records) {
      matchRecordFaces(record, sha256, exclude, matches);
    }
    return matches;
  }

  function partitionByTrash(records) {
    if (!Array.isArray(records)) throw new Error("Lista de recuerdos inválida.");
    const active = [];
    const trashed = [];
    for (const record of records) {
      if (isTrashed(record)) trashed.push(record);
      else active.push(record);
    }
    trashed.sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
    return { active, trashed };
  }

  function moveToTrash(record, nowIso = new Date().toISOString()) {
    if (!record || typeof record !== "object" || typeof record.id !== "string" || !record.id) {
      throw new Error("Recuerdo inválido para mover a la papelera.");
    }
    if (!isValidIsoDate(nowIso)) throw new Error("Fecha de eliminación inválida.");
    return { ...record, deletedAt: nowIso, updatedAt: nowIso };
  }

  function restoreFromTrash(record, nowIso = new Date().toISOString()) {
    if (!record || typeof record !== "object" || typeof record.id !== "string" || !record.id) {
      throw new Error("Recuerdo inválido para restaurar de la papelera.");
    }
    if (!isValidIsoDate(nowIso)) throw new Error("Fecha de restauración inválida.");
    return { ...record, deletedAt: null, updatedAt: nowIso };
  }

  root.ArchivitoPreservation = Object.freeze({
    HEX_SHA256,
    ORIGINAL_SIDES,
    ALL_SIDES,
    isSha256Hex,
    validSha256OrNull,
    shortHash,
    hashKeyFor,
    isValidIsoDate,
    isTrashed,
    sha256Bytes,
    sha256Blob,
    stampPageHashes,
    stampRecordHashes,
    applyVerifiedManifestHashes,
    recordNeedsHashBackfill,
    verifyRecordIntegrity,
    verifyLibraryIntegrity,
    findDuplicateOriginals,
    findMatchesForHash,
    partitionByTrash,
    moveToTrash,
    restoreFromTrash
  });
  if (typeof module !== "undefined" && module.exports) module.exports = root.ArchivitoPreservation;
})(typeof globalThis === "object" ? globalThis : this);
