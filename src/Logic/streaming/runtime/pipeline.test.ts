import { describe, expect, test } from "vitest";
import { SupportedLanguage } from "../../../Components/types";
import { CsvType } from "../../csv";
import { JsonType } from "../../json";
import { TsvType } from "../../tsv";
import { runPipeline, runRowsPipeline } from "./pipeline";
import type {
  ByteSource,
  JobProgress,
  OutputSink,
  PipelineOptions,
  PreviewSnapshot,
  SinkCloseResult,
} from "../core/types";

class CollectingSink implements OutputSink {
  chunks: string[] = [];
  aborted = false;

  write(chunk: string): void {
    this.chunks.push(chunk);
  }

  close(): SinkCloseResult {
    const text = this.chunks.join("");
    return {
      kind: "blob",
      size: new TextEncoder().encode(text).byteLength,
      mime: "text/plain",
    };
  }

  abort(): void {
    this.aborted = true;
  }
}

class LosingSink extends CollectingSink {
  override write(): void {
    // Simulate a sink that accepts data but fails to persist it.
  }

  override close(): SinkCloseResult {
    return { kind: "blob", size: 0, mime: "text/plain" };
  }
}

const makeSource = (text: string, chunkSize = 0): ByteSource => {
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.byteLength,
    stream: async function* () {
      if (chunkSize <= 0) {
        yield bytes;
        return;
      }
      for (let index = 0; index < bytes.length; index += chunkSize) {
        yield bytes.subarray(index, Math.min(index + chunkSize, bytes.length));
      }
    },
  };
};

interface RunOutput {
  output: string;
  sink: CollectingSink;
  progresses: JobProgress[];
  previews: PreviewSnapshot[];
  rowCount: number;
  rows: Array<Record<string, unknown>>;
}

const run = async (
  input: string,
  from: SupportedLanguage,
  to: SupportedLanguage,
  chunkSize = 0,
  signal?: AbortSignal,
  overrides: Partial<PipelineOptions> = {},
): Promise<RunOutput> => {
  const sink = new CollectingSink();
  const progresses: JobProgress[] = [];
  const previews: PreviewSnapshot[] = [];

  const result = await runPipeline({
    source: makeSource(input, chunkSize),
    from,
    to,
    sink,
    signal,
    onProgress: (progress) => progresses.push(progress),
    onPreview: (preview) => previews.push(preview),
    ...overrides,
  });

  return {
    output: sink.chunks.join(""),
    sink,
    progresses,
    previews,
    rowCount: result.rowCount,
    rows: result.rows,
  };
};

const jsonInput = JSON.stringify(
  [
    { id: 1, name: "Amara Okafor", note: "plain" },
    { id: 2, name: 'Kenji "K" Sato', extra: true },
    { id: 3, name: "line\nbreak", note: "x,y" },
    { id: 4, name: " leading", note: null },
  ],
  null,
  2,
);

const csvInput =
  'id,name,note\r\n1,Amara,"x,y"\r\n2,Kenji,"line1\nline2"\r\n3,Quote,"he said ""hi"""\r\n';

const tsvInput = 'id\tname\tnote\r\n1\tAmara\tx,y\r\n2\tKenji\t"has\ttab"\r\n';

