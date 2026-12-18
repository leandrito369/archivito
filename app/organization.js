/* Archivito 0.5A — organización avanzada (RF-21 sobre->carta->hojas, RF-22 colecciones, RF-23 procedencia).
   Módulo puro, sin dependencias, sin acceso a red ni mutación de registros originales. */
(function initArchivitoOrganization(root) {
  "use strict";

  const MAX_COLLECTIONS = 10;
  const MAX_COLLECTION_LENGTH = 60;
  const MAX_PLACE_LENGTH = 120;
  const MAX_DATE_APPROX_LENGTH = 60;
  const MAX_ENVELOPE_ID_LENGTH = 200;
  const MAX_ENVELOPE_ORDER = 99;

  const CONDITIONS = Object.freeze(["excellent", "good", "worn", "fragile"]);
  const CONDITION_SET = new Set(CONDITIONS);
  const CONDITION_LABELS = Object.freeze({
    excellent: "Impecable",
    good: "Bueno",
    worn: "Con desgaste / dobleces",
    fragile: "Frágil",
  });

  const DATE_PRECISIONS = Object.freeze(["exact", "month", "year", "approx"]);
  const DATE_PRECISION_SET = new Set(DATE_PRECISIONS);
  const DATE_PRECISION_LABELS = Object.freeze({
    exact: "Fecha exacta",
    month: "Mes y año",
    year: "Solo año",
    approx: "Fecha aproximada",
  });

  const MONTHS_ES = Object.freeze([
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ]);

  function normalizeCollectionKey(name) {
    return typeof name === "string" ? name.trim().toLocaleLowerCase("es") : "";
  }

  function sanitizeCollections(raw) {
    let items;
    if (Array.isArray(raw)) {
      items = raw;
    } else if (typeof raw === "string") {
      items = raw.split(",");
    } else {
      return [];
    }
    const seen = new Set();
    const out = [];
    for (const entry of items) {
      if (out.length >= MAX_COLLECTIONS) {
        break;
      }
      if (typeof entry !== "string") {
        continue;
      }
      const clean = entry.trim().slice(0, MAX_COLLECTION_LENGTH).trim();
      if (!clean) {
        continue;
      }
      const key = normalizeCollectionKey(clean);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }

  function sanitizePlace(raw) {
    return typeof raw === "string" ? raw.trim().slice(0, MAX_PLACE_LENGTH).trim() : "";
  }

  function sanitizeCondition(raw) {
    return typeof raw === "string" && CONDITION_SET.has(raw) ? raw : null;
  }

  function sanitizeDatePrecision(raw) {
    return typeof raw === "string" && DATE_PRECISION_SET.has(raw) ? raw : "exact";
  }

  function sanitizeDateApprox(raw) {
    return typeof raw === "string" ? raw.trim().slice(0, MAX_DATE_APPROX_LENGTH).trim() : "";
  }

  function sanitizeEnvelopeId(raw, recordId = null, recordKind = null) {
    if (recordKind === "envelope" || typeof raw !== "string") {
      return null;
    }
    const clean = raw.trim();
    if (!clean || clean.length > MAX_ENVELOPE_ID_LENGTH) {
      return null;
    }
    if (recordId && clean === recordId) {
      return null;
    }
    return clean;
  }

  function sanitizeEnvelopeOrder(raw, envelopeId = null) {
    if (!envelopeId || raw === null || raw === undefined || raw === "") {
      return null;
    }
    const num = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isSafeInteger(num) || num < 1 || num > MAX_ENVELOPE_ORDER) {
      return null;
    }
    return num;
  }

  function sanitizeOrganizationFields(raw) {
    const id = typeof raw?.id === "string" ? raw.id : null;
    const kind = typeof raw?.kind === "string" ? raw.kind : null;
    const envelopeId = sanitizeEnvelopeId(raw?.envelopeId, id, kind);
    return {
      collections: sanitizeCollections(raw?.collections),
      place: sanitizePlace(raw?.place),
      condition: sanitizeCondition(raw?.condition),
      datePrecision: sanitizeDatePrecision(raw?.datePrecision),
      dateApprox: sanitizeDateApprox(raw?.dateApprox),
      envelopeId,
      envelopeOrder: sanitizeEnvelopeOrder(raw?.envelopeOrder, envelopeId),
    };
  }

  function isActiveRecord(record) {
    return Boolean(record && typeof record === "object" && !record.deletedAt && !record.purgedAt);
  }

  function isEnvelope(record) {
    return record?.kind === "envelope";
  }

  function canBePlacedInEnvelope(record) {
    return Boolean(record && record.kind !== "envelope");
  }

  function compareOrderValues(a, b) {
    const aHas = Number.isSafeInteger(a);
    const bHas = Number.isSafeInteger(b);
    if (aHas && bHas) {
      return a - b;
    }
    if (aHas) {
      return -1;
    }
    if (bHas) {
      return 1;
    }
    return 0;
  }

  function compareEnvelopeItems(a, b) {
    const byOrder = compareOrderValues(a?.envelopeOrder, b?.envelopeOrder);
    if (byOrder !== 0) {
      return byOrder;
    }
    const aDate = String(a?.date || "9999-99-99");
    const bDate = String(b?.date || "9999-99-99");
    if (aDate !== bDate) {
      return aDate.localeCompare(bDate);
    }
    const aCreated = String(a?.createdAt || "");
    const bCreated = String(b?.createdAt || "");
    if (aCreated !== bCreated) {
      return aCreated.localeCompare(bCreated);
    }
    return String(a?.title || "").localeCompare(String(b?.title || ""), "es");
  }

  function getActiveEnvelopeIds(records) {
    const ids = new Set();
    if (!Array.isArray(records)) {
      return ids;
    }
    for (const rec of records) {
      if (isActiveRecord(rec) && isEnvelope(rec) && typeof rec.id === "string" && rec.id) {
        ids.add(rec.id);
      }
    }
    return ids;
  }

  function getEnvelopeContents(records, envelopeId) {
    if (!Array.isArray(records) || typeof envelopeId !== "string" || !envelopeId) {
      return [];
    }
    const items = [];
    for (const rec of records) {
      if (
        isActiveRecord(rec) &&
        canBePlacedInEnvelope(rec) &&
        rec.envelopeId === envelopeId &&
        rec.id !== envelopeId
      ) {
        items.push(rec);
      }
    }
    return items.toSorted(compareEnvelopeItems);
  }

  function buildEnvelopeContentsMap(records) {
    const activeEnvelopes = getActiveEnvelopeIds(records);
    const map = new Map();
    for (const envId of activeEnvelopes) {
      map.set(envId, []);
    }
    if (!Array.isArray(records)) {
      return map;
    }
    for (const rec of records) {
      if (
        isActiveRecord(rec) &&
        canBePlacedInEnvelope(rec) &&
        rec.envelopeId &&
        rec.id !== rec.envelopeId &&
        map.has(rec.envelopeId)
      ) {
        map.get(rec.envelopeId).push(rec);
      }
    }
    for (const [envId, list] of map.entries()) {
      map.set(envId, list.toSorted(compareEnvelopeItems));
    }
    return map;
  }

  function getParentEnvelope(records, record) {
    if (!Array.isArray(records) || !record || !canBePlacedInEnvelope(record) || !record.envelopeId) {
      return null;
    }
    if (record.envelopeId === record.id) {
      return null;
    }
    for (const candidate of records) {
      if (candidate?.id === record.envelopeId && isActiveRecord(candidate) && isEnvelope(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function wouldCreateEnvelopeCycle(records, recordId, candidateEnvelopeId) {
    if (typeof candidateEnvelopeId !== "string" || !candidateEnvelopeId) {
      return true;
    }
    if (recordId && recordId === candidateEnvelopeId) {
      return true;
    }
    if (!Array.isArray(records)) {
      return true;
    }
    const byId = new Map(records.filter(r => r && typeof r.id === "string").map(r => [r.id, r]));
    const source = recordId ? byId.get(recordId) : null;
    if (source && isEnvelope(source)) {
      return true;
    }
    const target = byId.get(candidateEnvelopeId);
    if (!target || !isActiveRecord(target) || !isEnvelope(target)) {
      return true;
    }
    const visited = new Set(recordId ? [recordId] : []);
    let cursor = target;
    while (cursor) {
      if (visited.has(cursor.id)) {
        return true;
      }
      visited.add(cursor.id);
      cursor = cursor.envelopeId ? byId.get(cursor.envelopeId) : null;
    }
    return false;
  }

  function isHiddenInGeneralLibrary(record, activeEnvelopeIds, options = {}) {
    const view = options.view || "all";
    if (view !== "all" && view !== "timeline") {
      return false;
    }
    if (String(options.query || "").trim()) {
      return false;
    }
    if (String(options.collectionFilter || "").trim()) {
      return false;
    }
    if (options.authorFilter && options.authorFilter !== "all") {
      return false;
    }
    if (!record || !canBePlacedInEnvelope(record) || !record.envelopeId) {
      return false;
    }
    return Boolean(activeEnvelopeIds?.has(record.envelopeId));
  }

  function sortKeyForCover(record) {
    return String(record?.date || record?.createdAt || "");
  }

  function listCollections(records) {
    if (!Array.isArray(records)) {
      return [];
    }
    const groups = new Map();
    for (const rec of records) {
      if (!isActiveRecord(rec)) {
        continue;
      }
      const cols = sanitizeCollections(rec.collections);
      for (const name of cols) {
        const key = normalizeCollectionKey(name);
        const dateKey = sortKeyForCover(rec);
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, { key, name, count: 1, coverRecord: rec, latestDate: dateKey });
        } else {
          existing.count += 1;
          if (dateKey > existing.latestDate) {
            existing.latestDate = dateKey;
            existing.coverRecord = rec;
          }
        }
      }
    }
    return Array.from(groups.values()).toSorted((a, b) => {
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return a.name.localeCompare(b.name, "es");
    });
  }

  function recordBelongsToCollection(record, collectionName) {
    const wanted = normalizeCollectionKey(collectionName);
    if (!wanted || !record) {
      return false;
    }
    return sanitizeCollections(record.collections).some(name => normalizeCollectionKey(name) === wanted);
  }

  function conditionLabel(condition) {
    return typeof condition === "string" && Object.hasOwn(CONDITION_LABELS, condition)
      ? CONDITION_LABELS[condition]
      : "";
  }

  function formatMonthYearEs(dateStr) {
    const match = /^(\d{4})-(\d{2})/.exec(String(dateStr || ""));
    if (!match) {
      return "";
    }
    const monthIndex = Number(match[2]) - 1;
    if (monthIndex < 0 || monthIndex > 11) {
      return match[1];
    }
    const month = MONTHS_ES[monthIndex];
    return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${match[1]}`;
  }

  function formatDateDisplay(record, formatExactDateFn = null) {
    const precision = sanitizeDatePrecision(record?.datePrecision);
    const date = typeof record?.date === "string" ? record.date.trim() : "";
    const approx = sanitizeDateApprox(record?.dateApprox);
    if (precision === "approx") {
      if (approx) {
        return approx;
      }
      return date ? `c. ${date}` : "";
    }
    if (precision === "year" && /^\d{4}/.test(date)) {
      return date.slice(0, 4);
    }
    if (precision === "month") {
      const formatted = formatMonthYearEs(date);
      if (formatted) {
        return formatted;
      }
    }
    if (date) {
      return typeof formatExactDateFn === "function" ? formatExactDateFn(date) : date;
    }
    return approx;
  }

  function formatProvenanceParts(record, formatExactDateFn = null) {
    const parts = [];
    const dateText = formatDateDisplay(record, formatExactDateFn);
    if (dateText) {
      parts.push(dateText);
    }
    const place = sanitizePlace(record?.place);
    if (place) {
      parts.push(place);
    }
    if (record?.from) {
      parts.push(`De: ${record.from}`);
    }
    if (record?.to) {
      parts.push(`Para: ${record.to}`);
    }
    const cond = conditionLabel(record?.condition);
    if (cond) {
      parts.push(`Estado: ${cond}`);
    }
    return parts;
  }

  const MAX_TRANSCRIPT_LENGTH = 12000;

  function sanitizeTranscript(value) {
    if (typeof value !== "string") {
      return "";
    }
    const bounded = value.slice(0, MAX_TRANSCRIPT_LENGTH);
    return bounded.trim() ? bounded : "";
  }

  function collectRecordTranscripts(record) {
    if (!Array.isArray(record?.pages)) {
      return [];
    }
    const texts = [];
    for (const page of record.pages) {
      const front = sanitizeTranscript(page?.frontTranscript);
      const back = sanitizeTranscript(page?.backTranscript);
      if (front) {
        texts.push(front);
      }
      if (back) {
        texts.push(back);
      }
    }
    return texts;
  }

  function countRecordTranscripts(record) {
    return collectRecordTranscripts(record).length;
  }

  function buildSearchHaystack(record, extra = {}) {
    if (!record) {
      return "";
    }
    const parts = [
      record.title,
      record.from,
      record.to,
      record.note,
      record.place,
      record.dateApprox,
      conditionLabel(record.condition),
      ...(Array.isArray(record.tags) ? record.tags : []),
      ...sanitizeCollections(record.collections),
      ...collectRecordTranscripts(record),
      extra.envelopeTitle,
      extra.authorLabel,
    ];
    return parts.filter(Boolean).join(" ").toLocaleLowerCase("es");
  }

  const api = Object.freeze({
    MAX_COLLECTIONS,
    MAX_COLLECTION_LENGTH,
    MAX_PLACE_LENGTH,
    MAX_DATE_APPROX_LENGTH,
    MAX_ENVELOPE_ID_LENGTH,
    MAX_ENVELOPE_ORDER,
    MAX_TRANSCRIPT_LENGTH,
    CONDITIONS,
    CONDITION_LABELS,
    DATE_PRECISIONS,
    DATE_PRECISION_LABELS,
    normalizeCollectionKey,
    sanitizeCollections,
    sanitizePlace,
    sanitizeCondition,
    sanitizeDatePrecision,
    sanitizeDateApprox,
    sanitizeEnvelopeId,
    sanitizeEnvelopeOrder,
    sanitizeOrganizationFields,
    sanitizeTranscript,
    collectRecordTranscripts,
    countRecordTranscripts,
    isActiveRecord,
    isEnvelope,
    canBePlacedInEnvelope,
    compareEnvelopeItems,
    getActiveEnvelopeIds,
    getEnvelopeContents,
    buildEnvelopeContentsMap,
    getParentEnvelope,
    wouldCreateEnvelopeCycle,
    isHiddenInGeneralLibrary,
    listCollections,
    recordBelongsToCollection,
    conditionLabel,
    formatDateDisplay,
    formatProvenanceParts,
    buildSearchHaystack,
  });

  root.ArchivitoOrganization = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis === "object" ? globalThis : this);
