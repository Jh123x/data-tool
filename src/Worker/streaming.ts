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

const MIME: Record<SupportedLanguage, string> = {
  [SupportedLanguage.json]: "application/json",
  [SupportedLanguage.csv]: "text/csv",
  [SupportedLanguage.tsv]: "text/tab-separated-values",
};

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
    post({ type: "error", message: "A conversion is already running" });
    return;
  }

  running = true;
  controller = new AbortController();

  try {
    const { sink, streamingToDisk } =
      request.outputMode === "memory"
        ? {
            sink: createMemorySink(MIME[request.to]),
            streamingToDisk: false,
          }
        : await createOutputSink(request.to, MIME[request.to]);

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
            streamingToDisk: false,
          },
        });
      } else if (request.source) {
        const result = await runPipeline({
          source: toByteSource(request.source),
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
            streamingToDisk,
          },
        });
      } else {
        throw new Error("A conversion needs rows or a source");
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
          streamingToDisk,
        },
      });
    }
  } catch (error) {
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
