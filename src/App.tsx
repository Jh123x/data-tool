import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfigProvider, notification } from "antd";
import { warmTheme } from "./theme";
import { GetSettings, SetSettings } from "./Logic/storage";
import type { UserSettings } from "./Logic/user_settings";
import { getSettings } from "./Logic/resolver";
import { detectFormat } from "./Logic/auto_detect_format";
import type { Settings } from "./Logic/types";
import { SupportedLanguage } from "./Components/types";
import { spawnStreamingWorker } from "./Logic/streaming/streamingWorker";
import { removeOpfsFile } from "./Logic/download";
import { runPipeline } from "./Logic/streaming/runtime/pipeline";
import { createMemorySink } from "./Logic/streaming/runtime/sinks";
import useDebounce from "./Logic/useDebounce";
import type { SampleData } from "./Logic/samples";
import {
  PREVIEW_ROWS,
  LARGE_SOURCE_THRESHOLD,
  detectFileFormat,
  formatFromFileName,
} from "./Logic/streaming/source";
import type { StreamingJobState } from "./Logic/streaming/runtime/job";
import { createStreamingJobState } from "./Logic/streaming/runtime/job";
import type {
  StreamingJobRequest,
  StreamingJobResponse,
  StreamingSource,
} from "./Logic/streaming/runtime/protocol";
import { Header } from "./Components/Header";
import { Hero } from "./Components/Hero";
import { InputPanel } from "./Components/InputPanel";
import { OutputPanel } from "./Components/OutputPanel";
import { TrustStrip } from "./Components/TrustStrip";
import { HowItWorksSection } from "./Components/HowItWorksSection";
import { VideoGuidesSection } from "./Components/VideoGuidesSection";
import { FaqSection } from "./Components/FaqSection";
import { AboutSection } from "./Components/AboutSection";
import { ArrowRightIcon } from "./Components/Icons";
import "./styles.css";

const MIME: Record<SupportedLanguage, string> = {
  [SupportedLanguage.json]: "application/json",
  [SupportedLanguage.csv]: "text/csv",
  [SupportedLanguage.tsv]: "text/tab-separated-values",
};

