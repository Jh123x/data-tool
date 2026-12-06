import type { Data, SupportedLanguage } from "../../../Components/types";
import { SupportedLanguage as Lang } from "../../../Components/types";
import { decodeUtf8WithSize } from "../core/bytes";
import { createDelimitedParser } from "../parsers/delimited";
import { createRow, normalizeHeaders } from "../core/headers";
import { createJsonArrayParser } from "../parsers/json-array";
import { loadSimdScanner } from "../simd/simd-scan";
import {
  ROW_BREAK,
  serializeDelimitedRow,
  serializeHeaders,
  serializeObjectRow,
} from "../core/serialize";
import type {
  JobPhase,
  JobProgress,
  OutputDescriptor,
  OutputSink,
  PipelineOptions,
  PipelineResult,
  PipelineStage,
  PreviewSnapshot,
} from "../core/types";

const FLUSH_CHARS = 4 * 1024 * 1024;
const PROGRESS_INTERVAL_MS = 100;
const MAX_COLUMNS = 100_000;
const DEFAULT_PREVIEW_ROWS = 200;
const DEFAULT_PREVIEW_BYTES = 8 * 1024 * 1024;
const DEFAULT_EARLY_PREVIEW_ROWS = 12;

const MIME: Record<SupportedLanguage, string> = {
  [Lang.json]: "application/json",
  [Lang.csv]: "text/csv",
  [Lang.tsv]: "text/tab-separated-values",
};

const delimiterFor = (language: SupportedLanguage): string =>
  language === Lang.csv ? "," : "\t";

class StreamWriter {
  private parts: string[] = [];
  private chars = 0;
  private encodedBytes = 0;
  private readonly encoder = new TextEncoder();

  constructor(private readonly sink: OutputSink) {}

  write(text: string): void {
    if (text.length === 0) return;
    this.parts.push(text);
    this.chars += text.length;
  }

  needsFlush(): boolean {
    return this.chars >= FLUSH_CHARS;
  }

  async flush(): Promise<void> {
    if (this.parts.length === 0) return;
    const text = this.parts.join("");
    this.parts = [];
    this.chars = 0;
    this.encodedBytes += this.encoder.encode(text).byteLength;
    await this.sink.write(text);
  }

  get byteLength(): number {
    return this.encodedBytes;
  }
}

const abortError = (): Error => {
  const error = new Error("Processing cancelled");
  error.name = "AbortError";
  return error;
};

const rowFromRecord = (
  record: readonly string[],
  headers: readonly string[],
): Record<string, unknown> => {
  const row = createRow();
  for (let index = 0; index < headers.length; index += 1) {
    row[headers[index]] = record[index];
  }
  return row;
};

const parseJsonRecord = (raw: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(raw);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Only JSON arrays of objects are supported");
  }
  return value as Record<string, unknown>;
};

interface RunResult {
  headers: string[];
  rowCount: number;
  preview: Data;
  rows: Data;
}

async function* timedChunks(
  source: PipelineOptions["source"],
  onStage: PipelineOptions["onStage"],
  pass: number,
  now: () => number,
): AsyncGenerator<{ text: string; bytes: number; hint?: Uint8Array }> {
  const iterator = decodeUtf8WithSize(source)[Symbol.asyncIterator]();
  while (true) {
    const startedAt = onStage ? now() : 0;
    const next = await iterator.next();
    if (onStage) onStage("read", now() - startedAt, pass);
    if (next.done) return;
    yield next.value;
  }
}

export interface RowsPipelineOptions {
  rows: Data;
  headers: string[];
  to: SupportedLanguage;
  sink: OutputSink;
}

export interface RowsPipelineResult {
  output: OutputDescriptor;
}

/**
 * Serialises already-parsed rows. Used when the output format changes without
 * re-reading or re-parsing the input (small sources retain every row).
 */
