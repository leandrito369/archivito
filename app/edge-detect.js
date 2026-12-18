/* Archivito 0.5B (RF-25) — detección asistida local de bordes de documentos (cartas, sobres, fotos).
   100 % en memoria sobre ImageData/Canvas, sin dependencias externas ni modificación del original.
   Siempre devuelve 4 esquinas normalizadas [TL, TR, BR, BL] editables manualmente por el usuario. */
(function initEdgeDetect(root) {
  "use strict";

  const DEFAULT_MAX_SIDE = 200;
  const MIN_CONTRAST_THRESHOLD = 18;
  const MIN_AREA_RATIO = 0.08;
  const MAX_AREA_RATIO = 0.94;
  const MIN_FILL_RATIO = 0.62;

  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  function quadArea(points) {
    let sum = 0;
    for (let i = 0; i < 4; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % 4];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) * 0.5;
  }

  function isValidQuad(points) {
    if (!Array.isArray(points) || points.length !== 4) {
      return false;
    }
    if (points.some((p) => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) {
      return false;
    }
    let sign = 0;
    for (let i = 0; i < 4; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % 4];
      const c = points[(i + 2) % 4];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) < 1e-5) {
        return false;
      }
      const nextSign = Math.sign(cross);
      if (sign === 0) {
        sign = nextSign;
      } else if (nextSign !== sign) {
        return false;
      }
    }
    return quadArea(points) > 0.005;
  }

  function downsampleRgba(rgba, srcW, srcH, maxSide = DEFAULT_MAX_SIDE) {
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const width = Math.max(8, Math.round(srcW * scale));
    const height = Math.max(8, Math.round(srcH * scale));
    const size = width * height;
    const r = new Float32Array(size);
    const g = new Float32Array(size);
    const b = new Float32Array(size);
    const stepX = srcW / width;
    const stepY = srcH / height;

    for (let y = 0; y < height; y += 1) {
      const sy = Math.min(srcH - 1, Math.floor((y + 0.5) * stepY));
      const rowOffset = sy * srcW;
      const dstRow = y * width;
      for (let x = 0; x < width; x += 1) {
        const sx = Math.min(srcW - 1, Math.floor((x + 0.5) * stepX));
        const srcIdx = (rowOffset + sx) * 4;
        const dstIdx = dstRow + x;
        r[dstIdx] = rgba[srcIdx];
        g[dstIdx] = rgba[srcIdx + 1];
        b[dstIdx] = rgba[srcIdx + 2];
      }
    }
    return { width, height, r, g, b };
  }

  function medianOf(values) {
    const sorted = values.toSorted((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted[mid];
  }

  function estimateBorderColor(grid) {
    const { width, height, r, g, b } = grid;
    const rimX = Math.max(2, Math.floor(width * 0.06));
    const rimY = Math.max(2, Math.floor(height * 0.06));
    const rs = [];
    const gs = [];
    const bs = [];
    for (let y = 0; y < height; y += 1) {
      const isVerticalRim = y < rimY || y >= height - rimY;
      for (let x = 0; x < width; x += 1) {
        if (!isVerticalRim && x >= rimX && x < width - rimX) {
          continue;
        }
        const idx = y * width + x;
        rs.push(r[idx]);
        gs.push(g[idx]);
        bs.push(b[idx]);
      }
    }
    return { r: medianOf(rs), g: medianOf(gs), b: medianOf(bs) };
  }

  function boxAverage(src, width, height, x, y) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(height - 1, y + 1);
    const x0 = Math.max(0, x - 1);
    const x1 = Math.min(width - 1, x + 1);
    let sum = 0;
    let count = 0;
    for (let yy = y0; yy <= y1; yy += 1) {
      const row = yy * width;
      for (let xx = x0; xx <= x1; xx += 1) {
        sum += src[row + xx];
        count += 1;
      }
    }
    return sum / count;
  }

  function blurBox3x3(src, width, height) {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        out[row + x] = boxAverage(src, width, height, x, y);
      }
    }
    return out;
  }

  function buildDistanceMap(grid, bg) {
    const { width, height, r, g, b } = grid;
    const raw = new Float32Array(width * height);
    const invNorm = 255 / Math.hypot(255, 255, 255);
    for (let i = 0; i < raw.length; i += 1) {
      const dr = r[i] - bg.r;
      const dg = g[i] - bg.g;
      const db = b[i] - bg.b;
      raw[i] = Math.min(255, Math.hypot(dr, dg, db) * invNorm);
    }
    return blurBox3x3(raw, width, height);
  }

  function computeOtsuThreshold(distMap) {
    const bins = 64;
    const hist = new Int32Array(bins);
    let maxVal = 0;
    for (const val of distMap) {
      if (val > maxVal) {
        maxVal = val;
      }
      const bin = Math.min(bins - 1, Math.floor((val / 256) * bins));
      hist[bin] += 1;
    }
    if (maxVal < MIN_CONTRAST_THRESHOLD) {
      return null;
    }
    const total = distMap.length;
    let sumTotal = 0;
    for (let i = 0; i < bins; i += 1) {
      sumTotal += i * hist[i];
    }
    let sumBg = 0;
    let weightBg = 0;
    let bestVar = -1;
    let bestBin = 0;
    for (let i = 0; i < bins - 1; i += 1) {
      weightBg += hist[i];
      if (weightBg === 0) {
        continue;
      }
      const weightFg = total - weightBg;
      if (weightFg === 0) {
        break;
      }
      sumBg += i * hist[i];
      const meanBg = sumBg / weightBg;
      const meanFg = (sumTotal - sumBg) / weightFg;
      const diff = meanBg - meanFg;
      const variance = weightBg * weightFg * diff * diff;
      if (variance > bestVar) {
        bestVar = variance;
        bestBin = i;
      }
    }
    const threshold = ((bestBin + 0.5) / bins) * 256;
    return threshold >= MIN_CONTRAST_THRESHOLD ? threshold : null;
  }

  function isBoundaryPixel(mask, x, y, width, height) {
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
      return true;
    }
    const idx = y * width + x;
    return !mask[idx - 1] || !mask[idx + 1] || !mask[idx - width] || !mask[idx + width];
  }

  function enqueueNeighbor(mask, visited, queue, tail, nextIdx) {
    if (!mask[nextIdx] || visited[nextIdx]) {
      return tail;
    }
    visited[nextIdx] = 1;
    queue[tail] = nextIdx;
    return tail + 1;
  }

  function floodComponent(mask, visited, startIdx, width, height, queue) {
    let head = 0;
    let tail = 0;
    queue[tail] = startIdx;
    tail += 1;
    visited[startIdx] = 1;
    const boundary = [];
    let count = 0;

    while (head < tail) {
      const idx = queue[head];
      head += 1;
      count += 1;
      const x = idx % width;
      const y = (idx - x) / width;
      if (isBoundaryPixel(mask, x, y, width, height)) {
        boundary.push({ x, y });
      }
      if (x > 0) {
        tail = enqueueNeighbor(mask, visited, queue, tail, idx - 1);
      }
      if (x + 1 < width) {
        tail = enqueueNeighbor(mask, visited, queue, tail, idx + 1);
      }
      if (y > 0) {
        tail = enqueueNeighbor(mask, visited, queue, tail, idx - width);
      }
      if (y + 1 < height) {
        tail = enqueueNeighbor(mask, visited, queue, tail, idx + width);
      }
    }
    return { count, boundary };
  }

  function findLargestDocumentComponent(distMap, width, height, threshold) {
    const size = width * height;
    const mask = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      if (distMap[i] >= threshold) {
        mask[i] = 1;
      }
    }
    const visited = new Uint8Array(size);
    const queue = new Int32Array(size);
    let best = null;
    for (let i = 0; i < size; i += 1) {
      if (!mask[i] || visited[i]) {
        continue;
      }
      const comp = floodComponent(mask, visited, i, width, height, queue);
      if (!best || comp.count > best.count) {
        best = comp;
      }
    }
    return best;
  }

  function cross2d(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function convexHull(points) {
    if (!Array.isArray(points) || points.length < 3) {
      return [];
    }
    const sorted = points.toSorted((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
    const lower = [];
    for (const p of sorted) {
      while (lower.length >= 2 && cross2d(lower.at(-2), lower.at(-1), p) <= 0) {
        lower.pop();
      }
      lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const p = sorted[i];
      while (upper.length >= 2 && cross2d(upper.at(-2), upper.at(-1), p) <= 0) {
        upper.pop();
      }
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return [...lower, ...upper];
  }

  function initialQuadIndices(hull) {
    const n = hull.length;
    const pickExtreme = (scoreFn) => {
      let bestIdx = 0;
      let bestVal = scoreFn(hull[0]);
      for (let i = 1; i < n; i += 1) {
        const val = scoreFn(hull[i]);
        if (val > bestVal) {
          bestVal = val;
          bestIdx = i;
        }
      }
      return bestIdx;
    };
    const raw = [
      pickExtreme((p) => -(p.x + p.y)),
      pickExtreme((p) => p.x - p.y),
      pickExtreme((p) => p.x + p.y),
      pickExtreme((p) => p.y - p.x),
    ];
    const unique = [...new Set(raw)].toSorted((a, b) => a - b);
    if (unique.length === 4) {
      return unique;
    }
    return [
      0,
      Math.floor(n / 4),
      Math.floor(n / 2),
      Math.floor((3 * n) / 4),
    ];
  }

  function optimizeQuadSlot(hull, next, slot) {
    const n = hull.length;
    const prevIdx = next[(slot + 3) % 4];
    const nextIdx = next[(slot + 1) % 4];
    let bestIdx = next[slot];
    let bestArea = quadArea(next.map((idx) => hull[idx]));
    let cursor = (prevIdx + 1) % n;
    while (cursor !== nextIdx) {
      next[slot] = cursor;
      const candidateArea = quadArea(next.map((idx) => hull[idx]));
      if (candidateArea > bestArea) {
        bestArea = candidateArea;
        bestIdx = cursor;
      }
      cursor = (cursor + 1) % n;
    }
    next[slot] = bestIdx;
  }

  function optimizeQuadIndices(hull, indices) {
    const next = [...indices];
    for (let pass = 0; pass < 3; pass += 1) {
      for (let slot = 0; slot < 4; slot += 1) {
        optimizeQuadSlot(hull, next, slot);
      }
    }
    return next;
  }

  function bestQuadFromHull(hull) {
    if (!Array.isArray(hull) || hull.length < 4) {
      return null;
    }
    if (hull.length === 4) {
      return hull;
    }
    const seeded = initialQuadIndices(hull);
    const refined = optimizeQuadIndices(hull, seeded);
    return refined.map((idx) => hull[idx]);
  }

  function orderQuadCorners(points) {
    if (!Array.isArray(points) || points.length !== 4) {
      return null;
    }
    const cx = points.reduce((sum, p) => sum + p.x, 0) / 4;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / 4;
    // En coordenadas de imagen (+Y hacia abajo), atan2 creciente recorre en sentido horario.
    const clockwise = points.toSorted(
      (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
    );
    let tlIdx = 0;
    let minSum = clockwise[0].x + clockwise[0].y;
    for (let i = 1; i < 4; i += 1) {
      const sum = clockwise[i].x + clockwise[i].y;
      if (sum < minSum) {
        minSum = sum;
        tlIdx = i;
      }
    }
    return [
      clockwise[tlIdx],
      clockwise[(tlIdx + 1) % 4],
      clockwise[(tlIdx + 2) % 4],
      clockwise[(tlIdx + 3) % 4],
    ];
  }

  function failureResult(reason) {
    return Object.freeze({ ok: false, points: null, confidence: 0, areaRatio: 0, reason });
  }

  function isValidImageData(imageData) {
    if (!imageData?.data || !Number.isInteger(imageData.width) || !Number.isInteger(imageData.height)) {
      return false;
    }
    return imageData.width >= 16
      && imageData.height >= 16
      && imageData.data.length >= imageData.width * imageData.height * 4;
  }

  function evaluateQuadCandidate(comp, compAreaRatio, grid, threshold) {
    const hull = convexHull(comp.boundary);
    const orderedPx = orderQuadCorners(bestQuadFromHull(hull));
    if (!orderedPx) {
      return failureResult("no-quad");
    }
    const maxX = Math.max(1, grid.width - 1);
    const maxY = Math.max(1, grid.height - 1);
    const normQuad = orderedPx.map((p) => ({
      x: clamp01(p.x / maxX),
      y: clamp01(p.y / maxY),
    }));
    if (!isValidQuad(normQuad)) {
      return failureResult("invalid-quad");
    }
    const normQuadArea = quadArea(normQuad);
    if (normQuadArea < MIN_AREA_RATIO || normQuadArea > MAX_AREA_RATIO) {
      return failureResult("area-out-of-range");
    }
    const fillRatio = Math.min(compAreaRatio, normQuadArea) / Math.max(compAreaRatio, normQuadArea);
    if (fillRatio < MIN_FILL_RATIO) {
      return failureResult("low-rectangularity");
    }
    const contrastScore = Math.min(1, threshold / 48);
    const confidence = Math.round((0.65 * fillRatio + 0.35 * contrastScore) * 100) / 100;
    return Object.freeze({
      ok: true,
      points: normQuad,
      confidence,
      areaRatio: Math.round(normQuadArea * 1000) / 1000,
      reason: "detected",
    });
  }

  function detectDocumentQuad(imageData, options = {}) {
    if (!isValidImageData(imageData)) {
      return failureResult("invalid-input");
    }
    const maxSide = Number.isInteger(options.maxSide) && options.maxSide >= 40 ? options.maxSide : DEFAULT_MAX_SIDE;
    const grid = downsampleRgba(imageData.data, imageData.width, imageData.height, maxSide);
    const bg = estimateBorderColor(grid);
    const distMap = buildDistanceMap(grid, bg);
    const threshold = computeOtsuThreshold(distMap);
    if (threshold === null) {
      return failureResult("low-contrast");
    }
    const comp = findLargestDocumentComponent(distMap, grid.width, grid.height, threshold);
    if (!comp) {
      return failureResult("no-component");
    }
    const compAreaRatio = comp.count / (grid.width * grid.height);
    if (compAreaRatio < MIN_AREA_RATIO || compAreaRatio > MAX_AREA_RATIO) {
      return failureResult("area-out-of-range");
    }
    return evaluateQuadCandidate(comp, compAreaRatio, grid, threshold);
  }

  function detectFromCanvas(canvas, options = {}) {
    if (!canvas?.width || !canvas.height || typeof canvas.getContext !== "function") {
      return failureResult("invalid-canvas");
    }
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        return failureResult("invalid-canvas");
      }
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return detectDocumentQuad(imageData, options);
    } catch {
      return failureResult("canvas-read-error");
    }
  }

  const api = Object.freeze({
    DEFAULT_MAX_SIDE,
    isValidQuad,
    convexHull,
    orderQuadCorners,
    detectDocumentQuad,
    detectFromCanvas,
  });

  root.ArchivitoEdgeDetect = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis === "object" ? globalThis : this);
