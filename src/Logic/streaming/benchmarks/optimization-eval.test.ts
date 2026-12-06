import { describe, test } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { SupportedLanguage } from "../../../Components/types";
import { decodeUtf8WithSize, iterateBytes } from "../core/bytes";
import { runPipeline } from "../runtime/pipeline";
import { FindMode, ScanMode, loadSimdScanner } from "../simd/simd-scan";
import {
  NullSink,
  formatMb,
  generateCsv,
  generateJson,
  makeSource,
} from "./fixtures";

/**
 * Gated evaluation harness for the four proposed optimizations.
 *
 *   EVAL_OPTIMIZATIONS=1 npx vitest run \
 *     src/Logic/streaming/benchmarks/optimization-eval.test.ts
 *
 * Defaults to 200 MB fixtures. This is deliberately separate from the regular
 * benchmark so normal CI never pays for it.
 */

const enabled = process.env.EVAL_OPTIMIZATIONS === "1";
const sizeMb = Number(process.env.EVAL_SIZE_MB ?? "200");
const timeout = 20 * 60 * 1000;

const time = async <T>(fn: () => Promise<T>): Promise<[T, number]> => {
  const started = performance.now();
  const value = await fn();
  return [value, performance.now() - started];
};

interface StageTotals {
  [stage: string]: number;
}

const profilePipeline = async (
  path: string,
  from: SupportedLanguage,
  to: SupportedLanguage,
  label: string,
): Promise<void> => {
  const stages: StageTotals = {};
  const sink = new NullSink();
  const [result, totalMs] = await time(() =>
    runPipeline({
      source: makeSource(path),
      from,
      to,
      sink,
      simd: true,
      now: () => performance.now(),
      onStage: (stage, durationMs, pass) => {
        const key = `${stage}:${pass}`;
        stages[key] = (stages[key] ?? 0) + durationMs;
      },
    }),
  );

  const parts = Object.entries(stages)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, ms]) => `${key}=${ms.toFixed(0)}ms (${((ms / totalMs) * 100).toFixed(1)}%)`);

  console.log(
    `[profile ${label}] total=${(totalMs / 1000).toFixed(2)}s ` +
      `rows=${result.rowCount.toLocaleString()} output=${formatMb(sink.bytes)} | ${parts.join(" ")}`,
  );
};

const readAndDecode = async (path: string, label: string): Promise<void> => {
  const source = makeSource(path);

  const [, readMs] = await time(async () => {
    let bytes = 0;
    for await (const chunk of iterateBytes(source.stream!())) {
      bytes += chunk.byteLength;
    }
    return bytes;
  });

  const [, decodeMs] = await time(async () => {
    let characters = 0;
    for await (const chunk of decodeUtf8WithSize(source)) {
      characters += chunk.text.length;
    }
    return characters;
  });

  const mb = statSync(path).size / 1024 / 1024;
  console.log(
    `[io ${label}] read=${(readMs / 1000).toFixed(2)}s (${(mb / (readMs / 1000)).toFixed(0)} MB/s) ` +
      `read+decode=${(decodeMs / 1000).toFixed(2)}s (${(mb / (decodeMs / 1000)).toFixed(0)} MB/s) ` +
      `decode-overhead=${((decodeMs - readMs) / 1000).toFixed(2)}s`,
  );
};

const byteLevelCsvScan = async (path: string): Promise<void> => {
  const scanner = await loadSimdScanner();
  if (!scanner) throw new Error("SIMD scanner unavailable");

  const source = makeSource(path);
  let specials = 0;
  let bytes = 0;

  const [, elapsedMs] = await time(async () => {
    for await (const chunk of iterateBytes(source.stream!())) {
      bytes += chunk.byteLength;
      const prepared = scanner.prepare(chunk, 44, ScanMode.Delimited);
      if (!prepared) continue;

      let inQuotes = false;
      let position = prepared.find(0, FindMode.Delimited);
      while (position >= 0) {
        specials += 1;
        const byte = chunk[position];
        if (byte === 34) {
          if (inQuotes && chunk[position + 1] === 34) {
            position = prepared.find(position + 2, FindMode.Delimited);
            continue;
          }
          inQuotes = !inQuotes;
        }
        position = prepared.find(position + 1, FindMode.Delimited);
      }
    }
  });

  const mb = bytes / 1024 / 1024;
  console.log(
    `[byte-csv upper bound] scan+copy=${(elapsedMs / 1000).toFixed(2)}s ` +
      `speed=${(mb / (elapsedMs / 1000)).toFixed(0)} MB/s specials=${specials.toLocaleString()} ` +
      `(SIMD scan + raw copy; no UTF-8 decode or field serialization)`,
  );
};

