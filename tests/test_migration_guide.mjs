import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const guide = require("../app/migration-guide.js");
const backupPlan = require("../app/backup-plan.js");

function createFakeElement(tagName = "div") {
  const listeners = new Map();
  const attrs = new Map();
  const classes = new Set();
  const children = [];
  let text = "";
  let focused = false;

  const el = {
    tagName,
    value: "",
    href: "",
    hidden: false,
    dataset: {},
    children,
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    get textContent() { return text; },
    set textContent(next) {
      text = String(next);
      if (text === "") {
        children.length = 0;
      }
    },
    append(...nodes) {
      for (const node of nodes) {
        children.push(node);
        text += typeof node === "string" ? node : node.textContent;
      }
    },
    setAttribute(name, val) { attrs.set(name, String(val)); },
    removeAttribute(name) {
      attrs.delete(name);
      if (name === "href") {
        el.href = "";
      }
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) || []) {
        fn(event);
      }
    },
    focus() { focused = true; },
    wasFocused() { return focused; },
  };
  return el;
}

function createFakeDom(diagText = "3 recuerdo(s) · 5 hoja(s)") {
  const elements = {
    "#migration-guide": createFakeElement("section"),
    "#migration-origin-badge": createFakeElement("span"),
    "#migration-summary": createFakeElement("p"),
    "#migration-steps": createFakeElement("ol"),
    "#migration-primary-action": createFakeElement("button"),
    "#migration-target-wrap": createFakeElement("div"),
    "#migration-target-url": createFakeElement("input"),
    "#migration-target-check": createFakeElement("button"),
    "#migration-target-feedback": createFakeElement("p"),
    "#migration-target-link": createFakeElement("a"),
    "#export-password": createFakeElement("input"),
    "#backup-file": createFakeElement("input"),
    "#diag-collection": createFakeElement("strong"),
    "#diag-last-export": createFakeElement("strong"),
  };
  elements["#diag-collection"].textContent = diagText;
  elements["#migration-target-link"].hidden = true;

  const doc = {
    querySelector(selector) { return elements[selector] || null; },
    createElement(tag) { return createFakeElement(tag); },
    createTextNode(str) { return { textContent: String(str) }; },
  };
  return { doc, elements };
}

test("CLOUD-04: clave localStorage coincide con backup-plan.js, parseRecordCountFromText y classifyOrigin", () => {
  assert.equal(guide.LAST_EXPORT_STORAGE_KEY, backupPlan.LAST_EXPORT_KEY);
  assert.equal(guide.parseRecordCountFromText("12 recuerdos · 20 hojas"), 12);
  assert.equal(guide.parseRecordCountFromText("Tenés 3 recuerdo(s)"), 3);
  assert.equal(guide.parseRecordCountFromText("Cargando…"), 0);
  assert.equal(guide.parseRecordCountFromText(""), 0);
  assert.equal(guide.parseRecordCountFromText("sin numero recuerdos"), 0);
  assert.deepEqual(guide.classifyOrigin("http://localhost:8000/app/respaldo-v4.html"), {
    kind: "local",
    origin: "http://localhost:8000",
    hostname: "localhost",
    isSecureForApp: true,
  });
  assert.equal(guide.classifyOrigin("http://127.0.0.1:8080/app/index.html").kind, "local");
  assert.equal(guide.classifyOrigin("https://localhost:8443/app/index.html").kind, "https-local");
  assert.deepEqual(guide.classifyOrigin("https://mi-archivito.pages.dev/app/respaldo-v4.html"), {
    kind: "https",
    origin: "https://mi-archivito.pages.dev",
    hostname: "mi-archivito.pages.dev",
    isSecureForApp: true,
  });
  assert.equal(guide.classifyOrigin("http://archivito.example.com/app/index.html").kind, "insecure-remote");
  assert.equal(guide.classifyOrigin("file:///tmp/index.html").kind, "other");
  assert.equal(guide.classifyOrigin("not-a-url").kind, "other");
  assert.equal(guide.classifyOrigin(null).kind, "other");
  assert.equal(guide.classifyOrigin({ protocol: "", hostname: "" }).kind, "other");
  assert.equal(guide.classifyOrigin({ protocol: "https:", hostname: "demo.pages.dev", origin: "https://demo.pages.dev" }).kind, "https");
});

