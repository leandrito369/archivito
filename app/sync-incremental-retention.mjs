// CLOUD-03.5C3A. Pure, dry-run only. Never mutates records, deletes objects or
// authorizes deletion. Inputs must be complete and collected under an archive lock.
export const RETENTION = Object.freeze({
  recentRevisions: 10,
  recentDays: 30,
  trashDays: 30,
  stagingDays: 7,
  approvalGraceDays: 7,
  quotaBytes: 256 * 1024 * 1024
});
const DAY = 86400000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INTENT_STATES = new Set(["staging", "fenced"]);
const PLAN_KEYS = ["archiveId", "now", "complete", "revisions", "assets", "intents", "otherReservedBytes"];
const ASSET_KEYS = ["id", "memoryId", "bytes"];
const REVISION_KEYS = ["memoryId", "revision", "operationId", "committedAt", "pinned", "refs"];
const INTENT_KEYS = ["memoryId", "operationId", "state", "lastActivity", "leaseUntil", "inFlight", "refs"];

const uuid = x => typeof x === "string" && UUID.test(x);
const nat = x => Number.isSafeInteger(x) && x >= 0;
const fail = () => {
  throw new Error("Inventario de retención incompleto o inconsistente; limpieza bloqueada.");
};
const exact = (x, keys) =>
  x && typeof x === "object" && !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every(k => Object.hasOwn(x, k));

function time(x, now) {
  if (!nat(x) || x > now) fail();
  return x;
}

function sum(a, b) {
  const n = a + b;
  if (!nat(n)) fail();
  return n;
}

function quotaState(usedBytes, q) {
  if (usedBytes >= q) return "blocked";
  if (usedBytes >= Math.ceil(q * 0.85)) return "critical";
  if (usedBytes >= Math.ceil(q * 0.7)) return "warning";
  return "normal";
}

export function quotaStatus(usedBytes) {
  if (!nat(usedBytes)) fail();
  const q = RETENTION.quotaBytes;
  return {
    usedBytes,
    quotaBytes: q,
    state: quotaState(usedBytes, q),
    availableBytes: Math.max(0, q - usedBytes)
  };
}

function validatePlanInput(x) {
  const valid = exact(x, PLAN_KEYS) &&
    uuid(x.archiveId) &&
    nat(x.now) &&
    x.complete === true &&
    Array.isArray(x.revisions) &&
    Array.isArray(x.assets) &&
    Array.isArray(x.intents) &&
    nat(x.otherReservedBytes);
  if (!valid) fail();
}

function indexAssets(rawAssets, baseBytes) {
  const assets = new Map();
  let usedBytes = baseBytes;
  for (const a of rawAssets) {
    if (!exact(a, ASSET_KEYS) || !uuid(a.id) || !uuid(a.memoryId) || !nat(a.bytes) || a.bytes < 1 || assets.has(a.id)) {
      fail();
    }
    assets.set(a.id, a);
    usedBytes = sum(usedBytes, a.bytes);
  }
  return { assets, usedBytes };
}

function validateRefs(row, assets, allowMissing = false) {
  if (!Array.isArray(row.refs) || row.refs.length < 1 || row.refs.length > 100 || new Set(row.refs).size !== row.refs.length) {
    fail();
  }
  for (const id of row.refs) {
    if (!uuid(id)) fail();
    const a = assets.get(id);
    if ((!a && !allowMissing) || (a && a.memoryId !== row.memoryId)) fail();
  }
}

function collectHistories(rawRevisions, assets, now, ops) {
  const histories = new Map();
  const allRefs = new Set();
  for (const r of rawRevisions) {
    const valid = exact(r, REVISION_KEYS) &&
      uuid(r.memoryId) &&
      uuid(r.operationId) &&
      !ops.has(r.operationId) &&
      nat(r.revision) &&
      r.revision >= 1 &&
      typeof r.pinned === "boolean";
    if (!valid) fail();
    time(r.committedAt, now);
    validateRefs(r, assets);
    ops.add(r.operationId);
    const list = histories.get(r.memoryId) ?? [];
    list.push(r);
    histories.set(r.memoryId, list);
    for (const id of r.refs) allRefs.add(id);
  }
  return { histories, allRefs };
}