describe("runPipeline parity with the existing converters", () => {
  test("JSON to CSV", async () => {
    const [data, error] = JsonType.fromType(jsonInput);
    expect(error).toBe("");
    const expected = CsvType.toType(data);

    const { output, rowCount } = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      7,
    );

    expect(output).toBe(expected);
    expect(rowCount).toBe(4);
  });

  test("JSON to TSV", async () => {
    const [data] = JsonType.fromType(jsonInput);
    const expected = TsvType.toType(data);

    const { output } = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.tsv,
      5,
    );

    expect(output).toBe(expected);
  });

  test("JSON to JSON", async () => {
    const [data] = JsonType.fromType(jsonInput);
    const expected = JsonType.toType(data);

    const { output } = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.json,
      3,
    );

    expect(output).toBe(expected);
  });

  test("CSV to JSON", async () => {
    const [data, error] = CsvType.fromType(csvInput);
    expect(error).toBe("");
    const expected = JsonType.toType(data);

    const { output } = await run(
      csvInput,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      4,
    );

    expect(output).toBe(expected);
  });

  test("CSV to CSV", async () => {
    const [data] = CsvType.fromType(csvInput);
    const expected = CsvType.toType(data);

    const { output } = await run(
      csvInput,
      SupportedLanguage.csv,
      SupportedLanguage.csv,
      9,
    );

    expect(output).toBe(expected);
  });

  test("CSV to TSV", async () => {
    const [data] = CsvType.fromType(csvInput);
    const expected = TsvType.toType(data);

    const { output } = await run(
      csvInput,
      SupportedLanguage.csv,
      SupportedLanguage.tsv,
      11,
    );

    expect(output).toBe(expected);
  });

  test("TSV to CSV", async () => {
    const [data, error] = TsvType.fromType(tsvInput);
    expect(error).toBe("");
    const expected = CsvType.toType(data);

    const { output } = await run(
      tsvInput,
      SupportedLanguage.tsv,
      SupportedLanguage.csv,
      6,
    );

    expect(output).toBe(expected);
  });

  test("matches the existing converters with one-byte chunks and unicode", async () => {
    const input = JSON.stringify([
      { name: "café 🎉", value: "日本語" },
      { name: "naïve", value: "emoji 🚀" },
    ]);

    const [data] = JsonType.fromType(input);
    const expected = CsvType.toType(data);
    const { output } = await run(
      input,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      1,
    );

    expect(output).toBe(expected);
  });
});

describe("runPipeline unified small/large mode", () => {
  test("retains every row when retainRows is set", async () => {
    const { rows, rowCount } = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      7,
      undefined,
      { retainRows: true },
    );

    expect(rowCount).toBe(4);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ id: 1, name: "Amara Okafor" });
  });

  test("keeps the preview bounded while retaining all rows", async () => {
    const rows = Array.from({ length: 500 }, (_, index) => ({
      id: index,
      name: `Person ${index}`,
    }));
    const input = JSON.stringify(rows);
    const result = await run(
      input,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      64,
      undefined,
      { retainRows: true, previewRows: 20 },
    );

    expect(result.rowCount).toBe(500);
    expect(result.rows).toHaveLength(500);
    expect(result.previews[result.previews.length - 1].rows).toHaveLength(20);
  });

  test("gives identical results with SIMD on and off", async () => {
    const input =
      'id,name,note\r\n1,Amara,"x,y"\r\n2,Kenji,"line1\nline2"\r\n3,Zoë,"héllo"\r\n';

    const withSimd = await run(
      input,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      9,
      undefined,
      { simd: true },
    );
    const withoutSimd = await run(
      input,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      9,
      undefined,
      { simd: false },
    );

    expect(withSimd.output).toBe(withoutSimd.output);
    expect(withSimd.rows).toEqual(withoutSimd.rows);
  });
});

