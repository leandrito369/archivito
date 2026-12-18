import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Reveal = require("../app/envelope-reveal.js");

function makeFakeClock() {
  let nextId = 1;
  const tasks = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      tasks.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      tasks.delete(id);
    },
    pendingCount() {
      return tasks.size;
    },
    runAllInOrder() {
      while (tasks.size > 0) {
        const entries = [...tasks.entries()].toSorted((a, b) => a[1].ms - b[1].ms);
        const [id, task] = entries[0];
        tasks.delete(id);
        task.fn();
      }
    },
    runNext() {
      const entries = [...tasks.entries()].toSorted((a, b) => a[1].ms - b[1].ms);
      if (!entries.length) {
        return false;
      }
      const [id, task] = entries[0];
      tasks.delete(id);
      task.fn();
      return true;
    },
  };
}

function makeSolidRgba(w, h, r, g, b, a = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = a;
  }
  return data;
}

test("envelope-reveal.js: pickPreviewBlob respeta prioridad derivado -> original -> thumb -> legacy", () => {
  const derived = new Blob(["d"], { type: "image/png" });
  const orig = new Blob(["o"], { type: "image/png" });
  const thumb = new Blob(["t"], { type: "image/png" });
  assert.equal(Reveal.pickPreviewBlob({ pages: [{ frontDerived: derived, front: orig, thumb }] }, true), derived);
  assert.equal(Reveal.pickPreviewBlob({ pages: [{ frontDerived: derived, front: orig, thumb }] }, false), orig);
  assert.equal(Reveal.pickPreviewBlob({ pages: [{ front: null, thumb }] }), thumb);
  assert.equal(Reveal.pickPreviewBlob({ pages: [], thumb }), thumb);
  assert.equal(Reveal.pickPreviewBlob({ front: orig }), orig);
  assert.equal(Reveal.pickPreviewBlob(null), null);
});

