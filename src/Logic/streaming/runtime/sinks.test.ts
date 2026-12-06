import { describe, expect, test } from "vitest";
import { createMemorySink } from "./sinks";

describe("createMemorySink", () => {
  test("returns both the Blob and its text", async () => {
    const sink = createMemorySink("text/csv");
    await sink.write("a,b\r\n");
    await sink.write("1,2");

    const closed = await sink.close();

    expect(closed.kind).toBe("blob");
    expect(closed.text).toBe("a,b\r\n1,2");
    expect(closed.size).toBe(closed.blob?.size);
    expect(closed.mime).toBe("text/csv");
  });

  test("clears output on abort", async () => {
    const sink = createMemorySink("text/csv");
    await sink.write("discard me");
    await sink.abort();

    const closed = await sink.close();
    expect(closed.text).toBe("");
    expect(closed.size).toBe(0);
  });
});