const DataTool = () => {
  const [defaultSettings] = useState(GetSettings);
  const [value, setValue] = useState("");
  const debouncedValue = useDebounce(value, 100);
  const [fromLang, setFromLang] = useState<Settings>(() =>
    getSettings(defaultSettings.fromLang),
  );
  const [toLang, setToLang] = useState<Settings>(() =>
    getSettings(defaultSettings.toLang),
  );
  const [isAutoDetect, setIsAutoDetect] = useState<boolean>(
    defaultSettings.isAutoDetect,
  );
  const [fileName, setFileName] = useState<string | null>(null);
  const [activeSampleKey, setActiveSampleKey] = useState<string | undefined>();
  const [largeSourceFile, setLargeSourceFile] = useState<File | null>(null);
  const [job, setJob] = useState<StreamingJobState | null>(null);
  const [retry, setRetry] = useState(0);
  const workerRef = useRef<Worker | null>(null);
  const outputNameRef = useRef<string | null>(null);
  const selectionRef = useRef(0);
  const [api, contextHolder] = notification.useNotification();

  const isLargeSource = largeSourceFile !== null;

  const activeFromLang = useMemo(() => {
    if (isLargeSource) return fromLang;
    if (!isAutoDetect || debouncedValue.length === 0) return fromLang;
    return detectFormat(debouncedValue);
  }, [isAutoDetect, debouncedValue, fromLang, isLargeSource]);

  /**
   * Every input, whether typed, pasted, or uploaded, becomes a File. Small
   * sources keep every row and use an in-memory output; large sources keep a
   * bounded preview and stream the output to disk. The parser and converter
   * are the same in both cases.
   */
  const sourceFile = useMemo(() => {
    if (isLargeSource) return largeSourceFile;
    if (debouncedValue.length === 0) return null;
    return new File([debouncedValue], `input.${activeFromLang.language}`, {
      type: "text/plain",
    });
  }, [
    isLargeSource,
    largeSourceFile,
    debouncedValue,
    activeFromLang.language,
  ]);

  const hasInput = sourceFile !== null || value.trim().length > 0;
  const isPending = !isLargeSource && value !== debouncedValue;

  useEffect(() => {
    if (isLargeSource || !isAutoDetect || debouncedValue.length === 0) return;
    setFromLang(detectFormat(debouncedValue));
  }, [isAutoDetect, debouncedValue, isLargeSource]);

  useEffect(() => {
    const userSettings: UserSettings = {
      isAutoDetect,
      fromLang: fromLang.language,
      toLang: toLang.language,
    };
    SetSettings(userSettings);
  }, [fromLang, toLang, isAutoDetect]);

  useEffect(() => {
    if (!sourceFile) {
      setJob(null);
      return;
    }

    let cancelled = false;
    let worker: Worker | null = null;
    const currentSource = sourceFile;
    setJob(createStreamingJobState());

    const start = async () => {
      let source: StreamingSource;

      try {
        if (isLargeSource) {
          source = { size: currentSource.size, file: currentSource };
        } else {
          const bytes = await currentSource.arrayBuffer();
          source = { size: currentSource.size, bytes };
        }
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : String(error);
        setJob((previous) =>
          previous
            ? { ...previous, status: "error", error: message }
            : previous,
        );
        return;
      }

      if (cancelled) return;

      try {
        const activeWorker = spawnStreamingWorker();
        worker = activeWorker;
        workerRef.current = activeWorker;

        activeWorker.onmessage = (event: MessageEvent<StreamingJobResponse>) => {
          if (cancelled) return;
          const message = event.data;

          if (message.type === "output-started") {
            outputNameRef.current = message.name;
            return;
          }

          if (message.type === "progress") {
            setJob((previous) =>
              previous
                ? { ...previous, progress: message.progress }
                : previous,
            );
            return;
          }

          if (message.type === "preview") {
            setJob((previous) =>
              previous ? { ...previous, preview: message.preview } : previous,
            );
            return;
          }

          if (message.type === "done") {
            outputNameRef.current = message.result.output.name ?? null;
            activeWorker.terminate();
            if (workerRef.current === activeWorker) workerRef.current = null;
            setJob((previous) => ({
              status: "done",
              progress: previous?.progress ?? null,
              preview: {
                headers: message.result.headers,
                rows: message.result.preview,
                rowCount: message.result.rowCount,
                partial: false,
              },
              rows: message.result.rows,
              output: message.result.output,
              streamingToDisk: message.result.streamingToDisk,
              error: null,
            }));
            return;
          }

          if (message.type === "cancelled") {
            const name = outputNameRef.current;
            outputNameRef.current = null;
            if (name) void removeOpfsFile(name);
            activeWorker.terminate();
            if (workerRef.current === activeWorker) workerRef.current = null;
            setJob((previous) =>
              previous ? { ...previous, status: "cancelled" } : previous,
            );
            return;
          }

          const failedName = outputNameRef.current;
          outputNameRef.current = null;
          if (failedName) void removeOpfsFile(failedName);
          activeWorker.terminate();
          if (workerRef.current === activeWorker) workerRef.current = null;
          setJob((previous) =>
            previous
              ? { ...previous, status: "error", error: message.message }
              : {
                  ...createStreamingJobState(),
                  status: "error",
                  error: message.message,
                },
          );
        };

        activeWorker.onerror = (event) => {
          if (cancelled) return;
          const failedName = outputNameRef.current;
          outputNameRef.current = null;
          if (failedName) void removeOpfsFile(failedName);
          activeWorker.terminate();
          if (workerRef.current === activeWorker) workerRef.current = null;
          setJob((previous) =>
            previous
              ? {
                  ...previous,
                  status: "error",
                  error:
                    event.message ||
                    "The streaming worker could not start. Your browser may block Web Workers.",
                }
              : previous,
          );
        };

        activeWorker.onmessageerror = () => {
          if (cancelled) return;
          const failedName = outputNameRef.current;
          outputNameRef.current = null;
          if (failedName) void removeOpfsFile(failedName);
          activeWorker.terminate();
          if (workerRef.current === activeWorker) workerRef.current = null;
          setJob((previous) =>
            previous
              ? {
                  ...previous,
                  status: "error",
                  error: "The streaming worker sent an unreadable message.",
                }
              : previous,
          );
        };

        const request: StreamingJobRequest = {
          type: "start",
          source,
          from: activeFromLang.language,
          to: toLang.language,
          previewRows: PREVIEW_ROWS,
          retainRows: !isLargeSource,
          outputMode: isLargeSource ? "auto" : "memory",
        };

        if (source.bytes) {
          activeWorker.postMessage(request, [source.bytes]);
        } else {
          activeWorker.postMessage(request);
        }
      } catch (error) {
        if (cancelled) return;

        // Small sources can still be converted on the main thread if the
        // browser blocks workers. Large sources must stay in a worker.
        if (!isLargeSource && source.bytes) {
          try {
            const bytes = source.bytes;
            const sink = createMemorySink(MIME[toLang.language]);
            const result = await runPipeline({
              source: {
                size: bytes.byteLength,
                stream: async function* () {
                  yield new Uint8Array(bytes);
                },
              },
              from: activeFromLang.language,
              to: toLang.language,
              sink,
              retainRows: true,
              previewRows: PREVIEW_ROWS,
            });
            if (cancelled) return;
            setJob({
              status: "done",
              progress: null,
              preview: {
                headers: result.headers,
                rows: result.preview,
                rowCount: result.rowCount,
                partial: false,
              },
              rows: result.rows,
              output: result.output,
              streamingToDisk: false,
              error: null,
            });
            return;
          } catch (fallbackError) {
            if (cancelled) return;
            const message =
              fallbackError instanceof Error
                ? fallbackError.message
                : String(fallbackError);
            setJob((previous) =>
              previous
                ? { ...previous, status: "error", error: message }
                : previous,
            );
            return;
          }
        }

        const message =
          error instanceof Error ? error.message : String(error);
        setJob((previous) =>
          previous
            ? { ...previous, status: "error", error: message }
            : previous,
        );
      }
    };

    void start();

    return () => {
      cancelled = true;
      worker?.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      const name = outputNameRef.current;
      if (name) {
        outputNameRef.current = null;
        void removeOpfsFile(name);
      }
    };
  }, [sourceFile, activeFromLang.language, toLang.language, isLargeSource, retry]);

  const disposeJob = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    const name = outputNameRef.current;
    outputNameRef.current = null;
    if (name) void removeOpfsFile(name);
  }, []);

  const handleCancel = useCallback(() => {
    selectionRef.current += 1;
    disposeJob();
    setJob((previous) =>
      previous ? { ...previous, status: "cancelled" } : previous,
    );
  }, [disposeJob]);

  const handleRetry = useCallback(() => {
    setRetry((count) => count + 1);
  }, []);

  const resetSource = useCallback(() => {
    selectionRef.current += 1;
    disposeJob();
    setJob(null);
    setLargeSourceFile(null);
    setActiveSampleKey(undefined);
  }, [disposeJob]);

  const handleValueChange = useCallback(
    (nextValue: string) => {
      resetSource();
      setFileName(null);

      // A very large paste is moved straight into the streaming path instead
      // of asking the textarea to render tens of megabytes of text.
      if (nextValue.length > LARGE_SOURCE_THRESHOLD) {
        const format = isAutoDetect
          ? detectFormat(nextValue).language
          : fromLang.language;
        try {
          const file = new File([nextValue], `pasted.${format}`, {
            type: "text/plain",
          });
          setValue("");
          setFileName(file.name);
          setFromLang(getSettings(format));
          setLargeSourceFile(file);
          return;
        } catch {
          // Fall through to the normal editor if the browser cannot create a
          // Blob for the pasted text.
        }
      }

      setValue(nextValue);
    },
    [fromLang.language, isAutoDetect, resetSource],
  );

  const handleClear = useCallback(() => {
    resetSource();
    setValue("");
    setFileName(null);
  }, [resetSource]);

  const handleInputFormatChange = useCallback(
    (language: SupportedLanguage) => {
      setIsAutoDetect(false);
      setFromLang(getSettings(language));
      setActiveSampleKey(undefined);
    },
    [],
  );

  const handleOutputFormatChange = useCallback(
    (language: SupportedLanguage) => {
      setToLang(getSettings(language));
    },
    [],
  );

  const handleAutoDetectChange = useCallback(
    (enabled: boolean) => {
      setIsAutoDetect(enabled);
      if (enabled && largeSourceFile) {
        const selection = ++selectionRef.current;
        void detectFileFormat(largeSourceFile)
          .then((format) => {
            if (selection === selectionRef.current) {
              setFromLang(getSettings(format));
            }
          })
          .catch(() => undefined);
      }
    },
    [largeSourceFile],
  );

  const handleSelectSample = useCallback(
    (sample: SampleData) => {
      resetSource();
      setValue(sample.value);
      setFromLang(getSettings(sample.from));
      setToLang(getSettings(sample.to));
      setIsAutoDetect(true);
      setFileName(`${sample.key}.${sample.from}`);
      setActiveSampleKey(sample.key);

      if (
        typeof window !== "undefined" &&
        window.matchMedia?.("(max-width: 980px)")?.matches
      ) {
        const converter = document.getElementById("converter");
        converter?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      }
    },
    [resetSource],
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      resetSource();
      const selection = ++selectionRef.current;
      setFileName(file.name);
      setValue("");

      if (file.size > LARGE_SOURCE_THRESHOLD) {
        let format: SupportedLanguage =
          formatFromFileName(file.name) ?? SupportedLanguage.csv;
        try {
          format = await detectFileFormat(file);
        } catch {
          // Fall back to the extension/default when sniffing fails.
        }
        if (selection !== selectionRef.current) return;

        setIsAutoDetect(true);
        setFromLang(getSettings(format));
        setLargeSourceFile(file);
        return;
      }

      try {
        const text = await file.text();
        if (selection !== selectionRef.current) return;
        if (text.trim().length === 0) {
          api.error({
            title: "File not loaded",
            description: "That file looks empty. Try another one.",
            duration: 3,
          });
          return;
        }

        const format =
          formatFromFileName(file.name) ?? detectFormat(text).language;
        setValue(text);
        setIsAutoDetect(true);
        setFromLang(getSettings(format));
      } catch {
        api.error({
          title: "File not loaded",
          description:
            "We couldn't read that file. Try pasting the contents instead.",
          duration: 3,
        });
      }
    },
    [api, resetSource],
  );

  return (
    <div className="app">
      {contextHolder}
      <a className="skip-link" href="#converter">
        Skip to converter
      </a>

      <Header />

      <main className="container page-main">
        <Hero
          onSelectSample={handleSelectSample}
          activeSampleKey={activeSampleKey}
        />

        <section
          id="converter"
          className="converter"
          aria-label="Data converter"
        >
          <InputPanel
            value={value}
            onChange={handleValueChange}
            fromLang={activeFromLang}
            onFormatChange={handleInputFormatChange}
            isAutoDetect={isAutoDetect}
            onAutoDetectChange={handleAutoDetectChange}
            onClear={handleClear}
            onFileSelected={handleFileSelected}
            fileName={fileName}
            largeFile={
              isLargeSource && largeSourceFile
                ? { name: largeSourceFile.name, size: largeSourceFile.size }
                : null
            }
          />

          <div className="converter__flow" aria-hidden="true">
            <ArrowRightIcon width={18} height={18} />
          </div>

          <OutputPanel
            job={job}
            isLarge={isLargeSource}
            isPending={isPending}
            hasInput={hasInput}
            toLang={toLang}
            onFormatChange={handleOutputFormatChange}
            onSelectSample={handleSelectSample}
            api={api}
            onCancel={handleCancel}
            onRetry={handleRetry}
          />
        </section>

        <TrustStrip />

        <HowItWorksSection />
        <VideoGuidesSection />
        <FaqSection />
        <AboutSection />
      </main>

      <footer className="site-footer">
        <div className="container site-footer__inner">
          <p>
            <strong>Data Tool</strong> — free, open-source, and private by
            design.
          </p>
          <div className="site-footer__links">
            <a
              href="https://github.com/Jh123x/data-tool"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            <span aria-hidden="true">·</span>
            <span>v0.1.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

const App = () => (
  <ConfigProvider theme={warmTheme}>
    <DataTool />
  </ConfigProvider>
);

export default App;