const findTopLevelCommas = (buffer: Buffer): number[] => {
  const commas: number[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < buffer.length; index += 1) {
    const byte = buffer[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (byte === 92) escaped = true;
      else if (byte === 34) inString = false;
      continue;
    }

    if (byte === 34) inString = true;
    else if (byte === 123 || byte === 91) depth += 1;
    else if (byte === 125 || byte === 93) depth -= 1;
    else if (byte === 44 && depth === 1) commas.push(index);
  }

  return commas;
};

const runJsonWorker = (file: string): Promise<{ rows: number; bytes: number }> =>
  new Promise((resolve, reject) => {
    const code = `
      const { parentPort, workerData } = require("node:worker_threads");
      const { readFileSync } = require("node:fs");
      const text = readFileSync(workerData.file, "utf8");
      const rows = JSON.parse(text);
      let bytes = 0;
      for (let index = 0; index < rows.length; index += 1) {
        bytes += JSON.stringify(rows[index]).length;
      }
      parentPort.postMessage({ rows: rows.length, bytes });
    `;
    const worker = new Worker(code, {
      eval: true,
      workerData: { file },
    });
    worker.once("message", (message) => {
      worker.terminate();
      resolve(message as { rows: number; bytes: number });
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(`JSON worker exited with code ${code}`));
    });
  });

const parallelJsonPrototype = async (
  path: string,
  workspace: string,
  workers: number,
): Promise<void> => {
  const buffer = readFileSync(path);
  const [commas, scanMs] = await time(async () => findTopLevelCommas(buffer));

  const splitPoints: number[] = [];
  for (let index = 1; index < workers; index += 1) {
    const commaIndex = Math.floor((commas.length * index) / workers);
    splitPoints.push(commas[commaIndex]);
  }

  const fragments: string[] = [];
  const ranges: Array<[number, number]> = [];
  let start = 1;
  for (const split of splitPoints) {
    ranges.push([start, split]);
    start = split + 1;
  }
  ranges.push([start, buffer.length - 1]);

  for (let index = 0; index < ranges.length; index += 1) {
    const [from, to] = ranges[index];
    const fragment = Buffer.concat([
      Buffer.from("["),
      buffer.subarray(from, to),
      Buffer.from("]"),
    ]);
    const file = join(workspace, `fragment-${index}.json`);
    writeFileSync(file, fragment);
    fragments.push(file);
  }

  const baselineStarted = performance.now();
  const text = readFileSync(path, "utf8");
  const rows = JSON.parse(text) as Array<Record<string, unknown>>;
  let baselineBytes = 0;
  for (const row of rows) baselineBytes += JSON.stringify(row).length;
  const baselineMs = performance.now() - baselineStarted;

  const parallelStarted = performance.now();
  const results = await Promise.all(fragments.map((file) => runJsonWorker(file)));
  const parallelMs = performance.now() - parallelStarted;
  const parallelRows = results.reduce((sum, item) => sum + item.rows, 0);
  const parallelBytes = results.reduce((sum, item) => sum + item.bytes, 0);

  console.log(
    `[parallel-json ${workers} workers] split-scan=${(scanMs / 1000).toFixed(2)}s ` +
      `single=${(baselineMs / 1000).toFixed(2)}s parallel=${(parallelMs / 1000).toFixed(2)}s ` +
      `speedup=${(baselineMs / parallelMs).toFixed(2)}x rows=${parallelRows.toLocaleString()} ` +
      `output=${formatMb(parallelBytes)} (same=${parallelRows === rows.length && parallelBytes === baselineBytes})`,
  );
};

describe.skipIf(!enabled)("optimization evaluation", () => {
  test(
    "profiles stages and prototypes byte-level CSV and parallel JSON",
    { timeout },
    async () => {
      const workspace = mkdtempSync(join(tmpdir(), "data-tool-eval-"));
      const targetBytes = sizeMb * 1024 * 1024;
      const csvPath = join(workspace, "input.csv");
      const jsonPath = join(workspace, "input.json");
      generateCsv(csvPath, targetBytes);
      generateJson(jsonPath, targetBytes);

      console.log(
        `[environment] cpus=${cpus().length} size=${sizeMb} MB ` +
          `csv=${formatMb(statSync(csvPath).size)} json=${formatMb(statSync(jsonPath).size)}`,
      );

      await readAndDecode(csvPath, "csv");
      await readAndDecode(jsonPath, "json");

      await profilePipeline(
        csvPath,
        SupportedLanguage.csv,
        SupportedLanguage.csv,
        "csv->csv",
      );
      await profilePipeline(
        jsonPath,
        SupportedLanguage.json,
        SupportedLanguage.csv,
        "json->csv",
      );

      await byteLevelCsvScan(csvPath);

      await parallelJsonPrototype(jsonPath, workspace, 4);
      await parallelJsonPrototype(jsonPath, workspace, 8);

      rmSync(workspace, { recursive: true, force: true });
    },
  );
});
