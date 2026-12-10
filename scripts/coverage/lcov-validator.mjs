import { readFile, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";

const FORBIDDEN_PREFIXES = ["tests/", "node_modules/", "dist/", "build/", "coverage/"];

function parseNonNegativeInt(rawValue, label) {
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Valor LCOV inválido para ${label}: ${rawValue}`);
  }
  return parsed;
}

function createEmptyRecord(filePath) {
  return {
    file: filePath.replaceAll("\\", "/"),
    linesFound: null,
    linesHit: null,
    daLinesFound: 0,
    daLinesHit: 0,
    branchesFound: 0,
    branchesHit: 0,
    functionsFound: 0,
    functionsHit: 0,
  };
}

function finalizeRecord(record) {
  const linesFound = record.linesFound ?? record.daLinesFound;
  const linesHit = record.linesHit ?? record.daLinesHit;
  if (linesHit > linesFound) {
    throw new Error(`Contadores LCOV inconsistentes (LH > LF) en ${record.file}: ${linesHit}/${linesFound}`);
  }
  if (record.branchesHit > record.branchesFound) {
    throw new Error(`Contadores LCOV inconsistentes (BRH > BRF) en ${record.file}: ${record.branchesHit}/${record.branchesFound}`);
  }
  if (record.functionsHit > record.functionsFound) {
    throw new Error(`Contadores LCOV inconsistentes (FNH > FNF) en ${record.file}: ${record.functionsHit}/${record.functionsFound}`);
  }
  return {
    file: record.file,
    linesFound,
    linesHit,
    branchesFound: record.branchesFound,
    branchesHit: record.branchesHit,
    functionsFound: record.functionsFound,
    functionsHit: record.functionsHit,
  };
}

function applyLcovDirective(record, line) {
  if (line.startsWith("DA:")) {
    const parts = line.slice(3).split(",");
    if (parts.length < 2) {
      throw new Error(`Directiva DA inválida en LCOV: ${line}`);
    }
    const hits = parseNonNegativeInt(parts[1], "DA");
    record.daLinesFound += 1;
    if (hits > 0) {
      record.daLinesHit += 1;
    }
    return;
  }
  if (line.startsWith("LF:")) {
    record.linesFound = parseNonNegativeInt(line.slice(3), "LF");
    return;
  }
  if (line.startsWith("LH:")) {
    record.linesHit = parseNonNegativeInt(line.slice(3), "LH");
    return;
  }
  if (line.startsWith("BRF:")) {
    record.branchesFound = parseNonNegativeInt(line.slice(4), "BRF");
    return;
  }
  if (line.startsWith("BRH:")) {
    record.branchesHit = parseNonNegativeInt(line.slice(4), "BRH");
    return;
  }
  if (line.startsWith("FNF:")) {
    record.functionsFound = parseNonNegativeInt(line.slice(4), "FNF");
    return;
  }
  if (line.startsWith("FNH:")) {
    record.functionsHit = parseNonNegativeInt(line.slice(4), "FNH");
  }
}

function processLcovLine(line, state) {
  if (line.startsWith("SF:")) {
    const sourcePath = line.slice(3).trim();
    if (sourcePath.length === 0) {
      throw new Error("Directiva SF sin ruta de archivo en LCOV.");
    }
    state.current = createEmptyRecord(sourcePath);
    return;
  }
  if (line === "end_of_record") {
    if (!state.current) {
      throw new Error("Se encontró end_of_record sin una directiva SF previa.");
    }
    state.records.push(finalizeRecord(state.current));
    state.current = null;
    return;
  }
  if (state.current) {
    applyLcovDirective(state.current, line);
  }
}

export function parseLcov(lcovText) {
  if (typeof lcovText !== "string" || lcovText.trim().length === 0) {
    throw new Error("El informe LCOV está vacío.");
  }

  const state = { records: [], current: null };
  for (const rawLine of lcovText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length > 0) {
      processLcovLine(line, state);
    }
  }

  if (state.current) {
    state.records.push(finalizeRecord(state.current));
  }
  if (state.records.length === 0) {
    throw new Error("El informe LCOV no contiene registros SF.");
  }
  return state.records;
}

function toPercentage(hit, found) {
  if (found === 0) {
    return 100;
  }
  return Number(((hit / found) * 100).toFixed(2));
}

async function assertSourcePathAllowed(filePath, normalizedRoot) {
  if (isAbsolute(filePath) || filePath.startsWith("/")) {
    throw new Error(`Ruta SF absoluta no permitida en LCOV: ${filePath}`);
  }
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (filePath.startsWith(prefix)) {
      throw new Error(`Ruta SF fuera del alcance productivo en LCOV: ${filePath}`);
    }
  }

  const resolvedFile = resolve(normalizedRoot, filePath);
  const rel = relative(normalizedRoot, resolvedFile).replaceAll("\\", "/");
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Ruta SF escapa del repositorio: ${filePath}`);
  }

  let fileStat;
  try {
    fileStat = await stat(resolvedFile);
  } catch {
    throw new Error(`Archivo referenciado en LCOV no existe: ${filePath}`);
  }
  if (!fileStat.isFile()) {
    throw new Error(`Ruta referenciada en LCOV no es un archivo regular: ${filePath}`);
  }
}

