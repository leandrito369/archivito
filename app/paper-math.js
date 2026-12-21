/* Archivito 0.3B.2 (RF-18) — matemáticas puras para papel curvado, pliegues aproximados,
   grosor regulable y utilidades táctiles. Sin dependencias externas; ejecutable con Node. */
(function initPaperMath(root) {
  "use strict";

  const THICKNESS = 0.025;
  const MIN_THICKNESS = 0.008;
  const MAX_THICKNESS = 0.075;
  const DEFAULT_FOLD_MODE = "none";
  const DEFAULT_FOLD_DEPTH = 0.55;
  const HINGE_RADIUS = 0.055;
  const FOLD_MODES = Object.freeze(["none", "half-h", "trifold-h", "half-v", "quarter"]);

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function normalizeFoldMode(mode) {
    return FOLD_MODES.includes(mode) ? mode : DEFAULT_FOLD_MODE;
  }

  function normalizeFoldDepth(depth) {
    const n = Number(depth);
    return Number.isFinite(n) ? clamp(n, 0, 1) : 0;
  }

  function normalizeThickness(thickness) {
    const n = Number(thickness);
    return Number.isFinite(n) ? clamp(n, MIN_THICKNESS, MAX_THICKNESS) : THICKNESS;
  }

  function thicknessLabel(thickness) {
    const t = normalizeThickness(thickness);
    if (t < 0.018) {
      return "Fino";
    }
    if (t > 0.045) {
      return "Cartulina";
    }
    return "Normal";
  }

  function smoothAbs(d) {
    return Math.hypot(d, HINGE_RADIUS) - HINGE_RADIUS;
  }

  function smoothRamp(d) {
    return 0.5 * (d + Math.hypot(d, HINGE_RADIUS));
  }

  function foldProfile(u, v, foldMode = DEFAULT_FOLD_MODE, foldDepth = 0) {
    const mode = normalizeFoldMode(foldMode);
    const depth = normalizeFoldDepth(foldDepth);
    if (mode === "none" || depth <= 0) {
      return 0;
    }
    if (mode === "half-h") {
      return depth * 0.34 * smoothAbs(v);
    }
    if (mode === "trifold-h") {
      const third = 1 / 3;
      return depth * 0.44 * (smoothRamp(v - third) + smoothRamp(-third - v));
    }
    if (mode === "half-v") {
      return depth * 0.32 * smoothAbs(u);
    }
    return depth * (0.25 * smoothAbs(v) + 0.23 * smoothAbs(u));
  }

  function shape(x, y, width, height, curvature = 0.28, options = {}) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new Error("Dimensiones de papel inválidas.");
    }
    const bend = clamp(curvature, 0, 1);
    const u = clamp(x / (width / 2), -1, 1);
    const v = clamp(y / (height / 2), -1, 1);
    // Centro relativamente plano; márgenes levantados, onda tenue y pliegue aproximado opcional.
    const baseBend = bend * (0.15 * u * u + 0.014 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u));
    const fold = foldProfile(u, v, options?.foldMode, options?.foldDepth);
    return baseBend + fold;
  }

  function dimensions(imageWidth, imageHeight) {
    if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) {
      throw new Error("Tamaño de fotografía inválido.");
    }
    const ratio = clamp(imageWidth / imageHeight, 0.38, 2.5);
    return { width: 2.4 * ratio, height: 2.4, ratio };
  }

  function resolveThickness(options) {
    return options?.thickness === undefined ? THICKNESS : normalizeThickness(options.thickness);
  }

  function surfaceGeometry(width, height, curvature, side = "front", nx = 32, ny = 32, options = {}) {
    if (!["front", "back"].includes(side) || nx < 2 || ny < 2 || nx > 128 || ny > 128) {
      throw new Error("Superficie inválida.");
    }
    const halfThick = resolveThickness(options) / 2;
    const positions = new Float32Array((nx + 1) * (ny + 1) * 3);
    let i = 0;
    for (let row = 0; row <= ny; row += 1) {
      for (let col = 0; col <= nx; col += 1) {
        const x = (col / nx - 0.5) * width;
        const y = (0.5 - row / ny) * height;
        positions[i++] = x;
        positions[i++] = y;
        // La superficie de atrás gira 180° en Y al crear la malla.
        positions[i++] = side === "front"
          ? shape(x, y, width, height, curvature, options) + halfThick
          : halfThick - shape(-x, y, width, height, curvature, options);
      }
    }
    return positions;
  }

  function edgeGeometry(width, height, curvature, steps = 32, options = {}) {
    const halfThick = resolveThickness(options) / 2;
    const vertices = [];
    const indices = [];
    const edges = [
      (t) => ({ x: (t - 0.5) * width, y: height / 2 }),
      (t) => ({ x: width / 2, y: (0.5 - t) * height }),
      (t) => ({ x: (0.5 - t) * width, y: -height / 2 }),
      (t) => ({ x: -width / 2, y: (t - 0.5) * height }),
    ];
    for (const edge of edges) {
      const base = vertices.length / 3;
      for (let i = 0; i <= steps; i += 1) {
        const { x, y } = edge(i / steps);
        const z = shape(x, y, width, height, curvature, options);
        vertices.push(x, y, z + halfThick, x, y, z - halfThick);
      }
      for (let i = 0; i < steps; i += 1) {
        const v = base + i * 2;
        indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    return { positions: new Float32Array(vertices), indices: Uint16Array.from(indices) };
  }

  function clampPanTarget(target, dims) {
    const maxX = Math.max(0.4, (dims?.width || 1.8) * 0.52);
    const maxY = Math.max(0.4, (dims?.height || 2.4) * 0.52);
    return {
      x: clamp(Number(target?.x) || 0, -maxX, maxX),
      y: clamp(Number(target?.y) || 0, -maxY, maxY),
      z: 0,
    };
  }

  function nextDoubleTapDistance(currentDistance, defaultDistance, minDistance = 1.2) {
    const safeDefault = Math.max(minDistance, Number(defaultDistance) || 4);
    const safeCurrent = Number.isFinite(Number(currentDistance)) ? Number(currentDistance) : safeDefault;
    if (safeCurrent > safeDefault * 0.78) {
      return Math.max(minDistance, safeDefault * 0.56);
    }
    return safeDefault;
  }

  function detectHorizontalSwipe(dx, dy, elapsedMs) {
    const adx = Math.abs(Number(dx) || 0);
    const ady = Math.abs(Number(dy) || 0);
    const elapsed = Number(elapsedMs);
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 700) {
      return 0;
    }
    if (adx < 56 || adx <= ady * 1.6) {
      return 0;
    }
    return dx < 0 ? -1 : 1;
  }

  function detectDoubleTap(lastTap, now, x, y) {
    const prevTime = Number(lastTap?.time) || 0;
    const dist = Math.hypot((Number(x) || 0) - (Number(lastTap?.x) || 0), (Number(y) || 0) - (Number(lastTap?.y) || 0));
    if (prevTime > 0 && now - prevTime <= 320 && dist < 26) {
      return { triggered: true, nextTap: { time: 0, x: 0, y: 0 } };
    }
    return { triggered: false, nextTap: { time: now, x, y } };
  }

  const api = Object.freeze({
    THICKNESS,
    MIN_THICKNESS,
    MAX_THICKNESS,
    DEFAULT_FOLD_MODE,
    DEFAULT_FOLD_DEPTH,
    FOLD_MODES,
    normalizeFoldMode,
    normalizeFoldDepth,
    normalizeThickness,
    thicknessLabel,
    foldProfile,
    shape,
    dimensions,
    surfaceGeometry,
    edgeGeometry,
    clampPanTarget,
    nextDoubleTapDistance,
    detectHorizontalSwipe,
    detectDoubleTap,
  });

  root.ArchivitoPaperMath = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis === "object" ? globalThis : this);
