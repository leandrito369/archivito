/* Archivito 0.5B (RF-26) — planificación pura de captura por cámara y carga en lote móvil.
   100 % local en el navegador, sin modificar originales ni dependencias externas. */
(function initBatchCapture(root) {
  "use strict";

  const MAX_PAGES_PER_RECORD = 25;
  const BATCH_MODES = Object.freeze({
    SINGLE: "single",
    FRONT_BACK: "front-back",
  });

  function normalizeBatchMode(mode) {
    return mode === BATCH_MODES.FRONT_BACK ? BATCH_MODES.FRONT_BACK : BATCH_MODES.SINGLE;
  }

  function sortBatchFiles(files) {
    if (!files) {
      return [];
    }
    const indexed = Array.from(files)
      .filter((file) => Boolean(file))
      .map((file, index) => ({
        file,
        index,
        name: typeof file.name === "string" ? file.name : "",
      }));
    indexed.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      return cmp !== 0 ? cmp : a.index - b.index;
    });
    return indexed.map((entry) => entry.file);
  }

  function clonePage(page) {
    return {
      ...page,
      front: page?.front ?? null,
      back: page?.back ?? null,
      thumb: page?.thumb ?? null,
      caption: typeof page?.caption === "string" ? page.caption : "",
    };
  }

  function createBlankPage(makeId) {
    return {
      id: typeof makeId === "function" ? makeId() : `page-${Date.now()}`,
      front: null,
      back: null,
      thumb: null,
      caption: "",
    };
  }

  function clearSideDerived(page, side) {
    page[`${side}Derived`] = null;
    page[`${side}Crop`] = null;
    page[`${side}Sha256`] = null;
    page[`${side}DerivedSha256`] = null;
    if (side === "front") {
      page.thumb = null;
    }
  }

  function findNextTargetSlot(pages, mode, maxPages, makeId) {
    const emptyIdx = pages.findIndex((p) => !p.front && !p.back);
    if (emptyIdx >= 0) {
      return { pageIndex: emptyIdx, side: "front" };
    }
    if (mode === BATCH_MODES.FRONT_BACK && pages.length > 0) {
      const lastIdx = pages.length - 1;
      if (pages[lastIdx].front && !pages[lastIdx].back) {
        return { pageIndex: lastIdx, side: "back" };
      }
    }
    if (pages.length >= maxPages) {
      return null;
    }
    pages.push(createBlankPage(makeId));
    return { pageIndex: pages.length - 1, side: "front" };
  }

  function planBatchPages(existingPages, incomingFiles, options = {}) {
    const mode = normalizeBatchMode(options.mode);
    const maxPages = Number.isInteger(options.maxPages) && options.maxPages > 0
      ? options.maxPages
      : MAX_PAGES_PER_RECORD;
    const makeId = options.makeId;
    const files = options.sort === false
      ? Array.from(incomingFiles || []).filter(Boolean)
      : sortBatchFiles(incomingFiles);

    const pages = Array.isArray(existingPages) ? existingPages.map(clonePage) : [];
    const assignments = [];
    let skippedOverflow = 0;

    for (const file of files) {
      const target = findNextTargetSlot(pages, mode, maxPages, makeId);
      if (!target) {
        skippedOverflow += 1;
        continue;
      }
      const page = pages[target.pageIndex];
      page[target.side] = file;
      clearSideDerived(page, target.side);
      assignments.push({ pageIndex: target.pageIndex, side: target.side, file });
    }

    if (pages.length === 0) {
      pages.push(createBlankPage(makeId));
    }

    return Object.freeze({
      pages,
      assignments,
      addedCount: assignments.length,
      skippedOverflow,
      mode,
    });
  }

  function formatBatchStatus(plan, options = {}) {
    if (!plan || plan.addedCount === 0) {
      if (plan?.skippedOverflow > 0) {
        return `Se alcanzó el límite máximo de ${MAX_PAGES_PER_RECORD} hojas por recuerdo.`;
      }
      return "No se agregaron fotografías.";
    }
    const overflowNote = plan.skippedOverflow > 0
      ? ` Se omitieron ${plan.skippedOverflow} por el límite de ${MAX_PAGES_PER_RECORD} hojas.`
      : "";
    if (options.camera && plan.addedCount === 1) {
      const first = plan.assignments[0];
      const sideLabel = first.side === "back" ? "reverso" : "frente";
      return `Foto capturada en hoja ${first.pageIndex + 1} (${sideLabel}).${overflowNote}`;
    }
    const touchedPages = new Set(plan.assignments.map((a) => a.pageIndex)).size;
    const modeLabel = plan.mode === BATCH_MODES.FRONT_BACK ? "frente y reverso" : "sólo frente";
    const fotoWord = plan.addedCount === 1 ? "foto" : "fotos";
    const hojaWord = touchedPages === 1 ? "hoja" : "hojas";
    return `Lote cargado: ${plan.addedCount} ${fotoWord} en ${touchedPages} ${hojaWord} (${modeLabel}).${overflowNote}`;
  }

  function sanitizeDefaultTitle(name) {
    if (typeof name !== "string") {
      return "Carta digitalizada";
    }
    const cleaned = name.replace(/\.[^.]+$/, "").trim().slice(0, 120);
    return cleaned || "Carta digitalizada";
  }

  function appendDigitizerQueue(existingItems, incomingFiles, options = {}) {
    const maxPages = Number.isInteger(options.maxPages) && options.maxPages > 0
      ? options.maxPages
      : MAX_PAGES_PER_RECORD;
    const files = options.sort === false
      ? Array.from(incomingFiles || []).filter(Boolean)
      : sortBatchFiles(incomingFiles);
    const items = Array.isArray(existingItems) ? existingItems.map((it) => ({ ...it })) : [];
    const makeId = options.makeId;
    let addedCount = 0;
    let skippedOverflow = 0;

    for (const file of files) {
      if (items.length >= maxPages) {
        skippedOverflow += 1;
        continue;
      }
      items.push({
        id: typeof makeId === "function" ? makeId() : `q-${items.length + 1}`,
        file,
        name: typeof file.name === "string" && file.name ? file.name : `foto-${items.length + 1}.jpg`,
        original: null,
        points: null,
        derived: null,
        thumb: null,
        frontSha256: null,
        frontDerivedSha256: null,
        crop: null,
        status: "pending",
      });
      addedCount += 1;
    }

    return Object.freeze({ items, addedCount, skippedOverflow });
  }

  function summarizeDigitizerQueue(items) {
    const list = Array.isArray(items) ? items : [];
    const total = list.length;
    const ready = list.filter((it) => it && it.status === "ready" && Boolean(it.derived)).length;
    const pending = total - ready;
    return Object.freeze({
      total,
      ready,
      pending,
      allReady: total > 0 && pending === 0,
      canSave: total > 0 && pending === 0,
    });
  }

  function buildMultiPageRecord({ id, title, items, now }) {
    if (!id || typeof id !== "string") {
      throw new Error("Falta un identificador válido para el recuerdo.");
    }
    const summary = summarizeDigitizerQueue(items);
    if (!summary.canSave) {
      throw new Error("Faltan hojas por enderezar antes de guardar el lote.");
    }
    const timestamp = now || new Date().toISOString();
    const pages = items.map((item, idx) => {
      if (!item.original || !item.derived || !item.thumb || !item.frontSha256 || !item.frontDerivedSha256) {
        throw new Error(`La hoja ${idx + 1} no tiene original, derivado o huella SHA-256 completos.`);
      }
      return {
        id: idx === 0 ? `p-${id}` : `p-${id}-${idx + 1}`,
        caption: "",
        front: item.original,
        back: null,
        thumb: item.thumb,
        frontDerived: item.derived,
        backDerived: null,
        frontSha256: item.frontSha256,
        backSha256: null,
        frontDerivedSha256: item.frontDerivedSha256,
        backDerivedSha256: null,
        frontCrop: item.crop,
        backCrop: null,
      };
    });
    const cleanTitle = typeof title === "string" && title.trim()
      ? title.trim().slice(0, 120)
      : sanitizeDefaultTitle(items[0].name);
    return {
      id,
      schemaVersion: 3,
      title: cleanTitle,
      kind: "letter",
      date: "",
      from: "",
      to: "",
      tags: [],
      note: "",
      favorite: false,
      deletedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      pages,
      front: pages[0].front,
      back: null,
      thumb: pages[0].thumb,
    };
  }

  const api = Object.freeze({
    MAX_PAGES_PER_RECORD,
    BATCH_MODES,
    normalizeBatchMode,
    sortBatchFiles,
    planBatchPages,
    formatBatchStatus,
    appendDigitizerQueue,
    summarizeDigitizerQueue,
    buildMultiPageRecord,
  });

  root.ArchivitoBatchCapture = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis === "object" ? globalThis : this);
