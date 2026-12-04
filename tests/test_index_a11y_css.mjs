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
