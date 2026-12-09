import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";

const require = createRequire(import.meta.url);
const archiveV3 = require("../app/archive-v3.js");

test("QA-01.2D (S7727): archive-v3.decode invoca validateImage con un único argumento", async () => {
  const calls = [];
  const strictValidateImage = (...args) => {
    assert.equal(args.length, 1, "validateImage no debe recibir índice ni arreglo desde .forEach()");
    calls.push(args[0]);
  };
  const dataToBlob = uri => ({ uri, size: uri.length });
  const makeThumb = async blob => ({ thumbOf: blob.uri, size: 12 });

  const decoded = await archiveV3.decode(
    {
      id: "rec-1",
      kind: "letter",
      title: "Carta v3 de prueba",
      date: "2026-12-03",
      from: "A",
      to: "B",
      note: "Nota sintética",
      tags: ["familia", "archivo"],
      favorite: true,
      deletedAt: "2026-12-03T10:00:00.000Z",
      pages: [
        {
          id: "p-1",
          caption: "Hoja 1",
          front: "data:image/png;base64,AAA",
          back: "data:image/png;base64,BBB",
          frontDerived: "data:image/png;base64,CCC",
          backDerived: "data:image/png;base64,DDD",
          frontCrop: { algorithm: "homography-js-v1" },
          backCrop: { algorithm: "homography-js-v1" }
        }
      ]
    },
    archiveV3.FORMAT,
    dataToBlob,
    strictValidateImage,
    makeThumb
  );

  assert.equal(calls.length, 4);
  assert.deepEqual(
    calls.map(c => c.uri),
    [
      "data:image/png;base64,AAA",
      "data:image/png;base64,BBB",
      "data:image/png;base64,CCC",
      "data:image/png;base64,DDD"
    ]
  );
  assert.equal(decoded.schemaVersion, 3);
  assert.equal(decoded.deletedAt, "2026-12-03T10:00:00.000Z");
  assert.equal(decoded.pages[0].frontCrop.algorithm, "homography-js-v1");
  assert.equal(decoded.pages[0].backCrop.algorithm, "homography-js-v1");
  assert.equal(decoded.thumb.thumbOf, "data:image/png;base64,CCC");
});

test("QA-01.5A: caracterización de archive-v3 (v1/v2/v3 decode, encode y validateBackup)", async () => {
  const dataToBlob = uri => ({ uri, size: uri.length });
  const noopValidate = () => {};
  const makeThumb = async blob => ({ thumbOf: blob.uri, size: 8 });

  // Compatibilidad v1 (sin pages[], ignora derived y deletedAt).
  const v1 = await archiveV3.decode(
    {
      id: "old-1",
      kind: "desconocido",
      title: "Carta v1",
      front: "data:image/png;base64,ONE",
      back: null,
      deletedAt: "2026-12-03T10:00:00.000Z"
    },
    "nuestro-archivo-v1",
    dataToBlob,
    noopValidate,
    makeThumb
  );
  assert.equal(v1.kind, "letter");
  assert.equal(v1.deletedAt, null);
  assert.equal(v1.pages.length, 1);
  assert.equal(v1.pages[0].id, "legacy");

  // Encode -> validateBackup roundtrip.
  const encoded = await archiveV3.encode(v1, async b => b.uri);
  const backup = archiveV3.validateBackup({
    format: archiveV3.FORMAT,
    records: [encoded]
  });
  assert.equal(backup.format, archiveV3.FORMAT);
  assert.equal(backup.records.length, 1);
  assert.equal(archiveV3.validateBackup({ format: "nuestro-archivo-v1", letters: [{}] }).records.length, 1);

  // Rechazos fail-closed.
  await assert.rejects(() => archiveV3.decode(null, archiveV3.FORMAT, dataToBlob, noopValidate, makeThumb), /inválido/);
  await assert.rejects(() => archiveV3.decode({ id: "x", title: "t", pages: [{}] }, "otro", dataToBlob, noopValidate, makeThumb), /no compatible/);
  await assert.rejects(() => archiveV3.decode({ id: "x", title: "t", pages: [] }, archiveV3.FORMAT, dataToBlob, noopValidate, makeThumb), /Cantidad de hojas/);
  await assert.rejects(() => archiveV3.decode({ id: "x", title: "t", pages: [null] }, archiveV3.FORMAT, dataToBlob, noopValidate, makeThumb), /Hoja inválida/);
  assert.throws(() => archiveV3.validateBackup(null), /JSON inválido/);
  assert.throws(() => archiveV3.validateBackup({ format: "otro", records: [] }), /no es un respaldo compatible/);
  assert.throws(() => archiveV3.validateBackup({ format: archiveV3.FORMAT, records: new Array(1001) }), /Demasiados/);
});

