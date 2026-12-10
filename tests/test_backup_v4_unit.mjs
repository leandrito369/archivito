import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const CryptoV4 = require("../app/crypto-v4.js");
const ArchiveV3 = require("../app/archive-v3.js");
const BackupPlan = require("../app/backup-plan.js");
const Preservation = require("../app/preservation.js");
const LocalGeneration = require("../app/local-generation.js");

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const pngBlob = (extra = 0) => new Blob([new Uint8Array([...PNG_BYTES, extra])], { type: "image/png" });

function makeElement(id = "") {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    id,
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    files: [],
    href: "",
    download: "",
    children: [],
    classList: {
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) { classes.delete(name); return false; }
          classes.add(name); return true;
        }
        if (force) classes.add(name); else classes.delete(name);
        return Boolean(force);
      },
      contains: name => classes.has(name)
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    async dispatch(ev, payload = {}) {
      const event = { preventDefault() {}, ...payload };
      for (const fn of listeners.get(ev) || []) {
        await fn(event);
      }
      await new Promise(r => setTimeout(r, 40));
    },
    replaceChildren(...items) { this.children = [...items]; },
    append(...items) { this.children.push(...items); },
    click() { this.clicked = true; },
    remove() { this.removed = true; }
  };
  return el;
}

function createFakeIndexedDB(initial = [], dbExists = true) {
  const rows = new Map(initial.map(r => [r.id, r]));
  let exists = dbExists;
  const makeReq = () => ({ onsuccess: null, onerror: null, onupgradeneeded: null, result: null, error: null });
  const indexedDB = {
    async databases() {
      return exists ? [{ name: "nuestro-archivo-cartas-v1" }] : [];
    },
    open() {
      exists = true;
      const req = makeReq();
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => false },
          createObjectStore() {},
          close() {},
          transaction(_store, mode) {
            let aborted = false;
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              abort() {
                if (aborted) return;
                aborted = true;
                queueMicrotask(() => tx.onabort?.());
              },
              objectStore() {
                return {
                  getAll() {
                    const r = makeReq();
                    queueMicrotask(() => {
                      r.result = [...rows.values()];
                      r.onsuccess?.();
                      if (!aborted && mode === "readonly") queueMicrotask(() => tx.oncomplete?.());
                    });
                    return r;
                  },
                  add(rec) {
                    if (rows.has(rec.id)) throw new Error("ConstraintError");
                    rows.set(rec.id, rec);
                  },
                  put(rec) {
                    rows.set(rec.id, rec);
                  }
                };
              }
            };
            if (mode === "readwrite") {
              queueMicrotask(() => { if (!aborted) tx.oncomplete?.(); });
            }
            return tx;
          }
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
  return { indexedDB, rows };
}

class FakeFileReader {
  readAsDataURL(blob) {
    blob.arrayBuffer().then(buf => {
      const b64 = Buffer.from(buf).toString("base64");
      this.result = `data:${blob.type || "image/png"};base64,${b64}`;
      this.onload?.();
    }).catch(err => {
      this.error = err;
      this.onerror?.();
    });
  }
}

async function waitUntil(pred, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return;
    await new Promise(r => setTimeout(r, 25));
  }
  throw new Error("Timeout esperando estado en backup-v4");
}

