import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}
import { generateRecoveryCode, unlockRecoveryCode } from "../app/shared-crypto.mjs";
import { createIncrementalLabUI } from "../app/sync-incremental-lab-ui.mjs";

const saved = {};
function createMinimalMemoryIDB() {
  const dbs = new Map();
  return {
    open(name) {
      const r = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        const fresh = !dbs.has(name);
        const stores = fresh ? new Map() : dbs.get(name);
        if (fresh) dbs.set(name, stores);
        r.result = {
          createObjectStore(n) { stores.set(n, new Map()); return {}; },
          transaction(names) {
            let pending = 0;
            const t = {
              oncomplete: null, onabort: null, abort() { queueMicrotask(() => t.onabort?.()); },
              objectStore(n) {
                const exec = fn => {
                  pending += 1;
                  const q = { result: undefined, onsuccess: null, onerror: null };
                  queueMicrotask(() => { pending -= 1; q.result = fn(stores.get(n)); q.onsuccess?.(); });
                  return q;
                };
                return { get: k => exec(m => structuredClone(m.get(k))) };
              },
            };
            const finish = () => (pending > 0 ? setImmediate(finish) : t.oncomplete?.());
            setImmediate(finish);
            return t;
          },
          close() {},
        };
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
}

beforeEach(() => {
  saved.document = globalThis.document;
  saved.indexedDB = globalThis.indexedDB;
  globalThis.indexedDB = createMinimalMemoryIDB();
});
afterEach(() => {
  globalThis.document = saved.document;
  globalThis.indexedDB = saved.indexedDB;
});

test("QA-01.5A (sync-incremental-lab-ui): reveal, clear, ejecución status, error de gate y cancelación", async () => {
  const ids = [
    "inc-lab-panel", "inc-lab-status-output", "inc-lab-proof", "inc-lab-metrics",
    "inc-lab-cancel", "inc-lab-size",
    "inc-lab-create", "inc-lab-read", "inc-lab-edit", "inc-lab-photo", "inc-lab-retry", "inc-lab-status",
  ];
  const els = new Map(ids.map(id => [id, { id, hidden: false, disabled: false, textContent: "", value: "small", onclick: null }]));
  globalThis.document = { getElementById: id => els.get(id) };

  const key = await unlockRecoveryCode(await generateRecoveryCode());
  const scope = { userId: randomUUID(), archiveId: randomUUID(), keyId: key.keyId, role: "owner", unlocked: true };
  let failGate = false;
  const ui = createIncrementalLabUI({
    getClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: scope.userId }, access_token: "t" } } }) } }),
    getGate: () => ({
      async withUnlocked(work) {
        if (failGate) throw new Error("locked");
        return work(key, scope, async () => scope, () => scope);
      },
    }),
    url: "https://test.supabase.co",
    publishableKey: "sb_publishable_test",
  });

  ui.reveal();
  assert.equal(els.get("inc-lab-panel").hidden, false);
  assert.match(els.get("inc-lab-status-output").textContent, /muestras ficticias/);

  await els.get("inc-lab-status").onclick();
  assert.equal(els.get("inc-lab-status-output").textContent, "Estado local");
  assert.match(els.get("inc-lab-proof").textContent, /"state":"status"/);
  assert.match(els.get("inc-lab-metrics").textContent, /total:/);
  assert.equal(els.get("inc-lab-cancel").disabled, true);
  assert.equal(els.get("inc-lab-status").disabled, false);

  failGate = true;
  await els.get("inc-lab-read").onclick();
  assert.match(els.get("inc-lab-status-output").textContent, /Operación no confirmada/);

  els.get("inc-lab-cancel").onclick();
  ui.clear();
  assert.equal(els.get("inc-lab-panel").hidden, true);
});
