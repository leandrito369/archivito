import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  formatCoverageSummary,
  parseLcov,
  validateLcovFile,
} from "../scripts/coverage/lcov-validator.mjs";
import {
  buildCoverageArgs,
  discoverUnitTestFiles,
  runCoverage,
} from "../scripts/coverage/run-js-coverage.mjs";

const REPO_ROOT = resolve(".");

test("parseLcov interpreta registros con contadores explícitos y respaldo DA", () => {
  const sample = [
    "TN:",
    "SF:app/paper-math.js",
    "FNF:2",
    "FNH:2",
    "BRF:4",
    "BRH:3",
    "DA:1,1",
    "DA:2,0",
    "LF:2",
    "LH:1",
    "end_of_record",
    "SF:app/perspective.js",
    "DA:10,5",
    "DA:11,0",
    "end_of_record",
  ].join("\n");

  const records = parseLcov(sample);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    file: "app/paper-math.js",
    linesFound: 2,
    linesHit: 1,
    branchesFound: 4,
    branchesHit: 3,
    functionsFound: 2,
    functionsHit: 2,
  });
  assert.deepEqual(records[1], {
    file: "app/perspective.js",
    linesFound: 2,
    linesHit: 1,
    branchesFound: 0,
    branchesHit: 0,
    functionsFound: 0,
    functionsHit: 0,
  });
});

test("parseLcov rechaza entradas vacías o malformadas", () => {
  assert.throws(() => parseLcov(""), /vacío/i);
  assert.throws(() => parseLcov("   \n\t "), /vacío/i);
  assert.throws(() => parseLcov("TN:\n"), /no contiene registros SF/i);
  assert.throws(() => parseLcov("SF:\nend_of_record"), /SF sin ruta/i);
  assert.throws(() => parseLcov("end_of_record"), /sin una directiva SF/i);
  assert.throws(() => parseLcov("SF:app/paper-math.js\nDA:1\nend_of_record"), /DA inválida/i);
  assert.throws(() => parseLcov("SF:app/paper-math.js\nLF:-1\nend_of_record"), /inválido/i);
  assert.throws(() => parseLcov("SF:app/paper-math.js\nLF:2\nLH:3\nend_of_record"), /LH > LF/i);
  assert.throws(() => parseLcov("SF:app/paper-math.js\nBRF:1\nBRH:2\nLF:1\nLH:1\nend_of_record"), /BRH > BRF/i);
  assert.throws(() => parseLcov("SF:app/paper-math.js\nFNF:1\nFNH:2\nLF:1\nLH:1\nend_of_record"), /FNH > FNF/i);
});