export const runRowsPipeline = async (
  options: RowsPipelineOptions,
): Promise<RowsPipelineResult> => {
  const { rows, headers, to, sink } = options;
  const writer = new StreamWriter(sink);
  const outputJson = to === Lang.json;
  const delimiterOut = delimiterFor(to);

  try {
    if (outputJson) writer.write("[");
    let wroteRow = false;

    for (const row of rows) {
      if (outputJson) {
        const outputRow: Record<string, unknown> = { ...row };
        for (const key of headers) {
          if (!(key in outputRow)) outputRow[key] = "";
        }
        writer.write((wroteRow ? "," : "") + JSON.stringify(outputRow));
      } else {
        const line = serializeObjectRow(row, headers, delimiterOut);
        writer.write(
          wroteRow
            ? ROW_BREAK + line
            : serializeHeaders(headers, delimiterOut) + ROW_BREAK + line,
        );
      }
      wroteRow = true;
    }

    if (outputJson) writer.write("]");
    await writer.flush();
    const closed = await sink.close();

    if (rows.length > 0 && closed.size === 0) {
      throw new Error(
        "Output validation failed: the converted output is empty",
      );
    }

    return {
      output: {
        kind: closed.kind,
        name: closed.name,
        blob: closed.blob,
        text: closed.text,
        mime: closed.mime || MIME[to],
        extension: to,
        size: closed.size,
      },
    };
  } catch (error) {
    try {
      await sink.abort();
    } catch {
      // Preserve the original error.
    }
    throw error;
  }
};

