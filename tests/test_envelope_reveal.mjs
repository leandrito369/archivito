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
    Reveal.resolveTimings(false, { openDelayMs: 50, emergeDelayMs: -1, settleDelayMs: 200 }),
    { openDelayMs: 50, emergeDelayMs: Reveal.NORMAL_TIMINGS.emergeDelayMs, settleDelayMs: 200 },
  );
});

test("envelope-reveal.js: secuencia normal framing -> opening -> emerging -> settled", () => {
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
  assert.equal(clock.pendingCount(), 3);

  clock.runAllInOrder();
  assert.deepEqual(phases, ["framing", "opening", "emerging", "settled"]);
  assert.equal(finishedPayload, payload);
  assert.equal(canceledCount, 0);
  assert.equal(ctrl.getState().active, false);
  assert.equal(ctrl.getState().phase, "settled");
  assert.equal(clock.pendingCount(), 0);
});

test("envelope-reveal.js: modo reduced-motion, skip y cancelación segura a mitad de animación", () => {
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

  // 1. Reduced motion: solo 1 temporizador, sin opening/emerging
  ctrl.start({ id: "rm" }, { reducedMotion: true });
  assert.equal(clock.pendingCount(), 1);
  clock.runAllInOrder();
  assert.deepEqual(phases, ["framing", "settled"]);
  assert.equal(finishes.length, 1);

  // 2. Skip a mitad de animación completa inmediatamente y limpia timers
  phases.length = 0;
  ctrl.start({ id: "skip-me" }, { reducedMotion: false });
  clock.runNext(); // opening
  assert.equal(ctrl.getState().phase, "opening");
  assert.equal(ctrl.skip(), true);
  assert.equal(ctrl.skip(), false);
  assert.equal(clock.pendingCount(), 0);
  assert.deepEqual(phases, ["framing", "opening", "settled"]);
  assert.equal(finishes[1].id, "skip-me");

  // 3. Cancelación a mitad limpia temporizadores e invoca onCancel una sola vez
  phases.length = 0;
  ctrl.start({ id: "cancel-me" }, { reducedMotion: false });
  clock.runNext(); // opening
  assert.equal(ctrl.cancel(), true);
  assert.equal(ctrl.cancel(), false);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(ctrl.getState().active, false);
  assert.equal(ctrl.getState().phase, "idle");
  assert.equal(cancels.length, 1);
  assert.equal(cancels[0].id, "cancel-me");
  assert.deepEqual(phases, ["framing", "opening", "idle"]);
});
