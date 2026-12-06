import {
  runPipeline,
  runRowsPipeline,
} from "../Logic/streaming/runtime/pipeline";
import {
  createMemorySink,
  createOutputSink,
} from "../Logic/streaming/runtime/sinks";
import type {
  StreamingJobRequest,
  StreamingJobResponse,
  StreamingSource,
} from "../Logic/streaming/runtime/protocol";
import { SupportedLanguage } from "../Components/types";
import { mimeFor } from "../Logic/streaming/core/mime";
import type { OutputSink } from "../Logic/streaming/core/types";

let controller: AbortController | null = null;
let running = false;

const post = (message: StreamingJobResponse): void => {
  self.postMessage(message);
};

const toByteSource = (source: StreamingSource) => {
  if (source.bytes) {
    const bytes = new Uint8Array(source.bytes);
    return {
      size: bytes.byteLength,
      stream: async function* () {
        yield bytes;
      },
    };
  }
  if (source.file) return source.file;
  throw new Error("No input source");
};

const handle = async (request: StreamingJobRequest): Promise<void> => {
  if (request.type === "cancel") {
    controller?.abort();
    return;
  }

  if (running) {
    post({ type: "error", message: "A job is already running" });
    return;
  }

  running = true;
  controller = new AbortController();
  let activeSink: OutputSink | null = null;

  try {
    if (request.type === "convert" && !request.rows && !request.source) {
      throw new Error("A conversion needs rows or a source");
    }

    // Rows were already parsed for a small source, so a rows conversion never
    // needs the source file or an on-disk output.
    const useMemory =
      (request.type === "convert" && Boolean(request.rows)) ||
      request.outputMode === "memory";
    const sink = useMemory
      ? createMemorySink(mimeFor(request.to))
      : await createOutputSink(request.to, mimeFor(request.to));
    activeSink = sink;

    if (sink.name) {
      post({ type: "output-started", name: sink.name });
    }

    if (request.type === "convert") {
      if (request.rows) {
        const rowsResult = await runRowsPipeline({
          rows: request.rows,
          headers: request.headers,
          to: request.to,
          sink,
        });
        post({
          type: "done",
          result: {
            kind: "convert",
            headers: request.headers,
            rowCount: request.rows.length,
            output: rowsResult.output,
          },
        });
      } else {
        const source = request.source;
        if (!source) throw new Error("A conversion needs a source");
        const result = await runPipeline({
          source: toByteSource(source),
          from: request.from ?? SupportedLanguage.csv,
          to: request.to,
          sink,
          signal: controller.signal,
          knownHeaders: request.headers,
          expectedRowCount: request.rowCount,
          onProgress: (progress) => post({ type: "progress", progress }),
        });
        post({
          type: "done",
          result: {
            kind: "convert",
            headers: result.headers,
            rowCount: result.rowCount,
            output: result.output,
          },
        });
      }
    } else {
      const result = await runPipeline({
        source: toByteSource(request.source),
        from: request.from,
        to: request.to,
        sink,
        signal: controller.signal,
        previewRows: request.previewRows,
        retainRows: request.retainRows,
        onProgress: (progress) => post({ type: "progress", progress }),
        onPreview: (preview) => post({ type: "preview", preview }),
      });

      post({
        type: "done",
        result: {
          kind: "parse",
          headers: result.headers,
          rowCount: result.rowCount,
          preview: result.preview,
          rows: result.rows,
          output: result.output,
        },
      });
    }
  } catch (error) {
    if (activeSink) {
      try {
        await activeSink.abort();
      } catch {
        // Preserve the original error.
      }
    }
    if (controller.signal.aborted) {
      post({ type: "cancelled" });
    } else {
      post({
        type: "error",
        message:
          error instanceof Error ? error.message : String(error),
      });
    }
  } finally {
    running = false;
    controller = null;
  }
};

self.onmessage = (event: MessageEvent<StreamingJobRequest>): void => {
  void handle(event.data);
};