function protectionReasons(r, rank, now) {
  const reasons = [];
  if (rank === 0) reasons.push("head");
  if (r.revision === 1) reasons.push("original");
  if (rank < RETENTION.recentRevisions) reasons.push("recent-count");
  if (now - r.committedAt <= RETENTION.recentDays * DAY) reasons.push("recent-time");
  if (r.pinned) reasons.push("pinned");
  return reasons;
}

function classifyRevisions(histories, now) {
  const protectedRevisions = [];
  const eligibleRevisions = [];
  const protectedRefs = new Set();
  for (const list of histories.values()) {
    list.sort((a, b) => b.revision - a.revision);
    if (list.at(-1).revision !== 1 || new Set(list.map(r => r.revision)).size !== list.length) fail();
    // Non-contiguous history is allowed only because earlier pruning may have
    // occurred; the original revision and current head must remain available.
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const reasons = protectionReasons(r, i, now);
      const item = { memoryId: r.memoryId, revision: r.revision, operationId: r.operationId };
      if (reasons.length) {
        protectedRevisions.push({ ...item, reasons });
        for (const id of r.refs) protectedRefs.add(id);
      } else {
        eligibleRevisions.push(item);
      }
    }
  }
  return { protectedRevisions, eligibleRevisions, protectedRefs };
}

function collectIntents(rawIntents, assets, now, ops) {
  const fenceCandidates = [];
  const fencedCandidates = [];
  const intentRefs = new Set();
  for (const i of rawIntents) {
    const valid = exact(i, INTENT_KEYS) &&
      uuid(i.memoryId) &&
      uuid(i.operationId) &&
      !ops.has(i.operationId) &&
      INTENT_STATES.has(i.state) &&
      typeof i.inFlight === "boolean" &&
      nat(i.leaseUntil);
    if (!valid) fail();
    time(i.lastActivity, now);
    validateRefs(i, assets, true);
    ops.add(i.operationId);
    // Until actual cleanup finalizes, even fenced intent references protect assets.
    for (const id of i.refs) intentRefs.add(id);
    const expired = now - i.lastActivity >= RETENTION.stagingDays * DAY && i.leaseUntil <= now && !i.inFlight;
    if (expired) {
      (i.state === "fenced" ? fencedCandidates : fenceCandidates).push(i.operationId);
    }
  }
  return { fenceCandidates, fencedCandidates, intentRefs };
}

function classifyAssets(assets, allRefs, protectedRefs, intentRefs) {
  const potentialAssets = [];
  const quarantinedAssets = [];
  let potentialBytes = 0;
  for (const [id, a] of assets) {
    // Unknown orphans are investigated, never automatically reclaimed.
    if (!allRefs.has(id) && !intentRefs.has(id)) {
      quarantinedAssets.push(id);
    } else if (allRefs.has(id) && !protectedRefs.has(id) && !intentRefs.has(id)) {
      potentialAssets.push(id);
      potentialBytes = sum(potentialBytes, a.bytes);
    }
  }
  return { potentialAssets, potentialBytes, quarantinedAssets };
}

// "complete" is an assertion by a trusted future inventory adapter, not proof.
// All committed revisions, stored assets and live/staged intent references are required.
// Trash and final erasure are separate lifecycle operations, never inferred here.
export function planRetention(input) {
  const x = structuredClone(input);
  validatePlanInput(x);
  const now = x.now;
  const ops = new Set();
  const { assets, usedBytes } = indexAssets(x.assets, x.otherReservedBytes);
  const { histories, allRefs } = collectHistories(x.revisions, assets, now, ops);
  const { protectedRevisions, eligibleRevisions, protectedRefs } = classifyRevisions(histories, now);
  const { fenceCandidates, fencedCandidates, intentRefs } = collectIntents(x.intents, assets, now, ops);
  const { potentialAssets, potentialBytes, quarantinedAssets } = classifyAssets(assets, allRefs, protectedRefs, intentRefs);
  return {
    archiveId: x.archiveId,
    protectedRevisions,
    eligibleRevisions,
    potentialAssets,
    potentialBytes,
    quarantinedAssets,
    fenceCandidates,
    fencedCandidates,
    quota: quotaStatus(usedBytes),
    deletionAuthorized: false
  };
}
