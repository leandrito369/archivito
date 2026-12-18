// CLOUD-07 (PR 3/3): fusión determinista de comentarios cifrados sin conflicto manual
// cuando dos dispositivos solo difieren en el hilo de comentarios del mismo recuerdo.
import { sha256Hex } from "./shared-crypto.mjs";
import { isValidComment } from "./sync-v3-contract.mjs";

const MAX_COMMENTS = 100;
const SIDES = ["front", "back", "frontDerived", "backDerived"];
const SCALAR_FIELDS = ["kind", "title", "date", "from", "to", "note"];

function normalizeComment(comment) {
  const normalized = {
    id: comment.id,
    authorRole: comment.authorRole,
    text: comment.text,
    createdAt: comment.createdAt,
  };
  if (comment.authorUserId != null) {
    normalized.authorUserId = comment.authorUserId;
  }
  if (comment.updatedAt != null) {
    normalized.updatedAt = comment.updatedAt;
  }
  if (comment.deletedAt != null) {
    normalized.deletedAt = comment.deletedAt;
  }
  return normalized;
}

function commentVersionMs(comment) {
  const deletedMs = comment.deletedAt ? Date.parse(comment.deletedAt) : Number.NaN;
  const updatedMs = comment.updatedAt ? Date.parse(comment.updatedAt) : Number.NaN;
  const createdMs = Date.parse(comment.createdAt);
  return Math.max(
    Number.isFinite(deletedMs) ? deletedMs : -Infinity,
    Number.isFinite(updatedMs) ? updatedMs : -Infinity,
    Number.isFinite(createdMs) ? createdMs : 0,
  );
}

export function pickWinningComment(left, right) {
  const leftMs = commentVersionMs(left);
  const rightMs = commentVersionMs(right);
  if (leftMs !== rightMs) {
    return leftMs > rightMs ? left : right;
  }
  const leftDeleted = left.deletedAt != null;
  const rightDeleted = right.deletedAt != null;
  if (leftDeleted !== rightDeleted) {
    return leftDeleted ? left : right;
  }
  const leftEdited = left.updatedAt != null;
  const rightEdited = right.updatedAt != null;
  if (leftEdited !== rightEdited) {
    return leftEdited ? left : right;
  }
  return left.text.localeCompare(right.text) >= 0 ? left : right;
}

function compareCommentsChronologically(a, b) {
  const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  return diff === 0 ? a.id.localeCompare(b.id) : diff;
}

export function mergeCommentThreads(localComments, remoteComments) {
  const byId = new Map();
  for (const list of [localComments, remoteComments]) {
    if (!Array.isArray(list)) {
      continue;
    }
    for (const raw of list) {
      if (!isValidComment(raw)) {
        continue;
      }
      const next = normalizeComment(raw);
      const prior = byId.get(next.id);
      byId.set(next.id, prior ? pickWinningComment(prior, next) : next);
    }
  }
  const sorted = [...byId.values()].toSorted(compareCommentsChronologically);
  return sorted.length > MAX_COMMENTS ? sorted.slice(sorted.length - MAX_COMMENTS) : sorted;
}

export function areCommentListsEqual(left, right) {
  const a = Array.isArray(left) ? left.filter(isValidComment).map(normalizeComment) : [];
  const b = Array.isArray(right) ? right.filter(isValidComment).map(normalizeComment) : [];
  if (a.length !== b.length) {
    return false;
  }
  return a.every((item, idx) => JSON.stringify(item) === JSON.stringify(b[idx]));
}

