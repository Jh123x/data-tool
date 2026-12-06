import { runPipeline } from "../Logic/streaming/pipeline";
import { createOutputSink } from "../Logic/streaming/sinks";
import type {
  LargeJobRequest,
  LargeJobResponse,
} from "../Logic/streaming/protocol";
import { SupportedLanguage } from "../Components/types";

const MIME: Record<SupportedLanguage, string> = {
  [SupportedLanguage.json]: "application/json",
  [SupportedLanguage.csv]: "text/csv",
  [SupportedLanguage.tsv]: "text/tab-separated-values",
};

let controller: AbortController | null = null;
let running = false;

const post = (message: LargeJobResponse): void => {
  self.postMessage(message);
};

const handle = async (request: LargeJobRequest): Promise<void> => {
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
    const { sink, streamingToDisk } = await createOutputSink(
      request.to,
      MIME[request.to],
    );

    if (sink.name) {
      post({ type: "output-started", name: sink.name });
    }

    const result = await runPipeline({
      source: request.file,
      from: request.from,
      to: request.to,
      sink,
      signal: controller.signal,
      previewRows: request.previewRows,
      onProgress: (progress) => post({ type: "progress", progress }),
      onPreview: (preview) => post({ type: "preview", preview }),
    });

    post({
      type: "done",
      result: {
        headers: result.headers,
        rowCount: result.rowCount,
        preview: result.preview,
        output: result.output,
        streamingToDisk,
      },
    });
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

self.onmessage = (event: MessageEvent<LargeJobRequest>): void => {
  void handle(event.data);
};
