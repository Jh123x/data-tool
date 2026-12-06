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
import DownloadAsFile, {
  downloadLargeOutput,
  readBlobText,
  removeOpfsFile,
} from "./Logic/download";
import { runPipeline } from "./Logic/streaming/runtime/pipeline";
import { createMemorySink } from "./Logic/streaming/runtime/sinks";
import useDebounce from "./Logic/useDebounce";
import type { SampleData } from "./Logic/samples";
import {
  PREVIEW_ROWS,
  detectFileFormat,
  formatFromFileName,
  getSourceProfile,
} from "./Logic/streaming/source";
import type {
  ConversionState,
  StreamingJobState,
} from "./Logic/streaming/runtime/job";
import {
  createConversionState,
  createStreamingJobState,
} from "./Logic/streaming/runtime/job";
import type { OutputDescriptor } from "./Logic/streaming/core/types";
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
  const [streamedSourceFile, setLargeSourceFile] = useState<File | null>(null);
  const [job, setJob] = useState<StreamingJobState | null>(null);
  const [conversion, setConversion] = useState<ConversionState | null>(null);
  const [retry, setRetry] = useState(0);
  const workerRef = useRef<Worker | null>(null);
  const outputNameRef = useRef<string | null>(null);
  const conversionWorkerRef = useRef<Worker | null>(null);
  const conversionOutputNameRef = useRef<string | null>(null);
  const autoDownloadRef = useRef(false);
  const toLangRef = useRef(toLang.language);
  const selectionRef = useRef(0);
  const [api, contextHolder] = notification.useNotification();

  useEffect(() => {
    toLangRef.current = toLang.language;
  }, [toLang.language]);

  const sourceProfile = useMemo(
    () =>
      getSourceProfile(
        streamedSourceFile?.size ?? debouncedValue.length,
      ),
    [debouncedValue.length, streamedSourceFile],
  );

  const activeFromLang = useMemo(() => {
    if (sourceProfile.streamOutput) return fromLang;
    if (!isAutoDetect || debouncedValue.length === 0) return fromLang;
    return detectFormat(debouncedValue);
  }, [
    isAutoDetect,
    debouncedValue,
    fromLang,
    sourceProfile.streamOutput,
  ]);

  /**
   * Every input, whether typed, pasted, or uploaded, becomes a File. Small
   * sources keep every row and use an in-memory output; large sources keep a
   * bounded preview and stream the output to disk. The parser and converter
   * are the same in both cases.
   */
  const sourceFile = useMemo(() => {
    if (streamedSourceFile) return streamedSourceFile;
    if (debouncedValue.length === 0) return null;
    return new File([debouncedValue], `input.${activeFromLang.language}`, {
      type: "text/plain",
    });
  }, [
    streamedSourceFile,
    debouncedValue,
    activeFromLang.language,
  ]);

  const hasInput = sourceFile !== null || value.trim().length > 0;
  const isPending = !sourceProfile.streamOutput && value !== debouncedValue;

  useEffect(() => {
    if (sourceProfile.streamOutput || !isAutoDetect || debouncedValue.length === 0) {
      return;
    }
    setFromLang(detectFormat(debouncedValue));
  }, [isAutoDetect, debouncedValue, sourceProfile.streamOutput]);

  useEffect(() => {
    const userSettings: UserSettings = {
      isAutoDetect,
      fromLang: fromLang.language,
      toLang: toLang.language,
    };
    SetSettings(userSettings);
  }, [fromLang, toLang, isAutoDetect]);

  const disposeConversion = useCallback(() => {
    conversionWorkerRef.current?.terminate();
    conversionWorkerRef.current = null;
    const name = conversionOutputNameRef.current;
    conversionOutputNameRef.current = null;
    if (name) void removeOpfsFile(name);
    autoDownloadRef.current = false;
  }, []);

  const downloadOutput = useCallback(
    async (output: OutputDescriptor, to: SupportedLanguage) => {
      try {
        if (output.kind === "opfs") {
          await downloadLargeOutput(output);
        } else {
          const text =
            output.text ??
            (output.blob ? await readBlobText(output.blob) : "");
          DownloadAsFile(
            to,
            "data-tool-output",
            getSettings(to).Prettify(text),
          );
        }

        api.success({
          title: `${to.toUpperCase()} downloaded`,
          description: `Saved as data-tool-output.${to}.`,
          duration: 2.5,
        });
      } catch (downloadError) {
        api.error({
          title: "Couldn't save that file",
          description:
            downloadError instanceof Error
              ? downloadError.message
              : String(downloadError),
          duration: 3,
        });
      }
    },
    [api],
  );

  useEffect(() => {
    if (!sourceFile) {
      setJob(null);
      setConversion(null);
      return;
    }

    let cancelled = false;
    let worker: Worker | null = null;
    const currentSource = sourceFile;
    const currentFrom = activeFromLang.language;
    const jobTo = toLangRef.current;

    disposeConversion();
    setConversion(null);
    setJob({
      ...createStreamingJobState(),
      sourceFile: currentSource,
      from: currentFrom,
      profile: sourceProfile,
    });

    const start = async () => {
      let source: StreamingSource;

      try {
        if (sourceProfile.streamOutput) {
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
            if (message.result.kind !== "parse") return;
            const result = message.result;
            const outputMatches = toLangRef.current === jobTo;
            if (!outputMatches && result.output.name) {
              void removeOpfsFile(result.output.name);
            }
            outputNameRef.current = outputMatches
              ? result.output.name ?? null
              : null;
            activeWorker.terminate();
            if (workerRef.current === activeWorker) workerRef.current = null;
            setJob((previous) => {
              const base =
                previous ?? createStreamingJobState();
              return {
                ...base,
                status: "done",
                progress: previous?.progress ?? null,
                preview: {
                  headers: result.headers,
                  rows: result.preview,
                  rowCount: result.rowCount,
                  partial: false,
                },
                rows: result.rows,
                output: outputMatches ? result.output : null,
                outputFormat: outputMatches ? jobTo : null,
                sourceFile: currentSource,
                from: currentFrom,
                profile: sourceProfile,
                streamingToDisk: result.streamingToDisk,
                error: null,
              };
            });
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
                  sourceFile: currentSource,
                  from: currentFrom,
                  profile: sourceProfile,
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
          from: currentFrom,
          to: jobTo,
          previewRows: PREVIEW_ROWS,
          retainRows: sourceProfile.retainRows,
          outputMode: sourceProfile.streamOutput ? "auto" : "memory",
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
        if (!sourceProfile.streamOutput && source.bytes) {
          try {
            const bytes = source.bytes;
            const sink = createMemorySink(MIME[jobTo]);
            const result = await runPipeline({
              source: {
                size: bytes.byteLength,
                stream: async function* () {
                  yield new Uint8Array(bytes);
                },
              },
              from: currentFrom,
              to: jobTo,
              sink,
              retainRows: true,
              previewRows: PREVIEW_ROWS,
            });
            if (cancelled) return;
            const outputMatches = toLangRef.current === jobTo;
            setJob({
              ...createStreamingJobState(),
              status: "done",
              preview: {
                headers: result.headers,
                rows: result.preview,
                rowCount: result.rowCount,
                partial: false,
              },
              rows: result.rows,
              output: outputMatches ? result.output : null,
              outputFormat: outputMatches ? jobTo : null,
              sourceFile: currentSource,
              from: currentFrom,
              profile: sourceProfile,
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
      disposeConversion();
    };
  }, [
    sourceFile,
    activeFromLang.language,
    sourceProfile.retainRows,
    sourceProfile.streamOutput,
    retry,
    disposeConversion,
  ]);

  const disposeJob = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    const name = outputNameRef.current;
    outputNameRef.current = null;
    if (name) void removeOpfsFile(name);
  }, []);

  const startConversion = useCallback(
    async (autoDownload: boolean) => {
      if (!job || job.status !== "done") return;
      const to = toLangRef.current;

      if (job.output && job.outputFormat === to) {
        if (autoDownload) await downloadOutput(job.output, to);
        return;
      }

      if (
        conversion?.status === "done" &&
        conversion.to === to &&
        conversion.output
      ) {
        if (autoDownload) await downloadOutput(conversion.output, to);
        return;
      }

      if (conversion?.status === "running" && conversion.to === to) {
        if (autoDownload) autoDownloadRef.current = true;
        return;
      }

      disposeConversion();
      setConversion(createConversionState(to));
      autoDownloadRef.current = autoDownload;

      const headers = job.preview?.headers ?? [];
      const worker = spawnStreamingWorker();
      conversionWorkerRef.current = worker;

      worker.onmessage = (event: MessageEvent<StreamingJobResponse>) => {
        const message = event.data;

        if (message.type === "output-started") {
          conversionOutputNameRef.current = message.name;
          return;
        }

        if (message.type === "progress") {
          setConversion((previous) =>
            previous
              ? { ...previous, progress: message.progress }
              : previous,
          );
          return;
        }

        if (message.type === "preview") return;

        if (message.type === "done") {
          if (message.result.kind !== "convert") return;
          const result = message.result;
          if (toLangRef.current !== to) {
            if (result.output.name) void removeOpfsFile(result.output.name);
            worker.terminate();
            if (conversionWorkerRef.current === worker) {
              conversionWorkerRef.current = null;
            }
            return;
          }
          conversionOutputNameRef.current = result.output.name ?? null;
          worker.terminate();
          if (conversionWorkerRef.current === worker) {
            conversionWorkerRef.current = null;
          }
          setConversion((previous) => ({
            status: "done",
            to,
            progress: previous?.progress ?? null,
            output: result.output,
            error: null,
          }));
          if (autoDownloadRef.current) {
            autoDownloadRef.current = false;
            void downloadOutput(result.output, to);
          }
          return;
        }

        if (message.type === "cancelled") {
          const name = conversionOutputNameRef.current;
          conversionOutputNameRef.current = null;
          if (name) void removeOpfsFile(name);
          autoDownloadRef.current = false;
          worker.terminate();
          if (conversionWorkerRef.current === worker) {
            conversionWorkerRef.current = null;
          }
          setConversion((previous) =>
            previous
              ? { ...previous, status: "cancelled", output: null }
              : previous,
          );
          return;
        }

        const failedName = conversionOutputNameRef.current;
        conversionOutputNameRef.current = null;
        if (failedName) void removeOpfsFile(failedName);
        autoDownloadRef.current = false;
        worker.terminate();
        if (conversionWorkerRef.current === worker) {
          conversionWorkerRef.current = null;
        }
        setConversion((previous) =>
          previous
            ? { ...previous, status: "error", error: message.message }
            : {
                status: "error",
                to,
                progress: null,
                output: null,
                error: message.message,
              },
        );
      };

      worker.onerror = (event) => {
        autoDownloadRef.current = false;
        worker.terminate();
        if (conversionWorkerRef.current === worker) {
          conversionWorkerRef.current = null;
        }
        setConversion((previous) =>
          previous
            ? {
                ...previous,
                status: "error",
                error:
                  event.message ||
                  "The conversion worker could not start.",
              }
            : previous,
        );
      };

      worker.onmessageerror = () => {
        autoDownloadRef.current = false;
        worker.terminate();
        if (conversionWorkerRef.current === worker) {
          conversionWorkerRef.current = null;
        }
        setConversion((previous) =>
          previous
            ? {
                ...previous,
                status: "error",
                error: "The conversion worker sent an unreadable message.",
              }
            : previous,
        );
      };

      const request: StreamingJobRequest =
        job.profile.streamOutput && job.sourceFile
          ? {
              type: "convert",
              to,
              headers,
              rowCount: job.preview?.rowCount ?? job.rows.length,
              outputMode: "auto",
              source: { size: job.sourceFile.size, file: job.sourceFile },
              from: job.from,
            }
          : {
              type: "convert",
              to,
              headers,
              rowCount: job.preview?.rowCount ?? job.rows.length,
              outputMode: "memory",
              rows: job.rows,
            };

      worker.postMessage(request);
    },
    [conversion, disposeConversion, downloadOutput, job],
  );

  useEffect(() => {
    if (!job || job.status !== "done" || job.profile.streamOutput) return;
    if (job.output && job.outputFormat === toLang.language) return;
    if (conversion && conversion.to === toLang.language) return;
    void startConversion(false);
  }, [job, conversion, toLang.language, startConversion]);

  const handleDownload = useCallback(async () => {
    if (!job || job.status !== "done") return;
    const to = toLangRef.current;

    if (job.output && job.outputFormat === to) {
      await downloadOutput(job.output, to);
      return;
    }

    if (
      conversion?.status === "done" &&
      conversion.to === to &&
      conversion.output
    ) {
      await downloadOutput(conversion.output, to);
      return;
    }

    await startConversion(true);
  }, [conversion, downloadOutput, job, startConversion]);

  const handleCancel = useCallback(() => {
    if (job?.status === "running") {
      selectionRef.current += 1;
      disposeJob();
      disposeConversion();
      setConversion(null);
      setJob((previous) =>
        previous ? { ...previous, status: "cancelled" } : previous,
      );
      return;
    }

    if (conversion?.status === "running") {
      disposeConversion();
      setConversion((previous) =>
        previous
          ? { ...previous, status: "cancelled", output: null }
          : previous,
      );
    }
  }, [conversion?.status, disposeConversion, disposeJob, job?.status]);

  const handleRetryParse = useCallback(() => {
    setRetry((count) => count + 1);
  }, []);

  const handleRetryConversion = useCallback(() => {
    void startConversion(false);
  }, [startConversion]);

  const resetSource = useCallback(() => {
    selectionRef.current += 1;
    disposeJob();
    disposeConversion();
    setConversion(null);
    setJob(null);
    setLargeSourceFile(null);
    setActiveSampleKey(undefined);
  }, [disposeConversion, disposeJob]);

  const handleValueChange = useCallback(
    (nextValue: string) => {
      resetSource();
      setFileName(null);

      // A very large paste is moved straight into the streaming path instead
      // of asking the textarea to render tens of megabytes of text.
      if (getSourceProfile(nextValue.length).streamOutput) {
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
      const next = getSettings(language);
      toLangRef.current = next.language;
      setToLang(next);
      disposeConversion();
      setConversion(null);
      setJob((previous) => {
        if (!previous) return previous;
        if (previous.output && previous.outputFormat !== next.language) {
          if (previous.output.name) void removeOpfsFile(previous.output.name);
          return { ...previous, output: null, outputFormat: null };
        }
        return previous;
      });
    },
    [disposeConversion],
  );

  const handleAutoDetectChange = useCallback(
    (enabled: boolean) => {
      setIsAutoDetect(enabled);
      if (enabled && streamedSourceFile) {
        const selection = ++selectionRef.current;
        void detectFileFormat(streamedSourceFile)
          .then((format) => {
            if (selection === selectionRef.current) {
              setFromLang(getSettings(format));
            }
          })
          .catch(() => undefined);
      }
    },
    [streamedSourceFile],
  );

  const handleSelectSample = useCallback(
    (sample: SampleData) => {
      resetSource();
      setValue(sample.value);
      setFromLang(getSettings(sample.from));
      toLangRef.current = sample.to;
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

      if (getSourceProfile(file.size).streamOutput) {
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

  const activeOutput = useMemo(() => {
    if (
      job?.status === "done" &&
      job.output &&
      job.outputFormat === toLang.language
    ) {
      return job.output;
    }
    if (conversion?.status === "done" && conversion.to === toLang.language) {
      return conversion.output;
    }
    return null;
  }, [conversion, job, toLang.language]);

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
            fileCard={
              sourceProfile.streamOutput && streamedSourceFile
                ? { name: streamedSourceFile.name, size: streamedSourceFile.size }
                : null
            }
          />

          <div className="converter__flow" aria-hidden="true">
            <ArrowRightIcon width={18} height={18} />
          </div>

          <OutputPanel
            job={job}
            conversion={conversion}
            activeOutput={activeOutput}
            streamOutput={sourceProfile.streamOutput}
            isPending={isPending}
            hasInput={hasInput}
            toLang={toLang}
            onFormatChange={handleOutputFormatChange}
            onSelectSample={handleSelectSample}
            api={api}
            onDownload={handleDownload}
            onCancel={handleCancel}
            onRetryParse={handleRetryParse}
            onRetryConversion={handleRetryConversion}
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
