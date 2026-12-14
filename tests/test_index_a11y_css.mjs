import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const INDEX_PATH = resolve("app/index.html");
const GENERIC_FAMILIES = /\b(?:serif|sans-serif|monospace|cursive|fantasy|system-ui)\s*$/i;

test("QA-01.2C: todas las declaraciones font/font-family en app/index.html incluyen familia genérica (css:S4649)", async () => {
  const html = await readFile(INDEX_PATH, "utf8");
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
  assert.ok(styleMatch, "app/index.html debe contener un bloque <style>.");
  const css = styleMatch[1];

  const declarations = [...css.matchAll(/(?:^|[;{])\s*(font(?:-family)?)\s*:\s*([^;}]+)/gi)];
  assert.ok(declarations.length >= 10, "Se esperaban declaraciones font/font-family en app/index.html.");

  for (const [, prop, rawValue] of declarations) {
    const value = rawValue.trim();
    if (prop.toLowerCase() === "font" && value.toLowerCase() === "inherit") continue;
    assert.match(
      value,
      GENERIC_FAMILIES,
      `Declaración CSS sin familia genérica (${prop}: ${value})`
    );
  }
});

test("QA-01.2C: #backup-file posee <label for> y aria-label accesibles manteniendo selectores E2E (Web:InputWithoutLabelCheck)", async () => {
  const html = await readFile(INDEX_PATH, "utf8");
  assert.match(
    html,
    /<label\s+for="backup-file"\s+class="hidden">[^<]+<\/label>/,
    "Debe existir <label for=\"backup-file\" class=\"hidden\"> asociado al input."
  );
  const inputMatch = html.match(/<input\b[^>]*\bid="backup-file"[^>]*>/);
  assert.ok(inputMatch, "Debe existir el input #backup-file.");
  assert.match(inputMatch[0], /\btype="file"/);
  assert.match(inputMatch[0], /\bclass="hidden"/);
  assert.match(inputMatch[0], /\baccept="\.json,application\/json"/);
  assert.match(inputMatch[0], /\baria-label="[^"]+"/);
  assert.equal((html.match(/<script>/g) || []).length, 1, "app/index.html debe mantener exactamente un <script> inline.");
});

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
  const [r, g, b] = [0, 2, 4].map(i => {
    const c = Number.parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const [l1, l2] = [relativeLuminance(hexA), relativeLuminance(hexB)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

test("QA-01.4C: etiquetas semánticas <output>/<dialog>, contraste AA y transiciones explícitas", async () => {
  const indexHtml = await readFile(INDEX_PATH, "utf8");
  const accesoHtml = await readFile(resolve("app/acceso.html"), "utf8");
  const digitalizarHtml = await readFile(resolve("app/digitalizar.html"), "utf8");
  const visorHtml = await readFile(resolve("app/visor-3d.html"), "utf8");

  // Web:S6819 — cero role="status" o role="dialog" redundantes en las 4 vistas productivas.
  for (const [name, content] of [
    ["app/index.html", indexHtml],
    ["app/acceso.html", accesoHtml],
    ["app/digitalizar.html", digitalizarHtml],
    ["app/visor-3d.html", visorHtml]
  ]) {
    assert.doesNotMatch(content, /\brole="(?:status|dialog)"/, `${name} no debe usar role="status" ni role="dialog".`);
  }

  assert.match(indexHtml, /<output\b[^>]*\bid="message"[^>]*>/);
  assert.match(indexHtml, /<output\b[^>]*\bid="cloud-status"[^>]*>/);
  assert.match(indexHtml, /<output\b[^>]*\bid="cloud-key-status"[^>]*>/);
  assert.match(indexHtml, /<output\b[^>]*\bid="cloud-sync-status"[^>]*>/);
  assert.match(indexHtml, /<output\b[^>]*\bid="conflict-status"[^>]*>/);
  assert.match(indexHtml, /<output\b[^>]*\bid="profiles-status"[^>]*>/);
  assert.match(indexHtml, /<section\b[^>]*\bid="cloud-sync-panel"[^>]*>/);
  assert.match(indexHtml, /<button\b[^>]*\bid="cloud-sync-now"[^>]*>/);
  assert.match(indexHtml, /<button\b[^>]*\bid="cloud-review-conflicts"[^>]*>/);
  assert.match(indexHtml, /<button\b[^>]*\bid="profiles-trigger"[^>]*>/);
  assert.match(indexHtml, /<button\b[^>]*\bid="viewer-resolve-conflict"[^>]*>/);
  assert.match(indexHtml, /<dialog\b[^>]*\bid="conflict-wrap"[^>]*\bclass="dialogback hidden"[^>]*>|<dialog\b[^>]*\bclass="dialogback hidden"[^>]*\bid="conflict-wrap"[^>]*>/);
  assert.match(indexHtml, /<dialog\b[^>]*\bid="profiles-wrap"[^>]*\bclass="dialogback hidden"[^>]*>|<dialog\b[^>]*\bclass="dialogback hidden"[^>]*\bid="profiles-wrap"[^>]*>/);
  assert.match(indexHtml, /<label\s+for="profiles-partner-input">/);
  assert.match(indexHtml, /<select\b[^>]*\bid="author-filter"[^>]*\baria-label="[^"]+"/);
  assert.match(indexHtml, /<label\s+for="rec-author">/);
  assert.match(indexHtml, /<label\s+for="viewer-author-select"/);
  assert.match(indexHtml, /<section\b[^>]*\bid="viewer-comments-section"[^>]*>/);
  assert.match(indexHtml, /<label\s+for="comment-input"/);
  assert.match(indexHtml, /<textarea\b[^>]*\bid="comment-input"[^>]*>/);
  assert.match(indexHtml, /<dialog\b[^>]*\bid="editor-wrap"[^>]*\bclass="dialogback hidden"[^>]*>|<dialog\b[^>]*\bclass="dialogback hidden"[^>]*\bid="editor-wrap"[^>]*>/);
  assert.match(indexHtml, /<dialog\b[^>]*\bid="viewer-wrap"[^>]*\bclass="viewer-back hidden"[^>]*>|<dialog\b[^>]*\bclass="viewer-back hidden"[^>]*\bid="viewer-wrap"[^>]*>/);
  assert.match(indexHtml, /<dialog\b[^>]*\bid="cloud-wrap"[^>]*\bclass="dialogback hidden"[^>]*>|<dialog\b[^>]*\bclass="dialogback hidden"[^>]*\bid="cloud-wrap"[^>]*>/);
  assert.match(indexHtml, /<label\s+for="cloud-key-code">/);
  assert.match(accesoHtml, /<output\b[^>]*\bid="status"[^>]*>/);
  assert.match(accesoHtml, /<output\b[^>]*\bid="key-status"[^>]*>/);
  assert.match(digitalizarHtml, /<output\b[^>]*\bid="status"[^>]*>/);
  assert.match(visorHtml, /<output\b[^>]*\bid="status"[^>]*>/);

  // css:S9449 — transiciones explícitas en .btn y .tile sin wildcard implícito `all`.
  assert.doesNotMatch(indexHtml, /\.(?:btn|tile)\{[^}]*transition:\.18s/);
  assert.match(indexHtml, /\.btn\{[^}]*transition:background-color \.18s,border-color \.18s,color \.18s/);
  assert.match(indexHtml, /\.tile\{[^}]*transition:transform \.18s,border-color \.18s,box-shadow \.18s/);

  // css:S7924 — contraste >= 4.5:1 WCAG AA en .point (digitalizar.html) y .fauxpaper (index.html).
  const pointMatch = digitalizarHtml.match(/\.point\{[^}]*background:(#[0-9a-fA-F]{3,6});color:(#[0-9a-fA-F]{3,6})/);
  assert.ok(pointMatch, "Debe declararse background y color en .point de app/digitalizar.html.");
  assert.ok(contrastRatio(pointMatch[1], pointMatch[2]) >= 4.5, "Contraste de .point debe cumplir WCAG AA (>= 4.5:1).");

  const fauxMatch = indexHtml.match(/\.thumb \.fauxpaper\{[^}]*background-color:(#[0-9a-fA-F]{3,6});[^}]*color:(#[0-9a-fA-F]{3,6})/);
  assert.ok(fauxMatch, "Debe declararse background-color y color en .thumb .fauxpaper de app/index.html.");
  assert.ok(contrastRatio(fauxMatch[1], fauxMatch[2]) >= 4.5, "Contraste de .fauxpaper debe cumplir WCAG AA (>= 4.5:1).");
});
