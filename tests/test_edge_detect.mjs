import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const EdgeDetect = require("../app/edge-detect.js");
const Perspective = require("../app/perspective.js");

function makeCanvasData(width, height, bgRgb) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = bgRgb[0];
    data[i * 4 + 1] = bgRgb[1];
    data[i * 4 + 2] = bgRgb[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function pointInConvexQuad(px, py, quad) {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (Math.abs(cross) < 1e-9) {
      continue;
    }
    const next = Math.sign(cross);
    if (sign === 0) {
      sign = next;
    } else if (next !== sign) {
      return false;
    }
  }
  return true;
}

function drawQuad(img, normQuad, fillRgb) {
  const pxQuad = normQuad.map((p) => ({ x: p.x * (img.width - 1), y: p.y * (img.height - 1) }));
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      if (pointInConvexQuad(x, y, pxQuad)) {
        const idx = (y * img.width + x) * 4;
        img.data[idx] = fillRgb[0];
        img.data[idx + 1] = fillRgb[1];
        img.data[idx + 2] = fillRgb[2];
      }
    }
  }
}

function assertCornersClose(actual, expected, tolerance = 0.045) {
  assert.equal(actual.length, 4);
  for (let i = 0; i < 4; i += 1) {
    const dist = Math.hypot(actual[i].x - expected[i].x, actual[i].y - expected[i].y);
    assert.ok(
      dist <= tolerance,
      `Esquina ${i} fuera de tolerancia: esperado (${expected[i].x.toFixed(3)}, ${expected[i].y.toFixed(3)}), obtenido (${actual[i].x.toFixed(3)}, ${actual[i].y.toFixed(3)}), dist=${dist.toFixed(3)}`,
    );
  }
}

test("edge-detect.js: detecta carta clara en perspectiva trapezoidal sobre mesa oscura (con trazos internos)", () => {
  const img = makeCanvasData(240, 180, [44, 34, 26]);
  const expected = [
    { x: 0.2, y: 0.14 },
    { x: 0.82, y: 0.18 },
    { x: 0.76, y: 0.86 },
    { x: 0.14, y: 0.8 },
  ];
  drawQuad(img, expected, [242, 232, 212]);

  // Agregar líneas de "escritura" oscura dentro del papel para comprobar que no rompen el contorno
  for (let row = 55; row <= 125; row += 16) {
    for (let x = 75; x <= 160; x += 1) {
      const idx = (row * img.width + x) * 4;
      img.data[idx] = 52;
      img.data[idx + 1] = 44;
      img.data[idx + 2] = 38;
    }
  }

  const res = EdgeDetect.detectDocumentQuad(img);
  assert.equal(res.ok, true);
  assert.equal(res.reason, "detected");
  assert.ok(res.confidence >= 0.75);
  assert.equal(Perspective.valid(res.points), true);
  assertCornersClose(res.points, expected, 0.04);
});

test("edge-detect.js: detecta sobre celeste rotado sobre fondo blanco", () => {
  const img = makeCanvasData(220, 220, [246, 245, 242]);
  const expected = [
    { x: 0.25, y: 0.18 },
    { x: 0.82, y: 0.28 },
    { x: 0.74, y: 0.84 },
    { x: 0.17, y: 0.74 },
  ];
  drawQuad(img, expected, [120, 165, 205]);

  const res = EdgeDetect.detectDocumentQuad(img);
  assert.equal(res.ok, true);
  assert.equal(Perspective.valid(res.points), true);
  assertCornersClose(res.points, expected, 0.04);
});

test("edge-detect.js: falla limpiamente ante imagen uniforme, muy pequeña, circular o inválida", () => {
  // 1) Imagen uniforme (sin contraste)
  const solid = makeCanvasData(120, 100, [140, 140, 140]);
  const solidRes = EdgeDetect.detectDocumentQuad(solid);
  assert.equal(solidRes.ok, false);
  assert.equal(solidRes.reason, "low-contrast");

  // 2) Objeto diminuto (< 8 % del área)
  const tiny = makeCanvasData(160, 160, [30, 30, 30]);
  drawQuad(tiny, [
    { x: 0.45, y: 0.45 },
    { x: 0.55, y: 0.45 },
    { x: 0.55, y: 0.55 },
    { x: 0.45, y: 0.55 },
  ], [240, 240, 240]);
  const tinyRes = EdgeDetect.detectDocumentQuad(tiny);
  assert.equal(tinyRes.ok, false);
  assert.equal(tinyRes.reason, "area-out-of-range");

  // 3) Forma muy delgada en L (baja rectangularidad)
  const lShape = makeCanvasData(160, 160, [25, 25, 25]);
  drawQuad(lShape, [
    { x: 0.15, y: 0.15 },
    { x: 0.24, y: 0.15 },
    { x: 0.24, y: 0.85 },
    { x: 0.15, y: 0.85 },
  ], [240, 240, 240]);
  drawQuad(lShape, [
    { x: 0.15, y: 0.76 },
    { x: 0.85, y: 0.76 },
    { x: 0.85, y: 0.85 },
    { x: 0.15, y: 0.85 },
  ], [240, 240, 240]);
  const lRes = EdgeDetect.detectDocumentQuad(lShape);
  assert.equal(lRes.ok, false);
  assert.equal(lRes.reason, "low-rectangularity");

  // 4) Entradas inválidas y canvas roto
  assert.equal(EdgeDetect.detectDocumentQuad(null).reason, "invalid-input");
  assert.equal(EdgeDetect.detectDocumentQuad({ width: 8, height: 8, data: new Uint8ClampedArray(256) }).reason, "invalid-input");
  assert.equal(EdgeDetect.detectFromCanvas(null).reason, "invalid-canvas");
  assert.equal(EdgeDetect.detectFromCanvas({ width: 100, height: 100, getContext: () => null }).reason, "invalid-canvas");
  assert.equal(
    EdgeDetect.detectFromCanvas({
      width: 100,
      height: 100,
      getContext() {
        return { getImageData() { throw new Error("tainted"); } };
      },
    }).reason,
    "canvas-read-error",
  );
});

test("edge-detect.js: detectFromCanvas, isValidQuad, convexHull y orderQuadCorners", () => {
  const img = makeCanvasData(180, 140, [40, 35, 30]);
  const expected = [
    { x: 0.16, y: 0.14 },
    { x: 0.84, y: 0.14 },
    { x: 0.84, y: 0.86 },
    { x: 0.16, y: 0.86 },
  ];
  drawQuad(img, expected, [238, 228, 206]);

  const fakeCanvas = {
    width: img.width,
    height: img.height,
    getContext: () => ({ getImageData: () => img }),
  };
  const res = EdgeDetect.detectFromCanvas(fakeCanvas);
  assert.equal(res.ok, true);
  assertCornersClose(res.points, expected, 0.035);

  assert.equal(EdgeDetect.isValidQuad(expected), true);
  assert.equal(EdgeDetect.isValidQuad([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }]), false);
  assert.equal(EdgeDetect.isValidQuad([]), false);
  assert.equal(EdgeDetect.isValidQuad([{ x: -0.1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]), false);

  assert.deepEqual(EdgeDetect.convexHull([{ x: 0, y: 0 }]), []);
  assert.equal(EdgeDetect.orderQuadCorners(null), null);

  // Reordena puntos desordenados a [TL, TR, BR, BL]
  const shuffled = [expected[2], expected[0], expected[3], expected[1]];
  assert.deepEqual(EdgeDetect.orderQuadCorners(shuffled), expected);
});
