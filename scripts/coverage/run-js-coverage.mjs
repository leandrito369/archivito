import { spawnSync } from "node:child_process";
import { mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatCoverageSummary, validateLcovFile } from "./lcov-validator.mjs";

const EXCLUDED_TEST_FILES = new Set(["test_pages_build.mjs"]);
const UNIT_TEST_PATTERN = /^test_.+\.(?:mjs|cjs)$/;

export async function discoverUnitTestFiles(testsDir) {
  const entries = await readdir(testsDir, { withFileTypes: true });
  const files = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        UNIT_TEST_PATTERN.test(entry.name) &&
        !EXCLUDED_TEST_FILES.has(entry.name),
    )
    .map((entry) => join("tests", entry.name).replaceAll("\\", "/"))
    .toSorted((a, b) => a.localeCompare(b));

  if (files.length === 0) {
    throw new Error(`No se encontraron pruebas unitarias JS en ${testsDir}.`);
  }
  return files;
}

export function buildCoverageArgs(testFiles, lcovPath) {
  return [
    "--test",
    "--experimental-test-coverage",
    "--test-coverage-exclude=tests/**",
    "--test-coverage-exclude=node_modules/**",
    "--test-coverage-exclude=dist/**",
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=lcov",
    `--test-reporter-destination=${lcovPath}`,
    ...testFiles,
  ];
}

export function buildCleanChildEnv(baseEnv = process.env) {
  const childEnv = { ...baseEnv };
  delete childEnv.NODE_V8_COVERAGE;
  delete childEnv.NODE_TEST_CONTEXT;
  return childEnv;
}

export async function runCoverage(options = {}) {
  const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const repoRoot = resolve(options.repoRoot ?? defaultRoot);
  const testsDir = resolve(repoRoot, options.testsRelativeDir ?? "tests");
  const lcovPath = resolve(repoRoot, options.lcovRelativePath ?? "coverage/lcov.info");
  const quiet = options.quiet === true;

  const testFiles = await discoverUnitTestFiles(testsDir);
  await mkdir(dirname(lcovPath), { recursive: true });
  await rm(lcovPath, { force: true });

  const args = buildCoverageArgs(testFiles, lcovPath);
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    env: buildCleanChildEnv(),
    stdio: quiet ? "pipe" : "inherit",
    encoding: "utf8",
  });

  if (result.error) {
    await rm(lcovPath, { force: true });
    throw new Error(`Error al ejecutar Node con cobertura: ${result.error.message}`);
  }
  if (result.status !== 0) {
    await rm(lcovPath, { force: true });
    throw new Error(
      `La suite de pruebas con cobertura finalizó con código ${result.status ?? "desconocido"}.`,
    );
  }

  const summary = await validateLcovFile(lcovPath, repoRoot);
  if (!quiet) {
    console.log("");
    console.log(formatCoverageSummary(summary));
  }
  return { lcovPath, testFiles, summary };
}

function isExecutedDirectly() {
  if (!process.argv[1]) {
    return false;
  }
  return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isExecutedDirectly()) {
  await runCoverage();
}