test("envelope-reveal.js: detectReducedMotion y resolveTimings", () => {
  assert.equal(Reveal.detectReducedMotion({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(Reveal.detectReducedMotion({ matchMedia: () => ({ matches: false }) }), false);
  assert.equal(Reveal.detectReducedMotion({ matchMedia() { throw new Error("nope"); } }), false);
  assert.equal(Reveal.detectReducedMotion(null), false);

  assert.deepEqual(Reveal.resolveTimings(false), Reveal.NORMAL_TIMINGS);
  assert.deepEqual(Reveal.resolveTimings(true), Reveal.REDUCED_TIMINGS);
  assert.deepEqual(
    Reveal.resolveTimings(false, { flipDelayMs: 120, openDelayMs: 300, emergeDelayMs: -1, presentDelayMs: 900, settleDelayMs: 1200 }),
    {
      flipDelayMs: 120,
      openDelayMs: 300,
      emergeDelayMs: Reveal.NORMAL_TIMINGS.emergeDelayMs,
      presentDelayMs: 900,
      settleDelayMs: 1200,
    },
  );
});

test("envelope-reveal.js: secuencia normal framing -> flipping -> opening -> emerging -> presenting -> settled", () => {
  const clock = makeFakeClock();
  const phases = [];
  let finishedPayload = null;
  let canceledCount = 0;

  const ctrl = Reveal.createRevealController({
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    onPhase: (phase) => phases.push(phase),
    onFinish: (payload) => { finishedPayload = payload; },
    onCancel: () => { canceledCount += 1; },
  });

  const payload = { envelopeId: "env-1", childId: "letter-1" };
  ctrl.start(payload, { reducedMotion: false });
  assert.equal(ctrl.getState().active, true);
  assert.equal(ctrl.getState().phase, "framing");
  assert.equal(clock.pendingCount(), 5);

  clock.runAllInOrder();
  assert.deepEqual(phases, ["framing", "flipping", "opening", "emerging", "presenting", "settled"]);
  assert.equal(finishedPayload, payload);
  assert.equal(canceledCount, 0);
  assert.equal(ctrl.getState().active, false);
  assert.equal(ctrl.getState().phase, "settled");
  assert.equal(clock.pendingCount(), 0);
});

test("envelope-reveal.js: modo reduced-motion suave (sin giro 3D), skip y cancelación segura", () => {
  const clock = makeFakeClock();
  const phases = [];
  const finishes = [];
  const cancels = [];

  const ctrl = Reveal.createRevealController({
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    onPhase: (phase) => phases.push(phase),
    onFinish: (payload) => finishes.push(payload),
    onCancel: (payload) => cancels.push(payload),
  });

  // 1. Reduced motion: omite el giro 3D (flipping) pero mantiene apertura suave legible
  ctrl.start({ id: "rm" }, { reducedMotion: true });
  assert.equal(clock.pendingCount(), 4);
  clock.runAllInOrder();
  assert.deepEqual(phases, ["framing", "opening", "emerging", "presenting", "settled"]);
  assert.equal(finishes.length, 1);

  // 2. Skip a mitad de animación completa inmediatamente y limpia timers
  phases.length = 0;
  ctrl.start({ id: "skip-me" }, { reducedMotion: false });
  clock.runNext(); // flipping
  assert.equal(ctrl.getState().phase, "flipping");
  assert.equal(ctrl.skip(), true);
  assert.equal(ctrl.skip(), false);
  assert.equal(clock.pendingCount(), 0);
  assert.deepEqual(phases, ["framing", "flipping", "settled"]);
  assert.equal(finishes[1].id, "skip-me");

  // 3. Cancelación a mitad limpia temporizadores e invoca onCancel una sola vez
  phases.length = 0;
  ctrl.start({ id: "cancel-me" }, { reducedMotion: false });
  clock.runNext(); // flipping
  clock.runNext(); // opening
  assert.equal(ctrl.getState().phase, "opening");
  assert.equal(ctrl.cancel(), true);
  assert.equal(ctrl.cancel(), false);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(ctrl.getState().active, false);
  assert.equal(ctrl.getState().phase, "idle");
  assert.equal(cancels.length, 1);
  assert.equal(cancels[0].id, "cancel-me");
  assert.deepEqual(phases, ["framing", "flipping", "opening", "idle"]);
});

test("envelope-reveal.js: paleta adaptativa preserva el color real del sobre e ignora tinta oscura", () => {
  // Sobre celeste sólido
  const blueData = makeSolidRgba(20, 20, 150, 195, 225, 255);
  const bluePalette = Reveal.extractEnvelopePaletteFromImageData(blueData, 20, 20);
  assert.equal(bluePalette.base, "#96c3e1");
  assert.notEqual(bluePalette.light, bluePalette.inside);
  assert.notEqual(bluePalette.base, Reveal.DEFAULT_ENVELOPE_PALETTE.base);

  // Sobre blanco con trazos oscuros (tinta) en parte del centro: conserva tono blanco papel
  const whiteWithInk = makeSolidRgba(20, 20, 248, 246, 240, 255);
  for (let y = 6; y < 10; y += 1) {
    for (let x = 6; x < 14; x += 1) {
      const idx = (y * 20 + x) * 4;
      whiteWithInk[idx] = 25;
      whiteWithInk[idx + 1] = 25;
      whiteWithInk[idx + 2] = 30;
    }
  }
  const whitePalette = Reveal.extractEnvelopePaletteFromImageData(whiteWithInk, 20, 20);
  assert.match(whitePalette.base, /^#[e-f][0-9a-f][e-f][0-9a-f][d-f][0-9a-f]$/i);

  // Sobre muy oscuro: eleva luminancia suavemente para mantener pliegues visibles
  const darkPalette = Reveal.buildEnvelopePaletteFromRgb([12, 18, 32]);
  assert.notEqual(darkPalette.base, "#0c1220");
  assert.notEqual(darkPalette.light, darkPalette.dark);

  // Entradas inválidas o transparentes devuelven la paleta por defecto
  assert.equal(Reveal.extractEnvelopePaletteFromImageData(null, 10, 10), Reveal.DEFAULT_ENVELOPE_PALETTE);
  assert.equal(Reveal.extractEnvelopePaletteFromImageData(new Uint8ClampedArray(4), 10, 10), Reveal.DEFAULT_ENVELOPE_PALETTE);
  const transparent = makeSolidRgba(10, 10, 100, 100, 100, 0);
  assert.equal(Reveal.extractEnvelopePaletteFromImageData(transparent, 10, 10), Reveal.DEFAULT_ENVELOPE_PALETTE);
});

test("envelope-reveal.js: sampleEnvelopePalette con mock de canvas y fallbacks seguros", () => {
  const pinkData = makeSolidRgba(24, 24, 226, 178, 192, 255);
  const fakeDoc = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            drawImage() {},
            getImageData: () => ({ data: pinkData }),
          };
        },
      };
    },
  };
  const palette = Reveal.sampleEnvelopePalette({ naturalWidth: 320, naturalHeight: 220 }, fakeDoc);
  assert.equal(palette.base, "#e2b2c0");

  // Imagen sin dimensiones o canvas que falla devuelve default
  assert.equal(Reveal.sampleEnvelopePalette({ naturalWidth: 0, naturalHeight: 0 }, fakeDoc), Reveal.DEFAULT_ENVELOPE_PALETTE);
  assert.equal(
    Reveal.sampleEnvelopePalette(
      { naturalWidth: 100, naturalHeight: 100 },
      { createElement: () => ({ getContext: () => null }) },
    ),
    Reveal.DEFAULT_ENVELOPE_PALETTE,
  );
  assert.equal(
    Reveal.sampleEnvelopePalette(
      { naturalWidth: 100, naturalHeight: 100 },
      { createElement() { throw new Error("tainted"); } },
    ),
    Reveal.DEFAULT_ENVELOPE_PALETTE,
  );
});

test("envelope-reveal.js: waitForImagesReady espera decode/load y respeta timeout seguro", async () => {
  await Reveal.waitForImagesReady([], 50);

  let decoded = false;
  const imgWithDecode = {
    getAttribute: () => "blob:ok",
    decode: () => new Promise((resolve) => setTimeout(() => { decoded = true; resolve(); }, 15)),
  };
  const imgComplete = {
    getAttribute: () => "blob:done",
    complete: true,
  };
  const imgEmpty = {
    getAttribute: () => null,
  };
  await Reveal.waitForImagesReady([imgWithDecode, imgComplete, imgEmpty], 200);
  assert.equal(decoded, true);

  // Imagen sin decode usa evento load
  let listener = null;
  const imgEvent = {
    getAttribute: () => "blob:ev",
    complete: false,
    addEventListener(ev, fn) { if (ev === "load") { listener = fn; } },
    removeEventListener() {},
  };
  const p = Reveal.waitForImagesReady([imgEvent], 200);
  setTimeout(() => listener?.(), 10);
  await p;

  // Timeout de seguridad evita bloqueos si una imagen nunca resuelve
  const hangingImg = {
    getAttribute: () => "blob:hang",
    decode: () => new Promise(() => {}),
  };
  const t0 = Date.now();
  await Reveal.waitForImagesReady([hangingImg], 40);
  assert.ok(Date.now() - t0 >= 30);
});