test("QA-01.2D (S9383): visor-3d-data maneja refresh() y #toggle-2d sin rechazos no controlados", async () => {
  const prev = {
    document: globalThis.document,
    location: globalThis.location,
    window: globalThis.window,
    indexedDB: globalThis.indexedDB,
    ArchivitoArchiveV3: globalThis.ArchivitoArchiveV3,
    ArchivitoImageMobile: globalThis.ArchivitoImageMobile,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL
  };
  const resolved = require.resolve("../app/visor-3d-data.js");

  const makeEl = id => {
    const classes = new Set();
    return {
      id,
      textContent: "",
      href: "",
      src: "",
      value: "28",
      disabled: false,
      hidden: false,
      style: {},
      onclick: null,
      oninput: null,
      classList: {
        toggle(name, force) {
          if (force) classes.add(name);
          else classes.delete(name);
        },
        has: name => classes.has(name)
      },
      removeAttribute(attr) {
        if (attr === "src") this.src = "";
      }
    };
  };

  const ids = [
    "status", "return-link", "page-position", "prev", "next", "front", "back",
    "sources", "toggle-2d", "reset", "zoom-in", "zoom-out", "curve",
    "webgl-stage", "flat-view", "hint", "flat-image", "noimage", "title", "detail"
  ];
  const elements = new Map(ids.map(id => [`#${id}`, makeEl(id)]));
  const docListeners = new Map();
  const winListeners = new Map();
  const revoked = [];

  const frontBlob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  const frontDerivedBlob = new Blob([new Uint8Array([7, 8, 9])], { type: "image/png" });
  const secondBlob = new Blob([new Uint8Array([4, 5, 6])], { type: "image/png" });
  const fakeRecord = {
    id: "rec-3d",
    title: "Carta 3D unitaria",
    pages: [
      { id: "p-0", front: frontBlob, back: null, frontDerived: frontDerivedBlob, backDerived: null },
      { id: "p-1", front: secondBlob, back: null, frontDerived: null, backDerived: null }
    ]
  };

  const fakeIndexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          close() {},
          transaction() {
            return {
              objectStore() {
                return {
                  get() {
                    const g = {};
                    queueMicrotask(() => {
                      g.result = fakeRecord;
                      g.onsuccess?.();
                    });
                    return g;
                  }
                };
              }
            };
          }
        };
        req.onsuccess?.();
      });
      return req;
    }
  };

  let unhandled = null;
  const onUnhandled = err => { unhandled = err; };
  process.on("unhandledRejection", onUnhandled);

  try {
    globalThis.document = {
      querySelector: sel => elements.get(sel) || null,
      addEventListener: (ev, fn) => docListeners.set(ev, fn)
    };
    globalThis.window = {
      addEventListener: (ev, fn) => winListeners.set(ev, fn)
    };
    globalThis.location = { search: "?recuerdo=rec-3d&hoja=0&modo=2d" };
    globalThis.indexedDB = fakeIndexedDB;
    globalThis.ArchivitoArchiveV3 = archiveV3;
    globalThis.ArchivitoImageMobile = { orientedSize: async () => ({ width: 3, height: 4, orientation: 1 }) };
    URL.createObjectURL = () => "blob:mock-url";
    URL.revokeObjectURL = u => revoked.push(u);

    delete require.cache[resolved];
    require(resolved);
    await new Promise(r => setTimeout(r, 20));

    assert.equal(elements.get("#title").textContent, "Carta 3D unitaria");
    assert.equal(elements.get("#page-position").textContent, "Hoja 1 / 2");

    // Navegación (ejercita refresh() en modo 2D) y conmutación #toggle-2d (ejercita void enable3D()).
    elements.get("#next").onclick();
    assert.equal(elements.get("#page-position").textContent, "Hoja 2 / 2");
    elements.get("#prev").onclick();
    assert.equal(elements.get("#page-position").textContent, "Hoja 1 / 2");
    elements.get("#back").onclick();
    elements.get("#front").onclick();
    elements.get("#sources").onclick();
    elements.get("#toggle-2d").onclick();
    await new Promise(r => setTimeout(r, 10));
    assert.match(elements.get("#status").textContent, /Modo 2D forzado/);

    // Navegación por teclado y cierre limpio pagehide.
    docListeners.get("keydown")({ key: "ArrowRight", target: { tagName: "DIV" } });
    assert.equal(elements.get("#page-position").textContent, "Hoja 2 / 2");
    docListeners.get("keydown")({ key: "ArrowLeft", target: { tagName: "DIV" } });
    assert.equal(elements.get("#page-position").textContent, "Hoja 1 / 2");
    winListeners.get("pagehide")();
    assert.ok(revoked.length > 0);
    assert.equal(unhandled, null);

    // Segundo escenario: modo 3D activo (cubre todas las ramas de refresh() y #toggle-2d sin atribuir cobertura sintética a visor-three.js).
    const mockViewerSource = `export function createThreeViewer() {
      return {
        setPage: async () => {},
        showSide() {},
        setCurvature() {},
        zoom() {},
        reset() {},
        dispose() {}
      };
    }`;
    const mockViewerUrl = `data:text/javascript,${encodeURIComponent(mockViewerSource)}`;
    const hook = registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === "./visor-three.js" && context.parentURL?.endsWith("/app/visor-3d-data.js")) {
          return { url: mockViewerUrl, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      }
    });
    try {
      globalThis.location = { search: "?recuerdo=rec-3d&hoja=0" };
      delete require.cache[resolved];
      require(resolved);
      await new Promise(r => setTimeout(r, 30));
      assert.match(elements.get("#status").textContent, /Three\.js local activo/);

      // Con visor 3D activo (flat=false): refresh() ejecuta update() y void redraw().
      elements.get("#next").onclick();
      await new Promise(r => setTimeout(r, 20));
      assert.equal(elements.get("#page-position").textContent, "Hoja 2 / 2");

      // #toggle-2d: alterna 3D -> 2D (rama else) y 2D -> 3D (rama if con void enable3D()).
      elements.get("#toggle-2d").onclick();
      assert.match(elements.get("#status").textContent, /Vista de lectura 2D activa/);
      elements.get("#toggle-2d").onclick();
      await new Promise(r => setTimeout(r, 20));
      assert.match(elements.get("#status").textContent, /Three\.js local activo/);

      elements.get("#zoom-in").onclick();
      elements.get("#zoom-out").onclick();
      elements.get("#reset").onclick();
      elements.get("#curve").oninput({ target: { value: "50" } });
      winListeners.get("pagehide")();
      assert.equal(unhandled, null);
    } finally {
      hook.deregister();
    }
  } finally {
    process.off("unhandledRejection", onUnhandled);
    delete require.cache[resolved];
    globalThis.document = prev.document;
    globalThis.location = prev.location;
    globalThis.window = prev.window;
    globalThis.indexedDB = prev.indexedDB;
    globalThis.ArchivitoArchiveV3 = prev.ArchivitoArchiveV3;
    globalThis.ArchivitoImageMobile = prev.ArchivitoImageMobile;
    URL.createObjectURL = prev.createObjectURL;
    URL.revokeObjectURL = prev.revokeObjectURL;
  }
});