test("CLOUD-04: validateTargetHttpsOrigin acepta sólo orígenes HTTPS remotos sin credenciales", () => {
  const valid = guide.validateTargetHttpsOrigin("https://archivito-demo.pages.dev/app/index.html?ignored=1");
  assert.deepEqual(valid, {
    ok: true,
    origin: "https://archivito-demo.pages.dev",
    respaldoUrl: "https://archivito-demo.pages.dev/app/respaldo-v4.html",
    appUrl: "https://archivito-demo.pages.dev/app/index.html",
  });

  for (const invalid of [
    "",
    "   ",
    "no-es-url",
    "http://archivito-demo.pages.dev",
    "javascript:alert(1)",
    "https://localhost:8000",
    "https://127.0.0.1:8000",
    "https://user:pass@archivito-demo.pages.dev",
  ]) {
    const res = guide.validateTargetHttpsOrigin(invalid);
    assert.equal(res.ok, false, `Debe rechazar: ${invalid}`);
    assert.ok(res.error.length > 10);
  }
});

test("CLOUD-04: buildMigrationPlan genera pasos exactos para origen local, destino HTTPS y origen inseguro", () => {
  const localEmpty = guide.buildMigrationPlan({
    location: "http://localhost:8000/app/respaldo-v4.html",
    recordCount: 0,
    lastExportIso: "",
  });
  assert.equal(localEmpty.mode, "export-from-local");
  assert.equal(localEmpty.showTargetHelper, true);
  assert.equal(localEmpty.steps.length, 4);
  assert.equal(localEmpty.steps[0].done, false);
  assert.match(localEmpty.steps[0].detail, /vacía/i);

  const localReady = guide.buildMigrationPlan({
    location: "http://localhost:8000/app/respaldo-v4.html",
    recordCount: 5,
    lastExportIso: "2026-12-11T10:00:00.000Z",
  });
  assert.equal(localReady.steps[0].done, true);
  assert.match(localReady.steps[0].detail, /5 recuerdo\(s\)/);

  const localNeedsExport = guide.buildMigrationPlan({
    location: "http://localhost:8000/app/respaldo-v4.html",
    recordCount: 2,
    lastExportIso: "",
  });
  assert.equal(localNeedsExport.steps[0].done, false);
  assert.match(localNeedsExport.steps[0].detail, /2 recuerdo\(s\)/);

  const httpsFresh = guide.buildMigrationPlan({
    location: "https://archivito-demo.pages.dev/app/respaldo-v4.html",
    recordCount: 0,
  });
  assert.equal(httpsFresh.mode, "import-to-https");
  assert.equal(httpsFresh.showTargetHelper, false);
  assert.equal(httpsFresh.primaryTargetSelector, "#backup-file");
  assert.equal(httpsFresh.steps[0].done, true);
  assert.match(httpsFresh.steps[0].detail, /no tiene recuerdos locales/i);

  const httpsPopulated = guide.buildMigrationPlan({
    location: "https://archivito-demo.pages.dev/app/respaldo-v4.html",
    recordCount: 4,
  });
  assert.match(httpsPopulated.steps[0].detail, /ya tiene 4 recuerdo\(s\)/i);

  const insecure = guide.buildMigrationPlan({
    location: "http://example.org/app/respaldo-v4.html",
    recordCount: 1,
  });
  assert.equal(insecure.mode, "unsafe-origin");
  assert.equal(insecure.primaryActionLabel, null);
  assert.equal(insecure.steps.length, 1);
});