describe("runPipeline consistency matrix", () => {
  const corpus: Array<{
    from: SupportedLanguage;
    text: string;
  }> = [
    {
      from: SupportedLanguage.csv,
      text: 'a,b,c\r\n1,"x,y",3\r\n4,"line\nbreak",6\r\n',
    },
    {
      from: SupportedLanguage.tsv,
      text: "a\tb\n1\t2\n3\t4\n",
    },
    {
      from: SupportedLanguage.json,
      text: JSON.stringify(
        [
          { a: 1, b: "x,y" },
          { b: "line\nbreak", c: true },
          { a: 2 },
        ],
        null,
        2,
      ),
    },
  ];

  test("produces identical output for every chunking and SIMD setting", async () => {
    for (const input of corpus) {
      for (const to of [
        SupportedLanguage.csv,
        SupportedLanguage.tsv,
        SupportedLanguage.json,
      ]) {
        const baseline = await run(
          input.text,
          input.from,
          to,
          0,
          undefined,
          { simd: false, retainRows: false },
        );

        for (const chunkSize of [1, 3, 16, 1024]) {
          for (const simd of [false, true]) {
            const result = await run(
              input.text,
              input.from,
              to,
              chunkSize,
              undefined,
              { simd, retainRows: false },
            );
            expect(result.output).toBe(baseline.output);
            expect(result.rows).toEqual(baseline.rows);
          }
        }

        const retained = await run(
          input.text,
          input.from,
          to,
          7,
          undefined,
          { simd: true, retainRows: true },
        );
        expect(retained.output).toBe(baseline.output);
        expect(retained.rows).toHaveLength(baseline.rowCount);
        expect(retained.rows).toEqual(baseline.rows);
      }
    }
  });

  test("serialises retained rows without reparsing the source", async () => {
    const retained = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      7,
      undefined,
      { retainRows: true, simd: true },
    );
    const headers = retained.previews[retained.previews.length - 1].headers;

    for (const to of [
      SupportedLanguage.csv,
      SupportedLanguage.tsv,
      SupportedLanguage.json,
    ]) {
      const full = await run(
        jsonInput,
        SupportedLanguage.json,
        to,
        7,
        undefined,
        { simd: true },
      );
      const sink = new CollectingSink();
      const result = await runRowsPipeline({
        rows: retained.rows,
        headers,
        to,
        sink,
      });

      expect(sink.chunks.join("")).toBe(full.output);
      expect(result.output.size).toBeGreaterThan(0);
    }
  });

  test("converts JSON with known headers in a single pass", async () => {
    const full = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      7,
      undefined,
      { simd: true },
    );
    const headers = full.previews[full.previews.length - 1].headers;
    const known = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      7,
      undefined,
      {
        simd: true,
        knownHeaders: headers,
        expectedRowCount: full.rowCount,
      },
    );

    expect(known.output).toBe(full.output);
    expect(known.rowCount).toBe(full.rowCount);
  });

  test("reads a source that only provides arrayBuffer", async () => {
    const bytes = new TextEncoder().encode(csvInput);
    const source: ByteSource = {
      size: bytes.byteLength,
      arrayBuffer: async () => bytes.slice().buffer,
    };
    const sink = new CollectingSink();
    const result = await runPipeline({
      source,
      from: SupportedLanguage.csv,
      to: SupportedLanguage.json,
      sink,
      retainRows: true,
      simd: false,
    });

    const [expected] = CsvType.fromType(csvInput);
    expect(result.rows).toEqual(expected);
    expect(result.rows).toHaveLength(3);
  });
});

describe("runPipeline preview and progress", () => {
  test("reports preview rows, final headers, and row count", async () => {
    const manyRows = JSON.stringify(
      Array.from({ length: 20 }, (_, index) => ({
        id: index,
        name: `Person ${index}`,
        note: index % 2 === 0 ? "even" : "",
      })),
    );
    const { previews, rowCount } = await run(
      manyRows,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      8,
    );

    expect(rowCount).toBe(20);
    const finalPreview = previews[previews.length - 1];
    expect(finalPreview.partial).toBe(false);
    expect(finalPreview.rowCount).toBe(20);
    expect(finalPreview.headers).toEqual(["id", "name", "note"]);
    expect(finalPreview.rows).toHaveLength(20);
    expect(previews.some((preview) => preview.partial)).toBe(true);
  });

  test("reports final progress and pass counts", async () => {
    const jsonRun = await run(
      jsonInput,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      8,
    );
    const jsonFinal = jsonRun.progresses[jsonRun.progresses.length - 1];
    expect(jsonFinal.phase).toBe("done");
    expect(jsonFinal.fraction).toBe(1);
    expect(jsonFinal.passes).toBe(2);
    expect(jsonFinal.rowsProcessed).toBe(4);

    const csvRun = await run(
      csvInput,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      8,
    );
    const csvFinal = csvRun.progresses[csvRun.progresses.length - 1];
    expect(csvFinal.phase).toBe("done");
    expect(csvFinal.fraction).toBe(1);
    expect(csvFinal.passes).toBe(1);
    expect(csvFinal.rowsProcessed).toBe(3);
  });

  test("reports output bytes", async () => {
    const { output, progresses } = await run(
      csvInput,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      8,
    );
    const final = progresses[progresses.length - 1];
    expect(final.outputBytes).toBe(
      new TextEncoder().encode(output).byteLength,
    );
  });
});