test("QA-01.4B (S9382): archive-v3.encode paraleliza las 4 caras de una hoja manteniendo secuencialidad entre hojas", async () => {
  const events = [];
  const blobToDataURL = async blob => {
    events.push(`start:${blob.label}`);
    await new Promise(r => setTimeout(r, blob.delayMs));
    events.push(`end:${blob.label}`);
    return `data:image/png;base64,${blob.label}`;
  };
  const encoded = await archiveV3.encode(
    {
      id: "rec-4b",
      title: "Multicara",
      schemaVersion: 3,
      pages: [
        {
          id: "p-1",
          caption: "Hoja 1",
          front: { label: "p1-front", delayMs: 25 },
          back: { label: "p1-back", delayMs: 5 },
          frontDerived: { label: "p1-fd", delayMs: 10 },
          backDerived: { label: "p1-bd", delayMs: 1 },
          frontCrop: { algorithm: "homography-js-v1" },
          backCrop: { algorithm: "homography-js-v1" }
        },
        {
          id: "p-2",
          caption: "Hoja 2",
          front: { label: "p2-front", delayMs: 1 },
          back: null,
          frontDerived: null,
          backDerived: null
        }
      ]
    },
    blobToDataURL
  );
  assert.equal(encoded.pages.length, 2);
  assert.equal(encoded.pages[0].front, "data:image/png;base64,p1-front");
  assert.equal(encoded.pages[0].back, "data:image/png;base64,p1-back");
  assert.equal(encoded.pages[0].frontDerived, "data:image/png;base64,p1-fd");
  assert.equal(encoded.pages[0].backDerived, "data:image/png;base64,p1-bd");
  assert.equal(encoded.pages[1].front, "data:image/png;base64,p2-front");
  assert.equal(encoded.pages[1].back, null);
  assert.equal(encoded.pages[1].frontDerived, null);
  assert.equal(encoded.pages[1].backDerived, null);
  // Hoja 2 no inicia hasta que todas las caras de Hoja 1 hayan concluido.
  assert.ok(events.indexOf("start:p2-front") > events.indexOf("end:p1-front"));
});