export const runPipeline = async (
  options: PipelineOptions,
): Promise<PipelineResult> => {
  const {
    source,
    from,
    to,
    sink,
    signal,
    onPreview,
    onProgress,
    onStage,
    now = () => Date.now(),
  } = options;

  const markStage = (stage: PipelineStage, startedAt: number, stagePass: number): void => {
    if (onStage) onStage(stage, now() - startedAt, stagePass);
  };

  const scanner = options.simd === false ? null : await loadSimdScanner();

  const previewLimit = options.previewRows ?? DEFAULT_PREVIEW_ROWS;
  const previewByteLimit = options.previewBytes ?? DEFAULT_PREVIEW_BYTES;
  const retainRows = options.retainRows === true;
  const earlyPreviewLimit = Math.min(
    options.earlyPreviewRows ?? DEFAULT_EARLY_PREVIEW_ROWS,
    previewLimit,
  );

  const totalBytes = Math.max(0, source.size);
  const writer = new StreamWriter(sink);
  const startedAt = now();

  let pass = 1;
  let passes = 1;
  let bytesProcessed = 0;
  let rowsProcessed = 0;
  let lastReportAt = Number.NEGATIVE_INFINITY;
  let finished = false;

  const report = (force = false, phase: JobPhase = "reading"): void => {
    if (!onProgress) return;

    const time = now();
    if (!force && time - lastReportAt < PROGRESS_INTERVAL_MS) return;
    lastReportAt = time;

    const workBytesProcessed = (pass - 1) * totalBytes + bytesProcessed;
    const totalWork = passes * totalBytes || 1;
    const fraction = finished ? 1 : Math.min(1, workBytesProcessed / totalWork);
    const elapsedMs = Math.max(0, time - startedAt);
    const bytesPerSecond =
      elapsedMs > 0 ? (workBytesProcessed / elapsedMs) * 1000 : 0;
    const etaMs =
      finished || bytesPerSecond <= 0
        ? null
        : ((totalWork - workBytesProcessed) / bytesPerSecond) * 1000;

    const progress: JobProgress = {
      phase,
      pass,
      passes,
      bytesProcessed,
      totalBytes,
      workBytesProcessed,
      fraction,
      rowsProcessed,
      outputBytes: writer.byteLength,
      elapsedMs,
      bytesPerSecond,
      etaMs,
    };
    onProgress(progress);
  };

  const ensureNotAborted = (): void => {
    if (signal?.aborted) throw abortError();
  };

  const emitPreview = (
    headers: string[],
    rows: Data,
    rowCount: number,
    partial: boolean,
  ): void => {
    if (!onPreview) return;
    const snapshot: PreviewSnapshot = {
      headers: [...headers],
      rows: [...rows],
      rowCount,
      partial,
    };
    onPreview(snapshot);
  };

  const runDelimited = async (): Promise<RunResult> => {
    const delimiterIn = delimiterFor(from);
    const delimiterOut = delimiterFor(to);
    const outputJson = to === Lang.json;

    let headers: string[] | null = null;
    let rowCount = 0;
    const preview: Data = [];
    const rows: Data | null = retainRows ? [] : null;
    let previewBytes = 0;
    let wroteRow = false;
    let rowsWritten = 0;
    let sentEarlyPreview = false;

    if (outputJson) writer.write("[");

    const parser = createDelimitedParser({
      delimiter: delimiterIn,
      skipEmptyLines: true,
      scanner: scanner ?? undefined,
      onRecord: (record) => {
        if (headers === null) {
          headers = normalizeHeaders(record);
          if (headers.length > MAX_COLUMNS) {
            throw new Error(
              `Too many columns: ${headers.length.toLocaleString()} exceeds the ${MAX_COLUMNS.toLocaleString()} column limit`,
            );
          }
          return;
        }

        const currentHeaders = headers;

        if (record.length !== currentHeaders.length) {
          throw new Error(
            record.length > currentHeaders.length
              ? `Too many fields: expected ${currentHeaders.length} fields but parsed ${record.length}`
              : `Too few fields: expected ${currentHeaders.length} fields but parsed ${record.length}`,
          );
        }

        rowCount += 1;

        const needsRow =
          outputJson || rows !== null || preview.length < previewLimit;
        const row = needsRow
          ? rowFromRecord(record, currentHeaders)
          : null;

        let serializedLength: number;
        if (outputJson) {
          const serialized = JSON.stringify(row);
          serializedLength = serialized.length;
          writer.write((wroteRow ? "," : "") + serialized);
        } else {
          const line = serializeDelimitedRow(record, delimiterOut);
          serializedLength = line.length;
          writer.write(
            wroteRow
              ? ROW_BREAK + line
              : serializeHeaders(currentHeaders, delimiterOut) +
                  ROW_BREAK +
                  line,
          );
        }

        if (row) {
          rows?.push(row);
          if (
            preview.length < previewLimit &&
            (preview.length === 0 ||
              previewBytes + serializedLength <= previewByteLimit)
          ) {
            preview.push(row);
            previewBytes += serializedLength;
          }
        }
        wroteRow = true;
        rowsWritten += 1;

        if (!sentEarlyPreview && rowCount >= earlyPreviewLimit) {
          sentEarlyPreview = true;
          emitPreview(currentHeaders, preview, rowCount, true);
        }
      },
    });

    for await (const { text, bytes, hint } of timedChunks(
      source,
      onStage,
      1,
      now,
    )) {
      ensureNotAborted();
      bytesProcessed += bytes;
      if (text.length > 0) {
        const parseStarted = onStage ? now() : 0;
        parser.push(text, hint);
        markStage("parse", parseStarted, 1);
      }
      rowsProcessed = rowCount;
      if (writer.needsFlush()) {
        const writeStarted = onStage ? now() : 0;
        await writer.flush();
        markStage("write", writeStarted, 1);
      }
      report(false, "writing");
    }

    parser.end();

    if (outputJson) writer.write("]");
    {
      const writeStarted = onStage ? now() : 0;
      await writer.flush();
      markStage("write", writeStarted, 1);
    }

    if (rowsWritten !== rowCount) {
      throw new Error(
        `Output validation failed: wrote ${rowsWritten} of ${rowCount} rows`,
      );
    }

    const finalHeaders = headers ?? [];
    emitPreview(finalHeaders, preview, rowCount, false);

    return {
      headers: finalHeaders,
      rowCount,
      preview,
      rows: rows ?? preview,
    };
  };

  const runJson = async (): Promise<RunResult> => {
    const providedHeaders = options.knownHeaders;
    const headersSet = new Set<string>();
    const preview: Data = [];
    const rows: Data | null = retainRows ? [] : null;
    let previewBytes = 0;
    let rowCount = 0;

    let headers: string[];
    let conversionPassNumber = 1;

    if (providedHeaders) {
      headers = providedHeaders;
      passes = 1;
      rowCount = options.expectedRowCount ?? 0;
      if (headers.length > MAX_COLUMNS) {
        throw new Error(
          `Too many columns: ${headers.length.toLocaleString()} exceeds the ${MAX_COLUMNS.toLocaleString()} column limit`,
        );
      }
    } else {
      passes = 2;
      let sentEarlyPreview = false;

      const firstPass = createJsonArrayParser((raw) => {
        const row = parseJsonRecord(raw);
        for (const key of Object.keys(row)) headersSet.add(key);
        if (headersSet.size > MAX_COLUMNS) {
          throw new Error(
            `Too many columns: ${headersSet.size.toLocaleString()} exceeds the ${MAX_COLUMNS.toLocaleString()} column limit`,
          );
        }
        rowCount += 1;
        rows?.push(row);
        if (
          preview.length < previewLimit &&
          (preview.length === 0 ||
            previewBytes + raw.length <= previewByteLimit)
        ) {
          preview.push(row);
          previewBytes += raw.length;
        }

        if (!sentEarlyPreview && rowCount >= earlyPreviewLimit) {
          sentEarlyPreview = true;
          emitPreview(Array.from(headersSet), preview, rowCount, true);
        }
      }, { scanner: scanner ?? undefined });

      for await (const { text, bytes, hint } of timedChunks(
        source,
        onStage,
        1,
        now,
      )) {
        ensureNotAborted();
        bytesProcessed += bytes;
        if (text.length > 0) {
          const parseStarted = onStage ? now() : 0;
          firstPass.push(text, hint);
          markStage("parse", parseStarted, 1);
        }
        rowsProcessed = rowCount;
        if (writer.needsFlush()) {
          const writeStarted = onStage ? now() : 0;
          await writer.flush();
          markStage("write", writeStarted, 1);
        }
        report(false, "reading");
      }

      firstPass.end();
      emitPreview(Array.from(headersSet), preview, rowCount, false);
      headers = Array.from(headersSet);
      conversionPassNumber = 2;
    }

    const outputJson = to === Lang.json;
    const delimiterOut = delimiterFor(to);

    pass = conversionPassNumber;
    bytesProcessed = 0;
    rowsProcessed = 0;
    report(true, "writing");

    if (outputJson) writer.write("[");

    let wroteRow = false;
    let rowsWritten = 0;

    const conversionPass = createJsonArrayParser((raw) => {
      const row = parseJsonRecord(raw);

      if (!outputJson && headers.length === 0) {
        // papaparse writes one row break between rows even when there are no
        // columns (e.g. a JSON array of empty objects).
        if (rowsWritten > 0) writer.write(ROW_BREAK);
        rowsWritten += 1;
        return;
      }

      if (outputJson) {
        for (const key of headers) {
          if (!(key in row)) row[key] = "";
        }
        writer.write((wroteRow ? "," : "") + JSON.stringify(row));
      } else {
        const line = serializeObjectRow(row, headers, delimiterOut);
        writer.write(
          wroteRow
            ? ROW_BREAK + line
            : serializeHeaders(headers, delimiterOut) + ROW_BREAK + line,
        );
      }

      wroteRow = true;
      rowsWritten += 1;
    }, { scanner: scanner ?? undefined });

    for await (const { text, bytes, hint } of timedChunks(
      source,
      onStage,
      conversionPassNumber,
      now,
    )) {
      ensureNotAborted();
      bytesProcessed += bytes;
      if (text.length > 0) {
        const parseStarted = onStage ? now() : 0;
        conversionPass.push(text, hint);
        markStage("parse", parseStarted, conversionPassNumber);
      }
      rowsProcessed = rowsWritten;
      if (writer.needsFlush()) {
        const writeStarted = onStage ? now() : 0;
        await writer.flush();
        markStage("write", writeStarted, conversionPassNumber);
      }
      report(false, "writing");
    }

    conversionPass.end();

    if (outputJson) writer.write("]");
    {
      const writeStarted = onStage ? now() : 0;
      await writer.flush();
      markStage("write", writeStarted, conversionPassNumber);
    }

    const expectedRows = providedHeaders
      ? options.expectedRowCount
      : rowCount;
    if (expectedRows !== undefined && rowsWritten !== expectedRows) {
      throw new Error(
        `Output validation failed: wrote ${rowsWritten} of ${expectedRows} rows`,
      );
    }

    return {
      headers,
      rowCount: providedHeaders ? rowsWritten : rowCount,
      preview,
      rows: rows ?? preview,
    };
  };

  try {
    const result =
      from === Lang.json ? await runJson() : await runDelimited();

    {
      const writeStarted = onStage ? now() : 0;
      await writer.flush();
      markStage("write", writeStarted, pass);
    }
    const closeStarted = onStage ? now() : 0;
    const closed = await sink.close();
    markStage("close", closeStarted, pass);

    if (result.rowCount > 0 && closed.size === 0) {
      throw new Error(
        "Output validation failed: the converted output is empty",
      );
    }

    finished = true;
    bytesProcessed = totalBytes;
    report(true, "done");

    return {
      headers: result.headers,
      rowCount: result.rowCount,
      preview: result.preview,
      rows: result.rows,
      output: {
        kind: closed.kind,
        name: closed.name,
        blob: closed.blob,
        text: closed.text,
        mime: closed.mime || MIME[to],
        extension: to,
        size: closed.size,
      },
    };
  } catch (error) {
    try {
      await sink.abort();
    } catch {
      // The original error matters more than a failed cleanup.
    }
    throw error;
  }
};