test("CLOUD-04: mountMigrationGuide monta UI local, valida destino HTTPS y cambia a modo destino en HTTPS", () => {
  assert.equal(guide.mountMigrationGuide(null), null);
  assert.equal(guide.mountMigrationGuide({ querySelector: () => null }), null);

  const { doc, elements } = createFakeDom("3 recuerdo(s) · 5 hoja(s)");
  const store = new Map();
  const storage = {
    getItem(key) { return store.get(key) ?? null; },
  };

  const observedNodes = [];
  let observerCb = null;
  class FakeObserver {
    constructor(cb) { observerCb = cb; }
    observe(node) { observedNodes.push(node); }
  }

  const mounted = guide.mountMigrationGuide(doc, {
    location: "http://localhost:8000/app/respaldo-v4.html",
    storage,
    Observer: FakeObserver,
  });
  assert.ok(mounted);
  assert.equal(observedNodes.length, 2);
  assert.equal(elements["#migration-guide"].dataset.migrationMode, "export-from-local");
  assert.equal(elements["#migration-target-wrap"].hidden, false);
  assert.equal(elements["#migration-steps"].children.length, 4);

  // Botón de acción enfoca #export-password en modo local
  elements["#migration-primary-action"].dispatch("click");
  assert.equal(elements["#export-password"].wasFocused(), true);

  // Validar URL insegura bloquea el enlace y marca error
  elements["#migration-target-url"].value = "http://inseguro.example.com";
  elements["#migration-target-check"].dispatch("click");
  assert.equal(elements["#migration-target-feedback"].classList.contains("error"), true);
  assert.equal(elements["#migration-target-link"].hidden, true);
  assert.equal(elements["#migration-target-link"].href, "");

  // Validar URL HTTPS válida vía tecla Enter genera enlace limpio sin query/secretos
  let prevented = false;
  elements["#migration-target-url"].value = "https://mi-familia.pages.dev/app/?code=ignored";
  elements["#migration-target-url"].dispatch("keydown", {
    key: "Enter",
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  assert.equal(elements["#migration-target-feedback"].classList.contains("error"), false);
  assert.equal(elements["#migration-target-link"].hidden, false);
  assert.equal(elements["#migration-target-link"].href, "https://mi-familia.pages.dev/app/respaldo-v4.html");

  // Simular exportación realizada y refresco vía MutationObserver
  store.set(guide.LAST_EXPORT_STORAGE_KEY, "2026-12-11T22:00:00.000Z");
  observerCb();
  assert.match(elements["#migration-steps"].children[0].textContent, /\[Listo\]/);
  const updated = mounted.refresh();
  assert.equal(updated.steps[0].done, true);

  // Modo HTTPS destino oculta el helper de URL destino y enfoca #backup-file
  const httpsDom = createFakeDom("0 recuerdo(s)");
  const httpsMounted = guide.mountMigrationGuide(httpsDom.doc, {
    location: "https://mi-familia.pages.dev/app/respaldo-v4.html",
    storage: { getItem() { throw new Error("storage blocked"); } },
    getRecordCount: () => 0,
  });
  assert.ok(httpsMounted);
  assert.equal(httpsDom.elements["#migration-guide"].dataset.migrationMode, "import-to-https");
  assert.equal(httpsDom.elements["#migration-target-wrap"].hidden, true);
  httpsDom.elements["#migration-primary-action"].dispatch("click");
  assert.equal(httpsDom.elements["#backup-file"].wasFocused(), true);

  // Modo origen inseguro oculta el botón primario
  const unsafeDom = createFakeDom("0 recuerdo(s)");
  guide.mountMigrationGuide(unsafeDom.doc, {
    location: "http://remoto-inseguro.example.com/app/respaldo-v4.html",
  });
  assert.equal(unsafeDom.elements["#migration-guide"].dataset.migrationMode, "unsafe-origin");
  assert.equal(unsafeDom.elements["#migration-primary-action"].hidden, true);
});
