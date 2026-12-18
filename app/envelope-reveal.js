/* Archivito 0.5A (PR 3/3) — controlador puro y cancelable de la animación 3D de apertura de sobre.
   Sin dependencias externas, respeta prefers-reduced-motion y evita fugas de temporizadores/URLs. */
(function initEnvelopeReveal(root) {
  "use strict";

  const PHASES = Object.freeze(["idle", "framing", "opening", "emerging", "settled"]);
  const NORMAL_TIMINGS = Object.freeze({
    openDelayMs: 160,
    emergeDelayMs: 560,
    settleDelayMs: 1260,
  });
  const REDUCED_TIMINGS = Object.freeze({
    openDelayMs: 0,
    emergeDelayMs: 0,
    settleDelayMs: 160,
  });

  function pickPreviewBlob(record, preferDerived = true) {
    const page = Array.isArray(record?.pages) && record.pages.length > 0 ? record.pages[0] : null;
    if (page) {
      if (preferDerived && page.frontDerived instanceof Blob) {
        return page.frontDerived;
      }
      if (page.front instanceof Blob) {
        return page.front;
      }
      if (page.thumb instanceof Blob) {
        return page.thumb;
      }
    }
    if (record?.thumb instanceof Blob) {
      return record.thumb;
    }
    if (record?.front instanceof Blob) {
      return record.front;
    }
    return null;
  }

  function detectReducedMotion(win) {
    try {
      return Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
      return false;
    }
  }

  function resolveTimings(reducedMotion, overrides = {}) {
    const base = reducedMotion ? REDUCED_TIMINGS : NORMAL_TIMINGS;
    const pick = (key) => {
      const candidate = overrides?.[key];
      return Number.isFinite(candidate) && candidate >= 0 ? candidate : base[key];
    };
    return {
      openDelayMs: pick("openDelayMs"),
      emergeDelayMs: pick("emergeDelayMs"),
      settleDelayMs: pick("settleDelayMs"),
    };
  }

  function createRevealController(options = {}) {
    const schedule = typeof options.setTimeout === "function"
      ? options.setTimeout
      : (fn, ms) => globalThis.setTimeout(fn, ms);
    const cancelSchedule = typeof options.clearTimeout === "function"
      ? options.clearTimeout
      : (id) => globalThis.clearTimeout(id);
    const onPhase = typeof options.onPhase === "function" ? options.onPhase : () => {};
    const onFinish = typeof options.onFinish === "function" ? options.onFinish : () => {};
    const onCancel = typeof options.onCancel === "function" ? options.onCancel : () => {};

    let state = { active: false, phase: "idle", token: 0, payload: null };
    let timers = [];

    function clearTimers() {
      for (const id of timers) {
        cancelSchedule(id);
      }
      timers = [];
    }

    function setPhase(token, nextPhase) {
      if (!state.active || state.token !== token) {
        return;
      }
      state = { ...state, phase: nextPhase };
      onPhase(nextPhase, state.payload);
    }

    function finish(token) {
      if (!state.active || state.token !== token) {
        return;
      }
      const payload = state.payload;
      clearTimers();
      state = { active: false, phase: "settled", token, payload: null };
      onPhase("settled", payload);
      onFinish(payload);
    }

    function cancel() {
      const wasActive = state.active;
      const prevPayload = state.payload;
      clearTimers();
      state = { active: false, phase: "idle", token: state.token + 1, payload: null };
      if (wasActive) {
        onPhase("idle", null);
        onCancel(prevPayload);
      }
      return wasActive;
    }

    function skip() {
      if (!state.active) {
        return false;
      }
      finish(state.token);
      return true;
    }

    function start(payload, runOptions = {}) {
      cancel();
      const token = state.token + 1;
      const reducedMotion = typeof runOptions.reducedMotion === "boolean"
        ? runOptions.reducedMotion
        : detectReducedMotion(runOptions.window ?? globalThis.window);
      const timings = resolveTimings(reducedMotion, runOptions.timings);
      state = { active: true, phase: "framing", token, payload };
      onPhase("framing", payload);

      if (reducedMotion) {
        timers.push(schedule(() => finish(token), timings.settleDelayMs));
        return token;
      }

      timers.push(schedule(() => setPhase(token, "opening"), timings.openDelayMs));
      timers.push(schedule(() => setPhase(token, "emerging"), timings.emergeDelayMs));
      timers.push(schedule(() => finish(token), timings.settleDelayMs));
      return token;
    }

    function getState() {
      return { active: state.active, phase: state.phase, payload: state.payload };
    }

    return Object.freeze({ start, skip, cancel, getState });
  }

  const api = Object.freeze({
    PHASES,
    NORMAL_TIMINGS,
    REDUCED_TIMINGS,
    pickPreviewBlob,
    detectReducedMotion,
    resolveTimings,
    createRevealController,
  });

  root.ArchivitoEnvelopeReveal = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis === "object" ? globalThis : this);
