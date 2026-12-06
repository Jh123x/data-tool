import { describe, expect, test } from "vitest";
import { SupportedLanguage } from "../../Components/types";
import { CsvType } from "../csv";
import { JsonType } from "../json";
import { TsvType } from "../tsv";
import { runPipeline } from "./pipeline";
import type {
  ByteSource,
  JobProgress,
  OutputSink,
  PreviewSnapshot,
  SinkCloseResult,
} from "./types";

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
}

const run = async (
  input: string,
  from: SupportedLanguage,
  to: SupportedLanguage,
  chunkSize = 0,
  signal?: AbortSignal,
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
  });

  return {
    output: sink.chunks.join(""),
    sink,
    progresses,
    previews,
    rowCount: result.rowCount,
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