function sameStringArray(leftList, rightList) {
  const a = Array.isArray(leftList) ? leftList : [];
  const b = Array.isArray(rightList) ? rightList : [];
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

function haveSameOrganizationMetadata(localRecord, remoteRecord) {
  return (
    sameStringArray(localRecord.collections, remoteRecord.collections) &&
    (localRecord.place || "") === (remoteRecord.place || "") &&
    (localRecord.condition ?? null) === (remoteRecord.condition ?? null) &&
    (localRecord.datePrecision || "exact") === (remoteRecord.datePrecision || "exact") &&
    (localRecord.dateApprox || "") === (remoteRecord.dateApprox || "") &&
    (localRecord.envelopeId ?? null) === (remoteRecord.envelopeId ?? null) &&
    (localRecord.envelopeOrder ?? null) === (remoteRecord.envelopeOrder ?? null)
  );
}

export function haveSameNonCommentMetadata(localRecord, remoteRecord) {
  if (!localRecord || !remoteRecord) {
    return false;
  }
  if (localRecord.purgedAt || remoteRecord.purgedAt) {
    return false;
  }
  for (const field of SCALAR_FIELDS) {
    if ((localRecord[field] || "") !== (remoteRecord[field] || "")) {
      return false;
    }
  }
  return (
    Boolean(localRecord.favorite) === Boolean(remoteRecord.favorite) &&
    (localRecord.deletedAt ?? null) === (remoteRecord.deletedAt ?? null) &&
    (localRecord.authorRole ?? null) === (remoteRecord.authorRole ?? null) &&
    (localRecord.authorUserId ?? null) === (remoteRecord.authorUserId ?? null) &&
    sameStringArray(localRecord.tags, remoteRecord.tags) &&
    haveSameOrganizationMetadata(localRecord, remoteRecord)
  );
}

async function matchesRemotePageSide(localBlob, remoteSide) {
  if (localBlob == null && remoteSide == null) {
    return true;
  }
  if (!(localBlob instanceof Blob) || !remoteSide) {
    return false;
  }
  if (localBlob.type !== remoteSide.mime) {
    return false;
  }
  const bytes = new Uint8Array(await localBlob.arrayBuffer());
  return (await sha256Hex(bytes)) === remoteSide.sha256;
}

function normalizeLocalPages(localRecord) {
  if (Array.isArray(localRecord?.pages) && localRecord.pages.length > 0) {
    return localRecord.pages;
  }
  return [{
    id: "page-0",
    caption: "",
    front: localRecord?.front || null,
    back: localRecord?.back || null,
    frontDerived: null,
    backDerived: null,
    frontCrop: null,
    backCrop: null,
  }];
}

async function matchesRemotePage(localPage, remotePage, index) {
  const localId = localPage.id || `page-${index}`;
  if (
    localId !== remotePage.id ||
    (localPage.caption || "") !== (remotePage.caption || "") ||
    (localPage.frontTranscript || "") !== (remotePage.frontTranscript || "") ||
    (localPage.backTranscript || "") !== (remotePage.backTranscript || "")
  ) {
    return false;
  }
  if (
    JSON.stringify(localPage.frontCrop ?? null) !== JSON.stringify(remotePage.frontCrop ?? null) ||
    JSON.stringify(localPage.backCrop ?? null) !== JSON.stringify(remotePage.backCrop ?? null)
  ) {
    return false;
  }
  for (const side of SIDES) {
    if (!(await matchesRemotePageSide(localPage[side] ?? null, remotePage[side] ?? null))) {
      return false;
    }
  }
  return true;
}

export async function haveSamePagesContent(localRecord, remoteManifestPages) {
  if (!Array.isArray(remoteManifestPages) || remoteManifestPages.length === 0) {
    return false;
  }
  const localPages = normalizeLocalPages(localRecord);
  if (localPages.length !== remoteManifestPages.length) {
    return false;
  }
  for (let i = 0; i < localPages.length; i += 1) {
    if (!(await matchesRemotePage(localPages[i], remoteManifestPages[i], i))) {
      return false;
    }
  }
  return true;
}

export async function tryAutoMergeCommentsOnly({
  localRecord,
  remoteRecord,
  remoteManifestPages,
  now = Date.now(),
} = {}) {
  if (!haveSameNonCommentMetadata(localRecord, remoteRecord)) {
    return { merged: false };
  }
  if (!(await haveSamePagesContent(localRecord, remoteManifestPages))) {
    return { merged: false };
  }
  const comments = mergeCommentThreads(localRecord.comments, remoteRecord.comments);
  const matchesRemote = areCommentListsEqual(comments, remoteRecord.comments);
  const localMs = Date.parse(localRecord.updatedAt || "");
  const remoteMs = Date.parse(remoteRecord.updatedAt || "");
  const nextMs = Math.max(
    Number.isFinite(localMs) ? localMs : 0,
    Number.isFinite(remoteMs) ? remoteMs : 0,
    Number.isFinite(now) ? now : Date.now(),
  );
  return {
    merged: true,
    comments,
    matchesRemote,
    updatedAt: new Date(nextMs).toISOString(),
  };
}