test("validateLcovFile rechaza archivos ausentes, rutas inválidas y LF=0", async () => {
  const workDir = await mkdtemp(join(tmpdir(), "archivito-lcov-val-"));
  try {
    await assert.rejects(
      () => validateLcovFile(join(workDir, "missing.info"), REPO_ROOT),
      /No se pudo leer/,
    );

    const badCases = [
      ["abs.info", "SF:/etc/passwd\nLF:1\nLH:1\nend_of_record\n", /absoluta/i],
      ["tests.info", "SF:tests/test_paper_math.cjs\nLF:1\nLH:1\nend_of_record\n", /fuera del alcance/i],
      ["escape.info", "SF:../package.json\nLF:1\nLH:1\nend_of_record\n", /escapa/i],
      ["ghost.info", "SF:app/no-existe-jamás.js\nLF:1\nLH:1\nend_of_record\n", /no existe/i],
      ["dir.info", "SF:app\nLF:1\nLH:1\nend_of_record\n", /archivo regular/i],
      ["dup.info", "SF:app/paper-math.js\nLF:1\nLH:1\nend_of_record\nSF:app/paper-math.js\nLF:1\nLH:1\nend_of_record\n", /duplicada/i],
      ["zero.info", "SF:app/paper-math.js\nLF:0\nLH:0\nend_of_record\n", /0 líneas/i],
    ];

    await Promise.all(
      badCases.map(async ([fileName, content, pattern]) => {
        const target = join(workDir, fileName);
        await writeFile(target, content, "utf8");
        await assert.rejects(() => validateLcovFile(target, REPO_ROOT), pattern);
      }),
    );

    const validPath = join(workDir, "valid.info");
    await writeFile(
      validPath,
      [
        "SF:app/paper-math.js",
        "FNF:10",
        "FNH:10",
        "BRF:20",
        "BRH:15",
        "LF:50",
        "LH:45",
        "end_of_record",
      ].join("\n"),
      "utf8",
    );
    const summary = await validateLcovFile(validPath, REPO_ROOT);
    assert.equal(summary.totals.files, 1);
    assert.equal(summary.totals.linesFound, 50);
    assert.equal(summary.totals.linesHit, 45);
    assert.equal(summary.totals.linePct, 90);
    assert.equal(summary.totals.branchPct, 75);
    assert.equal(summary.totals.functionPct, 100);

    const rendered = formatCoverageSummary(summary);
    assert.match(rendered, /app\/paper-math\.js/);
    assert.match(rendered, /90\.00%/);
    assert.match(rendered, /Total \(1 archivos\)/);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
});

test("discoverUnitTestFiles y buildCoverageArgs excluyen test_pages_build y fijan exclusiones", async () => {
  const discovered = await discoverUnitTestFiles(resolve("tests"));
  assert.ok(discovered.includes("tests/test_paper_math.cjs"));
  assert.ok(discovered.includes("tests/test_backup_plan.mjs"));
  assert.ok(discovered.includes("tests/test_coverage_lcov.mjs"));
  assert.ok(!discovered.includes("tests/test_pages_build.mjs"));

  const args = buildCoverageArgs(discovered, "coverage/lcov.info");
  assert.ok(args.includes("--experimental-test-coverage"));
  assert.ok(args.includes("--test-coverage-exclude=tests/**"));
  assert.ok(args.includes("--test-reporter=lcov"));
  assert.ok(args.includes("--test-reporter-destination=coverage/lcov.info"));

  const emptyDir = await mkdtemp(join(tmpdir(), "archivito-empty-tests-"));
  try {
    await assert.rejects(() => discoverUnitTestFiles(emptyDir), /No se encontraron pruebas/);
  } finally {
    await rm(emptyDir, { recursive: true, force: true });
  }
});

test("runCoverage genera y valida LCOV real en un proyecto aislado y falla si una prueba falla", async () => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), "archivito-cov-run-"));
  try {
    await mkdir(join(fixtureRoot, "app"), { recursive: true });
    await mkdir(join(fixtureRoot, "tests"), { recursive: true });
    await writeFile(
      join(fixtureRoot, "app", "sample.mjs"),
      "export function add(a, b) {\n  return a + b;\n}\n",
      "utf8",
    );
    await writeFile(
      join(fixtureRoot, "tests", "test_sample.mjs"),
      [
        'import { test } from "node:test";',
        'import assert from "node:assert/strict";',
        'import { add } from "../app/sample.mjs";',
        'test("suma básica", () => { assert.equal(add(2, 3), 5); });',
      ].join("\n"),
      "utf8",
    );

    const result = await runCoverage({ repoRoot: fixtureRoot, quiet: true });
    assert.deepEqual(result.testFiles, ["tests/test_sample.mjs"]);
    assert.equal(result.summary.totals.files, 1);
    assert.equal(result.summary.records[0].file, "app/sample.mjs");
    assert.equal(result.summary.totals.linePct, 100);

    await writeFile(
      join(fixtureRoot, "tests", "test_sample.mjs"),
      [
        'import { test } from "node:test";',
        'import assert from "node:assert/strict";',
        'test("fallo esperado", () => { assert.equal(1, 2); });',
      ].join("\n"),
      "utf8",
    );
    await assert.rejects(
      () => runCoverage({ repoRoot: fixtureRoot, quiet: true }),
      /finalizó con código/,
    );
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});
