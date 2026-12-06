import { describe, expect, test } from "vitest";
import {
  mkdtempSync,
  openSync,
  closeSync,
  writeSync,
  statSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { SupportedLanguage } from "../../../Components/types";
import { runPipeline } from "../runtime/pipeline";
import type {
  ByteSource,
  OutputSink,
  SinkCloseResult,
} from "../core/types";
import { CsvType } from "../../csv";
import { JsonType } from "../../json";

/**
 * Manual benchmark. It is skipped unless BENCH_LARGE is set:
 *
 *   BENCH_LARGE=1 npx vitest run src/Logic/streaming/benchmarks/streaming.bench.test.ts
 *
 * The default is 1 GB; set BENCH_SIZE_MB=100 for a quicker run. Generation and
 * conversion are done on disk so the benchmark measures the pipeline rather
 * than the test harness.
 */

const enabled = process.env.BENCH_LARGE === "1";
const sizeMb = Number(process.env.BENCH_SIZE_MB ?? "1024");
const format = (process.env.BENCH_FORMAT ?? "csv") as "csv" | "json";

class NullSink implements OutputSink {
  bytes = 0;
  write(chunk: string): void {
    this.bytes += chunk.length;
  }
  close(): SinkCloseResult {
    return { kind: "none", size: this.bytes, mime: "text/plain" };
  }
  abort(): void {
    this.bytes = 0;
  }
}

const makeSource = (path: string): ByteSource => ({
  size: statSync(path).size,
  stream: () =>
    Readable.toWeb(createReadStream(path)) as unknown as ReadableStream<Uint8Array>,
});

const generateCsv = (path: string, targetBytes: number): number => {
  const fd = openSync(path, "w");
  const header = "id,name,email,city,status,amount,note,created_at\r\n";
  writeSync(fd, header);

  let bytes = Buffer.byteLength(header);
  let rows = 0;
  const blockRows = 2000;
  const block: string[] = [];

  while (bytes < targetBytes) {
    block.length = 0;
    for (let index = 0; index < blockRows; index += 1) {
      const id = rows + index;
      block.push(
        `${id},Person ${id},person${id}@example.com,City ${id % 97},${id % 3 === 0 ? "active" : "pending"},${(id * 1.25).toFixed(2)},"note, with comma ${id}",2026-01-01T00:00:00Z\r\n`,
      );
    }
    const text = block.join("");
    writeSync(fd, text);
    bytes += Buffer.byteLength(text);
    rows += blockRows;
  }

  closeSync(fd);
  return rows;
};

const generateJson = (path: string, targetBytes: number): number => {
  const fd = openSync(path, "w");
  writeSync(fd, "[");
  let bytes = 1;
  let rows = 0;
  const blockRows = 2000;

  while (bytes < targetBytes) {
    const block: string[] = [];
    for (let index = 0; index < blockRows; index += 1) {
      const id = rows + index;
      block.push(
        `${rows + index === 0 ? "" : ","}{"id":${id},"name":"Person ${id}","email":"person${id}@example.com","city":"City ${id % 97}","status":"${id % 3 === 0 ? "active" : "pending"}","amount":${(id * 1.25).toFixed(2)},"note":"note, with comma ${id}","created_at":"2026-01-01T00:00:00Z"}`,
      );
    }
    const text = block.join("");
    writeSync(fd, text);
    bytes += Buffer.byteLength(text);
    rows += blockRows;
  }

  writeSync(fd, "]");
  closeSync(fd);
  return rows;
};

const formatMb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

describe.skipIf(!enabled)("large input benchmark", () => {
  test(
    "streams a large file with bounded memory",
    { timeout: 30 * 60 * 1000 },
    async () => {
      const workspace = mkdtempSync(join(tmpdir(), "data-tool-bench-"));
      const targetBytes = sizeMb * 1024 * 1024;
      const path = join(workspace, `input.${format}`);

      const generateStarted = performance.now();
      const generatedRows = format === "json"
        ? generateJson(path, targetBytes)
        : generateCsv(path, targetBytes);
      const generationMs = performance.now() - generateStarted;
      const fileBytes = statSync(path).size;

      let peakRss = process.memoryUsage().rss;
      const sampler = setInterval(() => {
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
      }, 20);

      const sink = new NullSink();
      const started = performance.now();
      const result = await runPipeline({
        source: makeSource(path),
        from: format === "json" ? SupportedLanguage.json : SupportedLanguage.csv,
        to: SupportedLanguage.csv,
        sink,
        simd: process.env.BENCH_SIMD !== "0",
      });
      const elapsedMs = performance.now() - started;

      clearInterval(sampler);
      peakRss = Math.max(peakRss, process.memoryUsage().rss);

      const inputMbPerSecond = fileBytes / 1024 / 1024 / (elapsedMs / 1000);
      const rowsPerSecond = result.rowCount / (elapsedMs / 1000);

      console.log(
        `[streaming ${format}->csv] file=${formatMb(fileBytes)} rows=${result.rowCount.toLocaleString()} ` +
          `generate=${(generationMs / 1000).toFixed(1)}s convert=${(elapsedMs / 1000).toFixed(2)}s ` +
          `speed=${inputMbPerSecond.toFixed(1)} MB/s rows/s=${Math.round(rowsPerSecond).toLocaleString()} ` +
          `peakRss=${formatMb(peakRss)} output=${formatMb(sink.bytes)} ` +
          `simd=${process.env.BENCH_SIMD === "0" ? "off" : "on"}`,
      );

      expect(result.rowCount).toBeGreaterThan(0);
      expect(result.rowCount).toBe(generatedRows);
      expect(sink.bytes).toBeGreaterThan(0);

      if (process.env.BENCH_BASELINE === "1" && fileBytes <= 256 * 1024 * 1024) {
        const text = readFileSync(path, "utf8");
        const baselineStarted = performance.now();
        if (format === "json") {
          const [data, error] = JsonType.fromType(text);
          expect(error).toBe("");
          CsvType.toType(data);
        } else {
          const [data, error] = CsvType.fromType(text);
          expect(error).toBe("");
          JsonType.toType(data);
        }
        const baselineMs = performance.now() - baselineStarted;
        console.log(
          `[old full-memory path] convert=${(baselineMs / 1000).toFixed(2)}s ` +
            `speed=${(fileBytes / 1024 / 1024 / (baselineMs / 1000)).toFixed(1)} MB/s ` +
            `rss=${formatMb(process.memoryUsage().rss)}`,
        );
      }

      rmSync(workspace, { recursive: true, force: true });
    },
  );
});