export function summarizeRecords(records) {
  let linesFound = 0;
  let linesHit = 0;
  let branchesFound = 0;
  let branchesHit = 0;
  let functionsFound = 0;
  let functionsHit = 0;

  for (const rec of records) {
    linesFound += rec.linesFound;
    linesHit += rec.linesHit;
    branchesFound += rec.branchesFound;
    branchesHit += rec.branchesHit;
    functionsFound += rec.functionsFound;
    functionsHit += rec.functionsHit;
  }

  return {
    files: records.length,
    linesFound,
    linesHit,
    linePct: toPercentage(linesHit, linesFound),
    branchesFound,
    branchesHit,
    branchPct: toPercentage(branchesHit, branchesFound),
    functionsFound,
    functionsHit,
    functionPct: toPercentage(functionsHit, functionsFound),
  };
}

export async function validateLcovFile(lcovPath, repoRoot) {
  let raw;
  try {
    raw = await readFile(lcovPath, "utf8");
  } catch {
    throw new Error(`No se pudo leer el informe LCOV esperado en: ${lcovPath}`);
  }

  const records = parseLcov(raw);
  const normalizedRoot = resolve(repoRoot);
  const seen = new Set();

  for (const record of records) {
    if (seen.has(record.file)) {
      throw new Error(`Ruta SF duplicada en LCOV: ${record.file}`);
    }
    seen.add(record.file);
  }
  await Promise.all(records.map((record) => assertSourcePathAllowed(record.file, normalizedRoot)));

  const totals = summarizeRecords(records);
  if (totals.linesFound === 0) {
    throw new Error("El informe LCOV tiene 0 líneas instrumentadas (LF=0).");
  }

  const sortedRecords = records.toSorted((a, b) => a.file.localeCompare(b.file));
  return { records: sortedRecords, totals };
}

export function formatCoverageSummary(summary) {
  const lines = [
    "Resumen de cobertura LCOV validada:",
    "| Archivo | Líneas | Ramas | Funciones |",
    "| --- | ---: | ---: | ---: |",
  ];

  for (const rec of summary.records) {
    const linePct = toPercentage(rec.linesHit, rec.linesFound).toFixed(2);
    const branchPct = toPercentage(rec.branchesHit, rec.branchesFound).toFixed(2);
    const funcPct = toPercentage(rec.functionsHit, rec.functionsFound).toFixed(2);
    lines.push(
      `| ${rec.file} | ${rec.linesHit}/${rec.linesFound} (${linePct}%) | ` +
        `${rec.branchesHit}/${rec.branchesFound} (${branchPct}%) | ` +
        `${rec.functionsHit}/${rec.functionsFound} (${funcPct}%) |`,
    );
  }

  const { totals } = summary;
  lines.push(
    `| **Total (${totals.files} archivos)** | ` +
      `**${totals.linesHit}/${totals.linesFound} (${totals.linePct.toFixed(2)}%)** | ` +
      `**${totals.branchesHit}/${totals.branchesFound} (${totals.branchPct.toFixed(2)}%)** | ` +
      `**${totals.functionsHit}/${totals.functionsFound} (${totals.functionPct.toFixed(2)}%)** |`,
  );
  return lines.join("\n");
}