test("QA-01.5B (backup-v4): exportación cifrada v4, vista previa, políticas abort/skip/duplicate/replace, cuota y persistencia", async () => {
  const resolved = require.resolve("../app/backup-v4.js");
  const ids = [
    "status", "storage-diag", "diag-collection", "diag-quota", "diag-persisted",
    "diag-last-export", "diag-warnings", "diag-persist",
    "export-form", "export-password", "export-confirm", "export-button",
    "import-form", "backup-file", "import-password", "conflict-policy",
    "preview-button", "import-button", "import-preview", "preview-summary", "preview-conflicts"
  ];
  const els = new Map(ids.map(id => [id, makeElement(id)]));
  const downloads = [];
  const storageMap = new Map();
  let storageState = { usage: 1024, quota: 10 * 1024 * 1024, persisted: false, persistResult: true, hasPersist: true };

  const origRecord = await Preservation.stampRecordHashes({
    id: "rec-v4-1",
    schemaVersion: 3,
    kind: "letter",
    title: "Carta cifrada v4",
    date: "2026-12-09",
    from: "Ana",
    to: "Luis",
    note: "Nota sintética privada",
    tags: ["familia"],
    favorite: true,
    createdAt: "2026-12-09T10:00:00.000Z",
    updatedAt: "2026-12-09T10:00:00.000Z",
    pages: [{ id: "p-1", caption: "Hoja 1", front: pngBlob(1), back: pngBlob(2) }]
  });
  const trashedRecord = Preservation.moveToTrash({
    ...origRecord,
    id: "rec-v4-trash",
    title: "En papelera"
  }, "2026-12-09T11:00:00.000Z");

  const dbEnv = createFakeIndexedDB([origRecord, trashedRecord], true);
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const saved = {
    document: globalThis.document,
    indexedDB: globalThis.indexedDB,
    localStorage: globalThis.localStorage,
    FileReader: globalThis.FileReader,
    createImageBitmap: globalThis.createImageBitmap,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
    ArchivitoCryptoV4: globalThis.ArchivitoCryptoV4,
    ArchivitoArchiveV3: globalThis.ArchivitoArchiveV3,
    ArchivitoBackupPlan: globalThis.ArchivitoBackupPlan,
    ArchivitoPreservation: globalThis.ArchivitoPreservation,
    ArchivitoLocalGeneration: globalThis.ArchivitoLocalGeneration,
    ArchivitoImageMobile: globalThis.ArchivitoImageMobile
  };

  try {
    globalThis.ArchivitoCryptoV4 = CryptoV4;
    globalThis.ArchivitoArchiveV3 = ArchiveV3;
    globalThis.ArchivitoBackupPlan = BackupPlan;
    globalThis.ArchivitoPreservation = Preservation;
    globalThis.ArchivitoLocalGeneration = LocalGeneration;
    globalThis.ArchivitoImageMobile = undefined;
    globalThis.indexedDB = dbEnv.indexedDB;
    globalThis.FileReader = FakeFileReader;
    globalThis.localStorage = {
      getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => { storageMap.set(k, String(v)); }
    };
    globalThis.createImageBitmap = async () => ({ width: 20, height: 10, close() {} });
    URL.createObjectURL = blob => { downloads.push(blob); return `blob:mock-${downloads.length}`; };
    URL.revokeObjectURL = () => {};
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        storage: {
          estimate: async () => ({ usage: storageState.usage, quota: storageState.quota }),
          persisted: async () => storageState.persisted,
          get persist() {
            return storageState.hasPersist
              ? async () => { storageState.persisted = storageState.persistResult; return storageState.persistResult; }
              : undefined;
          }
        }
      }
    });
    const body = makeElement("body");
    globalThis.document = {
      body,
      querySelector: sel => els.get(sel.replace(/^#/, "")) || null,
      createElement(tag) {
        if (tag === "canvas") {
          return {
            width: 0,
            height: 0,
            getContext: () => ({ drawImage() {} }),
            toBlob: cb => cb(new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }))
          };
        }
        return makeElement(tag);
      }
    };

    delete require.cache[resolved];
    require(resolved);
    await waitUntil(() => els.get("diag-collection").textContent.includes("2 recuerdos"));
    assert.match(els.get("diag-collection").textContent, /1 en papelera/);
    assert.equal(els.get("diag-persisted").textContent, "No garantizada");

    // Botón de persistencia: concedida, denegada y no soportada.
    await els.get("diag-persist").dispatch("click");
    await waitUntil(() => els.get("status").textContent.includes("Persistencia concedida"));
    assert.equal(els.get("diag-persisted").textContent, "Concedida");

    storageState.persistResult = false;
    await els.get("diag-persist").dispatch("click");
    await waitUntil(() => els.get("status").textContent.includes("no concedió persistencia"));

    storageState.hasPersist = false;
    await els.get("diag-persist").dispatch("click");
    await waitUntil(() => els.get("status").textContent.includes("no ofrece la solicitud"));
    storageState.hasPersist = true;

    // Exportación: contraseñas distintas y contraseña corta rechazadas fail-closed.
    els.get("export-password").value = "clave-distinta-1234";
    els.get("export-confirm").value = "otra-clave-1234";
    await els.get("export-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("no coinciden"));
    assert.equal(els.get("export-password").value, "");

    els.get("export-password").value = "corta";
    els.get("export-confirm").value = "corta";
    await els.get("export-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("al menos 12 caracteres"));

    // Exportación real v4 cifrada con PBKDF2 600k + AES-256-GCM.
    const pass = "clave-segura-archivito-2026!";
    els.get("export-password").value = pass;
    els.get("export-confirm").value = pass;
    await els.get("export-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("Respaldo cifrado v4 exportado: 2 recuerdos"));
    assert.equal(downloads.length, 1);
    const backupBlob = downloads[0];

    // Vista previa con conflicto por ID en las políticas abort / skip / duplicate / replace.
    els.get("backup-file").files = [backupBlob];
    for (const [policy, expectedText] of [
      ["abort", "se detendrá sin escribir cambios"],
      ["skip", "se omitirán 2 repetidos"],
      ["duplicate", "2 copias con nuevo ID"],
      ["replace", "se reemplazarán 2 existentes"]
    ]) {
      els.get("conflict-policy").value = policy;
      els.get("import-password").value = pass;
      await els.get("preview-button").dispatch("click");
      await waitUntil(() => els.get("status").textContent.includes("Vista previa lista"));
      assert.match(els.get("preview-summary").textContent, new RegExp(expectedText));
      assert.equal(els.get("import-preview").hidden, false);
    }

    // Importación con política duplicate: agrega 2 copias con nuevo ID sin sobrescribir.
    els.get("conflict-policy").value = "duplicate";
    els.get("import-password").value = pass;
    await els.get("import-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("2 copias nuevas"));
    assert.equal(dbEnv.rows.size, 4);

    // Importación con política skip: 0 escrituras, conserva 4.
    els.get("conflict-policy").value = "skip";
    els.get("import-password").value = pass;
    await els.get("import-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("2 omitidos"));
    assert.equal(dbEnv.rows.size, 4);

    // Importación con política replace: reemplaza los 2 existentes.
    els.get("conflict-policy").value = "replace";
    els.get("import-password").value = pass;
    await els.get("import-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("2 reemplazados"));

    // Importación con cuota insuficiente falla en cerrado sin escribir.
    storageState.usage = storageState.quota - 1;
    els.get("conflict-policy").value = "duplicate";
    els.get("import-password").value = pass;
    await els.get("import-form").dispatch("submit");
    await waitUntil(() => els.get("status").textContent.includes("Espacio insuficiente"));
    assert.equal(dbEnv.rows.size, 4);
    storageState.usage = 1024;

    // Archivo ausente/inválido rechazado fail-closed.
    els.get("backup-file").files = [];
    els.get("import-password").value = pass;
    await els.get("preview-button").dispatch("click");
    await waitUntil(() => els.get("status").textContent.includes("Seleccioná un respaldo v4 válido"));
  } finally {
    delete require.cache[resolved];
    for (const [k, v] of Object.entries(saved)) {
      if (k === "createObjectURL") URL.createObjectURL = v;
      else if (k === "revokeObjectURL") URL.revokeObjectURL = v;
      else if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
    if (prevNavDesc) Object.defineProperty(globalThis, "navigator", prevNavDesc);
  }
});

