/* Archivito — contrato de respaldo v3: original + derivado por cada cara.
   Sin dependencias, sin servidor, sin escritura de IndexedDB.
   Compatibilidad: export v3, import v1/v2/v3. */
(function(root) {
  "use strict";
  const FORMAT = "nuestro-archivo-v3";
  const COPY_FIELDS = ["id","kind","title","date","from","to","note","tags",
    "favorite","createdAt","updatedAt"];
  const HEX64 = /^[0-9a-f]{64}$/;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const CONDITIONS = new Set(["excellent", "good", "worn", "fragile"]);
  const DATE_PRECISIONS = new Set(["exact", "month", "year", "approx"]);
  function shaOrNull(value) {
    return typeof value === "string" && HEX64.test(value) ? value : null;
  }
  function deletedAtOrNull(value) {
    return typeof value === "string" && value.length >= 10 && value.length <= 40 &&
      Number.isFinite(Date.parse(value)) ? value : null;
  }
  function authorRoleOrNull(value) {
    return value === "owner" || value === "editor" ? value : null;
  }
  function authorUserIdOrNull(value) {
    return typeof value === "string" && UUID.test(value) ? value : null;
  }
  function commentRoleOrNull(value) {
    return value === "owner" || value === "editor" || value === "local" ? value : null;
  }
  function sanitizeCollections(list) {
    if (!Array.isArray(list) || !list.length) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (out.length >= 10) break;
      if (typeof raw !== "string") continue;
      const clean = raw.trim().slice(0, 60).trim();
      if (!clean) continue;
      const key = clean.toLocaleLowerCase("es");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }
  function sanitizeTrimmedText(value, max) {
    return typeof value === "string" ? value.trim().slice(0, max).trim() : "";
  }
  function conditionOrNull(value) {
    return typeof value === "string" && CONDITIONS.has(value) ? value : null;
  }
  function datePrecisionOrExact(value) {
    return typeof value === "string" && DATE_PRECISIONS.has(value) ? value : "exact";
  }
  function envelopeIdOrNull(value, recordId, recordKind) {
    if (recordKind === "envelope" || typeof value !== "string") return null;
    const clean = value.trim();
    if (!clean || clean.length > 200 || (recordId && clean === recordId)) return null;
    return clean;
  }
  function envelopeOrderOrNull(value, envelopeId) {
    if (!envelopeId || value === null || value === undefined || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isSafeInteger(n) && n >= 1 && n <= 99 ? n : null;
  }
  function sanitizeComment(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = authorUserIdOrNull(raw.id);
    const authorRole = commentRoleOrNull(raw.authorRole);
    const createdAt = deletedAtOrNull(raw.createdAt);
    if (!id || !authorRole || !createdAt) return null;
    const deletedAt = deletedAtOrNull(raw.deletedAt);
    const updatedAt = deletedAtOrNull(raw.updatedAt);
    const authorUserId = authorUserIdOrNull(raw.authorUserId);
    const text = typeof raw.text === "string" ? raw.text.slice(0, 600) : "";
    if (!deletedAt && !text.trim()) return null;
    const clean = { id, authorRole, text: deletedAt ? "" : text, createdAt };
    if (authorUserId) clean.authorUserId = authorUserId;
    if (updatedAt) clean.updatedAt = updatedAt;
    if (deletedAt) clean.deletedAt = deletedAt;
    return clean;
  }
  function sanitizeComments(list) {
    if (!Array.isArray(list) || !list.length) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (out.length >= 100) break;
      const item = sanitizeComment(raw);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }
  function applyOrganizationMeta(result, record) {
    const collections = sanitizeCollections(record.collections);
    if (collections.length) result.collections = collections;
    const place = sanitizeTrimmedText(record.place, 120);
    if (place) result.place = place;
    const condition = conditionOrNull(record.condition);
    if (condition) result.condition = condition;
    const datePrecision = datePrecisionOrExact(record.datePrecision);
    if (datePrecision !== "exact") result.datePrecision = datePrecision;
    const dateApprox = sanitizeTrimmedText(record.dateApprox, 60);
    if (dateApprox) result.dateApprox = dateApprox;
    const envelopeId = envelopeIdOrNull(record.envelopeId, record.id, record.kind);
    if (envelopeId) result.envelopeId = envelopeId;
    const envelopeOrder = envelopeOrderOrNull(record.envelopeOrder, envelopeId);
    if (envelopeOrder !== null) result.envelopeOrder = envelopeOrder;
  }
  function copyMeta(record) {
    const result = {};
    for (const key of COPY_FIELDS) if (record[key] !== undefined) result[key] = record[key];
    const deletedAt = deletedAtOrNull(record.deletedAt);
    if (deletedAt) result.deletedAt = deletedAt;
    const authorRole = authorRoleOrNull(record.authorRole);
    if (authorRole) result.authorRole = authorRole;
    const authorUserId = authorUserIdOrNull(record.authorUserId);
    if (authorUserId) result.authorUserId = authorUserId;
    const comments = sanitizeComments(record.comments);
    if (comments.length) result.comments = comments;
    applyOrganizationMeta(result, record);
    return result;
  }
  const MAX_TRANSCRIPT = 12000;
  function sanitizeTranscript(value) {
    if (typeof value !== "string") return "";
    const bounded = value.slice(0, MAX_TRANSCRIPT);
    return bounded.trim() ? bounded : "";
  }
  function asPage(page, i) {
    return {
      id: page.id || "p-"+i,
      caption: String(page.caption || "").slice(0,200),
      front: page.front,
      back: page.back || null,
      thumb: page.thumb || null,
      frontDerived: page.frontDerived || null,
      backDerived: page.backDerived || null,
      frontCrop: page.frontCrop || null,
      backCrop: page.backCrop || null,
      frontSha256: shaOrNull(page.frontSha256),
      backSha256: shaOrNull(page.backSha256),
      frontDerivedSha256: shaOrNull(page.frontDerivedSha256),
      backDerivedSha256: shaOrNull(page.backDerivedSha256),
      frontTranscript: sanitizeTranscript(page.frontTranscript),
      backTranscript: sanitizeTranscript(page.backTranscript)
    };
  }
  function normalize(record) {
    const pages = Array.isArray(record.pages) && record.pages.length
      ? record.pages.map(asPage)
      : [asPage({id:"legacy",front:record.front,back:record.back,thumb:record.thumb},0)];
    const envelopeId = envelopeIdOrNull(record.envelopeId, record.id, record.kind);
    return {
      ...record,
      schemaVersion:record.schemaVersion>=3?3:2,
      deletedAt:deletedAtOrNull(record.deletedAt),
      authorRole:authorRoleOrNull(record.authorRole),
      authorUserId:authorUserIdOrNull(record.authorUserId),
      comments:sanitizeComments(record.comments),
      collections:sanitizeCollections(record.collections),
      place:sanitizeTrimmedText(record.place, 120),
      condition:conditionOrNull(record.condition),
      datePrecision:datePrecisionOrExact(record.datePrecision),
      dateApprox:sanitizeTrimmedText(record.dateApprox, 60),
      envelopeId,
      envelopeOrder:envelopeOrderOrNull(record.envelopeOrder, envelopeId),
      pages
    };
  }
  async function encodePage(page, blobToDataURL) {
    const [front, back, frontDerived, backDerived] = await Promise.all([
      blobToDataURL(page.front),
      page.back ? blobToDataURL(page.back) : null,
      page.frontDerived ? blobToDataURL(page.frontDerived) : null,
      page.backDerived ? blobToDataURL(page.backDerived) : null
    ]);
    const encoded = {
      id: page.id,
      caption: page.caption,
      front,
      back,
      frontDerived,
      backDerived,
      frontCrop: page.frontCrop,
      backCrop: page.backCrop
    };
    if (page.frontTranscript) encoded.frontTranscript = page.frontTranscript;
    if (page.backTranscript) encoded.backTranscript = page.backTranscript;
    return encoded;
  }
  async function encode(record, blobToDataURL) {
    const normalized = normalize(record);
    const pages = [];
    for (const page of normalized.pages) {
      pages.push(await encodePage(page, blobToDataURL));
    }
    return { ...copyMeta(normalized), pages };
  }
  function boundedText(x,max=100) {return String(x??"").slice(0,max);}
  function decodeDerivedSide(isV3, rawImage, rawCrop, dataToBlob) {
    if (!isV3 || !rawImage) {
      return { derived: null, crop: null };
    }
    const derived = dataToBlob(rawImage);
    return { derived, crop: derived ? (rawCrop || null) : null };
  }
  async function decodePage(p, i, format, { dataToBlob, validateImage, makeThumb }) {
    if (!p || typeof p !== "object") {
      throw new Error("Hoja inválida en el respaldo.");
    }
    const isV3 = format === FORMAT;
    const front = dataToBlob(p.front);
    const back = p.back ? dataToBlob(p.back) : null;
    const frontInfo = decodeDerivedSide(isV3, p.frontDerived, p.frontCrop, dataToBlob);
    const backInfo = decodeDerivedSide(isV3, p.backDerived, p.backCrop, dataToBlob);
    [front, back, frontInfo.derived, backInfo.derived].filter(Boolean).forEach(image => validateImage(image));
    const thumb = await makeThumb(frontInfo.derived || front);
    return {
      id: boundedText(p.id || "p-" + i, 120),
      caption: boundedText(p.caption, 200),
      front,
      back,
      frontDerived: frontInfo.derived,
      backDerived: backInfo.derived,
      frontCrop: frontInfo.crop,
      backCrop: backInfo.crop,
      frontSha256: null,
      backSha256: null,
      frontDerivedSha256: null,
      backDerivedSha256: null,
      frontTranscript: isV3 ? sanitizeTranscript(p.frontTranscript) : "",
      backTranscript: isV3 ? sanitizeTranscript(p.backTranscript) : "",
      thumb
    };
  }
  function buildDecodedRecord(item, format, pages) {
    const kinds = ["letter", "postcard", "envelope", "photo", "other"];
    const now = new Date().toISOString();
    const isV3 = format === FORMAT;
    const id = boundedText(item.id, 200);
    const kind = kinds.includes(item.kind) ? item.kind : "letter";
    const envelopeId = isV3 ? envelopeIdOrNull(item.envelopeId, id, kind) : null;
    return {
      id,
      schemaVersion: 3,
      kind,
      title: boundedText(item.title, 120),
      date: boundedText(item.date, 10),
      from: boundedText(item.from),
      to: boundedText(item.to),
      note: boundedText(item.note, 4000),
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 15).map(x => boundedText(x, 60)) : [],
      favorite: !!item.favorite,
      deletedAt: isV3 ? deletedAtOrNull(item.deletedAt) : null,
      authorRole: isV3 ? authorRoleOrNull(item.authorRole) : null,
      authorUserId: isV3 ? authorUserIdOrNull(item.authorUserId) : null,
      comments: isV3 ? sanitizeComments(item.comments) : [],
      collections: isV3 ? sanitizeCollections(item.collections) : [],
      place: isV3 ? sanitizeTrimmedText(item.place, 120) : "",
      condition: isV3 ? conditionOrNull(item.condition) : null,
      datePrecision: isV3 ? datePrecisionOrExact(item.datePrecision) : "exact",
      dateApprox: isV3 ? sanitizeTrimmedText(item.dateApprox, 60) : "",
      envelopeId,
      envelopeOrder: isV3 ? envelopeOrderOrNull(item.envelopeOrder, envelopeId) : null,
      createdAt: item.createdAt || now,
      updatedAt: now,
      pages,
      front: pages[0].front,
      back: pages[0].back,
      thumb: pages[0].thumb
    };
  }
  async function decode(item, format, dataToBlob, validateImage, makeThumb) {
    if (!item || typeof item !== "object" || !item.id || !item.title) {
      throw new Error("El respaldo contiene un recuerdo inválido.");
    }
    if (!["nuestro-archivo-v1", "nuestro-archivo-v2", FORMAT].includes(format)) {
      throw new Error("Versión de respaldo no compatible.");
    }
    const sourcePages = format === "nuestro-archivo-v1"
      ? [{ id: "legacy", front: item.front, back: item.back }]
      : item.pages;
    if (!Array.isArray(sourcePages) || sourcePages.length === 0 || sourcePages.length > 25) {
      throw new Error("Cantidad de hojas inválida.");
    }
    const pages = [];
    const tools = { dataToBlob, validateImage, makeThumb };
    for (const [i, p] of sourcePages.entries()) {
      pages.push(await decodePage(p, i, format, tools));
    }
    return buildDecodedRecord(item, format, pages);
  }
  function validateBackup(json) {
    if (!json || typeof json !== "object") throw new Error("Respaldo JSON inválido.");
    const format=json.format;
    const records=format==="nuestro-archivo-v1"?json.letters:json.records;
    if (!["nuestro-archivo-v1","nuestro-archivo-v2",FORMAT].includes(format) ||
        !Array.isArray(records)) throw new Error("El archivo no es un respaldo compatible (v1, v2 o v3).");
    if (records.length>1000) throw new Error("Demasiados recuerdos para importar.");
    return {format,records};
  }
  root.ArchivitoArchiveV3={FORMAT,normalize,encode,decode,validateBackup};
  if (typeof module!=="undefined"&&module.exports) module.exports=root.ArchivitoArchiveV3;
})(typeof globalThis==="object"?globalThis:this);
