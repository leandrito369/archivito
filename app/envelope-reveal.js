/* Archivito 0.5A — controlador puro, adaptable y cancelable de la animación 3D de apertura de sobre.
   Incluye muestreo del color real del sobre, espera de decodificación de imágenes y respeto de
   prefers-reduced-motion sin saltos abruptos. Sin dependencias externas. */
(function initEnvelopeReveal(root) {
  "use strict";

  const PHASES = Object.freeze([
    "idle",
    "framing",
    "flipping",
    "opening",
    "emerging",
    "presenting",
    "settled",
  ]);

  const NORMAL_TIMINGS = Object.freeze({
    flipDelayMs: 420,
    openDelayMs: 1560,
    emergeDelayMs: 2760,
    presentDelayMs: 3900,
    settleDelayMs: 4650,
  });

  const REDUCED_TIMINGS = Object.freeze({
    flipDelayMs: 0,
    openDelayMs: 260,
    emergeDelayMs: 1020,
    presentDelayMs: 1760,
    settleDelayMs: 2220,
  });

  function clampByte(value) {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.max(0, Math.min(255, Math.round(value)));
  }

  function toHex(r, g, b) {
    const part = (n) => clampByte(n).toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`;
  }

  function mixRgb(a, b, weight) {
    const w = Math.max(0, Math.min(1, weight));
    const inv = 1 - w;
    return [
      clampByte(a[0] * inv + b[0] * w),
      clampByte(a[1] * inv + b[1] * w),
      clampByte(a[2] * inv + b[2] * w),
    ];
  }

  function luminance(rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function normalizePaperRgb(rgb) {
    const base = [clampByte(rgb[0]), clampByte(rgb[1]), clampByte(rgb[2])];
    const lum = luminance(base);
    if (lum < 64) {
      const lift = (64 - lum) / 190;
      return mixRgb(base, [196, 184, 168], Math.min(0.42, lift));
    }
    if (lum > 242) {
      const soften = (lum - 242) / 60;
      return mixRgb(base, [224, 218, 210], Math.min(0.28, soften));
    }
    return base;
  }

  function buildEnvelopePaletteFromRgb(rgb) {
    const base = normalizePaperRgb(rgb);
    const light = mixRgb(base, [255, 253, 248], 0.26);
    const mid = mixRgb(base, [42, 30, 21], 0.1);
    const dark = mixRgb(base, [30, 21, 14], 0.24);
    const inside = mixRgb(base, [36, 25, 17], 0.34);
    const seam = mixRgb(base, [27, 18, 11], 0.42);
    const rim = mixRgb(base, [255, 250, 240], 0.46);
    return Object.freeze({
      base: toHex(base[0], base[1], base[2]),
      light: toHex(light[0], light[1], light[2]),
      mid: toHex(mid[0], mid[1], mid[2]),
      dark: toHex(dark[0], dark[1], dark[2]),
      inside: toHex(inside[0], inside[1], inside[2]),
      seam: toHex(seam[0], seam[1], seam[2]),
      rim: toHex(rim[0], rim[1], rim[2]),
    });
  }

  const DEFAULT_ENVELOPE_PALETTE = buildEnvelopePaletteFromRgb([214, 191, 156]);

  function extractEnvelopePaletteFromImageData(rgbaData, width, height) {
    if (!rgbaData || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      return DEFAULT_ENVELOPE_PALETTE;
    }
    if (rgbaData.length < width * height * 4) {
      return DEFAULT_ENVELOPE_PALETTE;
    }
    const xStart = Math.floor(width * 0.2);
    const xEnd = Math.max(xStart + 1, Math.ceil(width * 0.8));
    const yStart = Math.floor(height * 0.2);
    const yEnd = Math.max(yStart + 1, Math.ceil(height * 0.8));
    const samples = [];
    for (let y = yStart; y < yEnd; y += 1) {
      for (let x = xStart; x < xEnd; x += 1) {
        const idx = (y * width + x) * 4;
        if (rgbaData[idx + 3] < 128) {
          continue;
        }
        const rgb = [rgbaData[idx], rgbaData[idx + 1], rgbaData[idx + 2]];
        samples.push({ rgb, lum: luminance(rgb) });
      }
    }
    if (samples.length === 0) {
      return DEFAULT_ENVELOPE_PALETTE;
    }
    samples.sort((a, b) => a.lum - b.lum);
    const lo = Math.floor(samples.length * 0.5);
    const hi = Math.max(lo + 1, Math.ceil(samples.length * 0.88));
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    const count = hi - lo;
    for (let i = lo; i < hi; i += 1) {
      sumR += samples[i].rgb[0];
      sumG += samples[i].rgb[1];
      sumB += samples[i].rgb[2];
    }
    return buildEnvelopePaletteFromRgb([sumR / count, sumG / count, sumB / count]);
  }

  function sampleEnvelopePalette(imgEl, doc = globalThis.document) {
    if (!imgEl || !doc?.createElement) {
      return DEFAULT_ENVELOPE_PALETTE;
    }
    const natW = imgEl.naturalWidth || imgEl.width || 0;
    const natH = imgEl.naturalHeight || imgEl.height || 0;
    if (natW <= 0 || natH <= 0) {
      return DEFAULT_ENVELOPE_PALETTE;
    }
    try {
      const size = 24;
      const canvas = doc.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        return DEFAULT_ENVELOPE_PALETTE;
      }
      ctx.drawImage(imgEl, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      return extractEnvelopePaletteFromImageData(data, size, size);
    } catch {
      return DEFAULT_ENVELOPE_PALETTE;
    }
  }

  function waitForSingleImage(imgEl) {
    if (!imgEl?.getAttribute?.("src")) {
      return Promise.resolve();
    }
    if (typeof imgEl.decode === "function") {
      return imgEl.decode().catch(() => {});
    }
    if (imgEl.complete) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = () => {
        imgEl.removeEventListener?.("load", done);
        imgEl.removeEventListener?.("error", done);
        resolve();
      };
      imgEl.addEventListener?.("load", done, { once: true });
      imgEl.addEventListener?.("error", done, { once: true });
    });
  }

  function waitForImagesReady(images, maxWaitMs = 360) {
    const list = Array.isArray(images) ? images.filter(Boolean) : [];
    if (list.length === 0) {
      return Promise.resolve();
    }
    const allReady = Promise.all(list.map(waitForSingleImage)).then(() => {});
    const budget = Number.isFinite(maxWaitMs) && maxWaitMs > 0 ? maxWaitMs : 360;
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timerId);
        resolve();
      };
      const timerId = globalThis.setTimeout(finish, budget);
      allReady.then(finish, finish);
    });
  }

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
      flipDelayMs: pick("flipDelayMs"),
      openDelayMs: pick("openDelayMs"),
      emergeDelayMs: pick("emergeDelayMs"),
      presentDelayMs: pick("presentDelayMs"),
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

      const planned = [
        schedule(() => setPhase(token, "opening"), timings.openDelayMs),
        schedule(() => setPhase(token, "emerging"), timings.emergeDelayMs),
        schedule(() => setPhase(token, "presenting"), timings.presentDelayMs),
        schedule(() => finish(token), timings.settleDelayMs),
      ];
      if (!reducedMotion && timings.flipDelayMs > 0) {
        planned.unshift(schedule(() => setPhase(token, "flipping"), timings.flipDelayMs));
      }
      timers.push(...planned);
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
    DEFAULT_ENVELOPE_PALETTE,
    buildEnvelopePaletteFromRgb,
    extractEnvelopePaletteFromImageData,
    sampleEnvelopePalette,
    waitForImagesReady,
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