describe("runPipeline edge cases and errors", () => {
  test("empty input", async () => {
    const json = await run(
      "",
      SupportedLanguage.json,
      SupportedLanguage.json,
    );
    expect(json.output).toBe("[]");
    expect(json.rowCount).toBe(0);

    const csv = await run("", SupportedLanguage.csv, SupportedLanguage.csv);
    expect(csv.output).toBe("");
    expect(csv.rowCount).toBe(0);
  });

  test("header-only input", async () => {
    const csv = await run(
      "a,b\r\n",
      SupportedLanguage.csv,
      SupportedLanguage.csv,
    );
    expect(csv.output).toBe("");
    expect(csv.rowCount).toBe(0);

    const json = await run(
      "",
      SupportedLanguage.csv,
      SupportedLanguage.json,
    );
    expect(json.output).toBe("[]");
  });

  test("matches papaparse for duplicate headers", async () => {
    const input = "a,a,a_1\r\n1,2,3\r\n";
    const [data, error] = CsvType.fromType(input);
    expect(error).toBe("");
    const expected = JsonType.toType(data);

    const { output } = await run(
      input,
      SupportedLanguage.csv,
      SupportedLanguage.json,
      4,
    );
    expect(output).toBe(expected);
  });

  test("treats __proto__ headers as data", async () => {
    const { output } = await run(
      "__proto__,foo\r\npwned,bar\r\n",
      SupportedLanguage.csv,
      SupportedLanguage.json,
      3,
    );
    const row = JSON.parse(output)[0] as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(row, "__proto__")).toBe(true);
    expect(row["__proto__"]).toBe("pwned");
    expect(row.foo).toBe("bar");
    expect(({} as Record<string, unknown>).pwned).toBeUndefined();
  });

  test("matches papaparse for JSON arrays of empty objects", async () => {
    const input = "[{},{},{}]";
    const [data, error] = JsonType.fromType(input);
    expect(error).toBe("");
    const expected = CsvType.toType(data);

    const { output } = await run(
      input,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      2,
    );
    expect(output).toBe(expected);
  });

  test("guards against pathological column counts", async () => {
    const header = Array.from(
      { length: 100_001 },
      (_, index) => `col${index}`,
    ).join(",");
    await expect(
      run(`${header}\r\n`, SupportedLanguage.csv, SupportedLanguage.json),
    ).rejects.toThrow(/Too many columns/);
  });

  test("rejects mismatched field counts", async () => {
    await expect(
      run(
        "a,b\r\n1\r\n",
        SupportedLanguage.csv,
        SupportedLanguage.json,
      ),
    ).rejects.toThrow("Too few fields: expected 2 fields but parsed 1");
  });

  test("rejects unterminated quotes", async () => {
    await expect(
      run(
        'a,b\r\n1,"unterminated\r\n',
        SupportedLanguage.csv,
        SupportedLanguage.csv,
      ),
    ).rejects.toThrow("Quoted field unterminated");
  });

  test("rejects an empty output even when rows were parsed", async () => {
    await expect(
      runPipeline({
        source: makeSource(csvInput),
        from: SupportedLanguage.csv,
        to: SupportedLanguage.json,
        sink: new LosingSink(),
        retainRows: true,
        simd: false,
      }),
    ).rejects.toThrow("Output validation failed: the converted output is empty");
  });

  test("rejects non-object JSON rows", async () => {
    await expect(
      run("[1,2]", SupportedLanguage.json, SupportedLanguage.csv),
    ).rejects.toThrow("Only JSON arrays of objects are supported");
  });

  test("aborts and cleans up", async () => {
    const controller = new AbortController();
    controller.abort();

    const sink = new CollectingSink();
    await expect(
      runPipeline({
        source: makeSource(jsonInput),
        from: SupportedLanguage.json,
        to: SupportedLanguage.csv,
        sink,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(sink.aborted).toBe(true);
  });
});

describe("runPipeline large-ish streams", () => {
  test("keeps only the preview rows in memory while converting many rows", async () => {
    const rows = Array.from({ length: 5_000 }, (_, index) => ({
      id: index,
      name: `Person ${index}`,
      note: index % 3 === 0 ? "x,y" : "",
    }));
    const input = JSON.stringify(rows);
    const { output, previews, rowCount } = await run(
      input,
      SupportedLanguage.json,
      SupportedLanguage.csv,
      64 * 1024,
    );

    expect(rowCount).toBe(5_000);
    expect(previews[previews.length - 1].rows).toHaveLength(200);
    expect(output.startsWith("id,name,note\r\n0,Person 0")).toBe(true);
    expect(output).toContain('4998,Person 4998,"x,y"');
    expect(output.endsWith("4999,Person 4999,")).toBe(true);
  });
});
