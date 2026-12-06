import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfigProvider, notification } from "antd";
import { debounce } from "lodash";
import { warmTheme } from "./theme";
import { GetSettings, SetSettings } from "./Logic/storage";
import type { UserSettings } from "./Logic/user_settings";
import { getSettings } from "./Logic/resolver";
import { detectFormat } from "./Logic/auto_detect_format";
import type { Settings } from "./Logic/types";
import { SupportedLanguage } from "./Components/types";
import type { Data, Result } from "./Components/types";
import { spawnParserWorker } from "./Logic/worker";
import { spawnLargeFileWorker } from "./Logic/largeFileWorker";
import { removeOpfsFile } from "./Logic/download";
import useDebounce from "./Logic/useDebounce";
import type { MessageData } from "./Worker/types";
import type { SampleData } from "./Logic/samples";
import {
  LARGE_FILE_PREVIEW_ROWS,
  LARGE_FILE_THRESHOLD,
  detectFileFormat,
  formatFromFileName,
} from "./Logic/largeFile";
import type { LargeJobState } from "./Logic/streaming/job";
import { createLargeJobState } from "./Logic/streaming/job";
import type {
  LargeJobRequest,
  LargeJobResponse,
} from "./Logic/streaming/protocol";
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
  const [ir, setIR] = useState<Data>([]);
  const [error, setError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [activeSampleKey, setActiveSampleKey] = useState<string | undefined>();
  const [largeFile, setLargeFile] = useState<File | null>(null);
  const [largeJob, setLargeJob] = useState<LargeJobState | null>(null);
  const [largeRetry, setLargeRetry] = useState(0);
  const largeWorkerRef = useRef<Worker | null>(null);
  const largeOutputNameRef = useRef<string | null>(null);
  const fileSelectionRef = useRef(0);
  const [api, contextHolder] = notification.useNotification();

  const isLargeMode = largeFile !== null;

  const isAwaitingParse =
    !isLargeMode &&
    (isParsing || (value.trim().length > 0 && value !== debouncedValue));

  const activeFromLang = useMemo(() => {
    if (isLargeMode) return fromLang;
    if (!isAutoDetect || debouncedValue.length === 0) return fromLang;
    return detectFormat(debouncedValue);
  }, [isAutoDetect, debouncedValue, fromLang, isLargeMode]);

  const notifyUser = useMemo(
    () =>
      debounce((errMsg: string) => {
        api.error({
          title: "Couldn't parse that",
          description: errMsg,
          duration: 3,
        });
      }, 250),
    [api],
  );

  useEffect(() => () => notifyUser.cancel(), [notifyUser]);

  useEffect(() => {
    if (isLargeMode || !isAutoDetect || debouncedValue.length === 0) return;
    setFromLang(detectFormat(debouncedValue));
  }, [isAutoDetect, debouncedValue, isLargeMode]);

  useEffect(() => {
    const userSettings: UserSettings = {
      isAutoDetect,
      fromLang: fromLang.language,
      toLang: toLang.language,
    };
    SetSettings(userSettings);
  }, [fromLang, toLang, isAutoDetect]);

  useEffect(() => {
    if (isLargeMode) {
      setIR([]);
      setError(null);
      setIsParsing(false);
      return;
    }

    notifyUser.cancel();

    if (debouncedValue.trim().length === 0) {
      setIR([]);
      setError(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    setError(null);

    let cancelled = false;
    let settled = false;
    let worker: Worker | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const finish = (nextIR: Data, errMsg: string) => {
      if (settled || cancelled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();

      if (errMsg.length > 0) {
        setIR([]);
        setError(errMsg);
        notifyUser(errMsg);
      } else {
        setIR(Array.isArray(nextIR) ? nextIR : []);
        setError(null);
      }
      setIsParsing(false);
    };

    // If a worker is blocked (CSP, unsupported browser, asset issue) or takes
    // too long, parse on the main thread so the preview still updates.
    const parseOnMainThread = () => {
      if (settled || cancelled) return;
      try {
        const [nextIR, errMsg] = activeFromLang.fromType(debouncedValue) as Result;
        finish(nextIR, errMsg ? String(errMsg) : "");
      } catch (err) {
        finish([], String(err));
      }
    };

    try {
      worker = spawnParserWorker();
      worker.onmessage = (event: MessageEvent) => {
        const [nextIR, errMsg] = (event.data ?? [[], ""]) as Result;
        finish(nextIR, errMsg ? String(errMsg) : "");
      };
      worker.onerror = () => parseOnMainThread();
      worker.onmessageerror = () => parseOnMainThread();
      timeout = setTimeout(parseOnMainThread, 6000);
      worker.postMessage({
        fromType: activeFromLang.language,
        data: debouncedValue,
      } as MessageData);
    } catch {
      parseOnMainThread();
    }

    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();
    };
  }, [activeFromLang, debouncedValue, notifyUser, isLargeMode]);

  // Large files never enter the textarea or the normal parser: a dedicated
  // worker streams the File, converts it, and writes the result to disk.
  useEffect(() => {
    if (!largeFile) return;

    let cancelled = false;
    const worker = spawnLargeFileWorker();
    largeWorkerRef.current = worker;
    setLargeJob(createLargeJobState());

    worker.onmessage = (event: MessageEvent<LargeJobResponse>) => {
      if (cancelled) return;
      const message = event.data;

      if (message.type === "output-started") {
        largeOutputNameRef.current = message.name;
        return;
      }

      if (message.type === "progress") {
        setLargeJob((previous) =>
          previous ? { ...previous, progress: message.progress } : previous,
        );
        return;
      }

      if (message.type === "preview") {
        setLargeJob((previous) =>
          previous ? { ...previous, preview: message.preview } : previous,
        );
        return;
      }

      if (message.type === "done") {
        largeOutputNameRef.current = message.result.output.name ?? null;
        worker.terminate();
        if (largeWorkerRef.current === worker) {
          largeWorkerRef.current = null;
        }
        setLargeJob((previous) => ({
          status: "done",
          progress: previous?.progress ?? null,
          preview: {
            headers: message.result.headers,
            rows: message.result.preview,
            rowCount: message.result.rowCount,
            partial: false,
          },
          output: message.result.output,
          streamingToDisk: message.result.streamingToDisk,
          error: null,
        }));
        return;
      }

      if (message.type === "cancelled") {
        const name = largeOutputNameRef.current;
        largeOutputNameRef.current = null;
        if (name) void removeOpfsFile(name);
        worker.terminate();
        if (largeWorkerRef.current === worker) {
          largeWorkerRef.current = null;
        }
        setLargeJob((previous) =>
          previous ? { ...previous, status: "cancelled" } : previous,
        );
        return;
      }

      const failedName = largeOutputNameRef.current;
      largeOutputNameRef.current = null;
      if (failedName) void removeOpfsFile(failedName);
      worker.terminate();
      if (largeWorkerRef.current === worker) {
        largeWorkerRef.current = null;
      }
      setLargeJob((previous) =>
        previous
          ? { ...previous, status: "error", error: message.message }
          : { ...createLargeJobState(), status: "error", error: message.message },
      );
    };

    worker.onerror = (event) => {
      if (cancelled) return;
      const failedName = largeOutputNameRef.current;
      largeOutputNameRef.current = null;
      if (failedName) void removeOpfsFile(failedName);
      worker.terminate();
      if (largeWorkerRef.current === worker) {
        largeWorkerRef.current = null;
      }
      setLargeJob((previous) =>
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

    worker.onmessageerror = () => {
      if (cancelled) return;
      const failedName = largeOutputNameRef.current;
      largeOutputNameRef.current = null;
      if (failedName) void removeOpfsFile(failedName);
      worker.terminate();
      if (largeWorkerRef.current === worker) {
        largeWorkerRef.current = null;
      }
      setLargeJob((previous) =>
        previous
          ? {
              ...previous,
              status: "error",
              error: "The streaming worker sent an unreadable message.",
            }
          : previous,
      );
    };

    worker.postMessage({
      type: "start",
      file: largeFile,
      from: fromLang.language,
      to: toLang.language,
      previewRows: LARGE_FILE_PREVIEW_ROWS,
    } as LargeJobRequest);

    return () => {
      cancelled = true;
      worker.terminate();
      if (largeWorkerRef.current === worker) {
        largeWorkerRef.current = null;
      }
      const name = largeOutputNameRef.current;
      if (name) {
        largeOutputNameRef.current = null;
        void removeOpfsFile(name);
      }
    };
  }, [largeFile, fromLang.language, toLang.language, largeRetry]);

  const stopLargeJob = useCallback(() => {
    largeWorkerRef.current?.terminate();
    largeWorkerRef.current = null;
    const name = largeOutputNameRef.current;
    largeOutputNameRef.current = null;
    if (name) void removeOpfsFile(name);
    setLargeJob((previous) =>
      previous ? { ...previous, status: "cancelled" } : previous,
    );
  }, []);

  const handleLargeCancel = useCallback(() => {
    fileSelectionRef.current += 1;
    stopLargeJob();
  }, [stopLargeJob]);

  const handleLargeRetry = useCallback(() => {
    setLargeRetry((count) => count + 1);
  }, []);

  const clearLarge = useCallback(() => {
    fileSelectionRef.current += 1;
    stopLargeJob();
    setLargeFile(null);
    setLargeJob(null);
  }, [stopLargeJob]);

  const handleValueChange = useCallback(
    (nextValue: string) => {
      clearLarge();

      // A very large paste is moved straight into the streaming path instead
      // of asking the textarea to render tens of megabytes of text.
      if (nextValue.length > LARGE_FILE_THRESHOLD) {
        const format = isAutoDetect
          ? detectFormat(nextValue).language
          : fromLang.language;
        try {
          const file = new File([nextValue], `pasted.${format}`, {
            type: "text/plain",
          });
          setValue("");
          setFileName(file.name);
          setActiveSampleKey(undefined);
          setError(null);
          setIR([]);
          setIsParsing(false);
          setFromLang(getSettings(format));
          setLargeFile(file);
          return;
        } catch {
          // Fall through to the normal editor if the browser cannot create a
          // Blob for the pasted text.
        }
      }

      setValue(nextValue);
      setFileName(null);
      setActiveSampleKey(undefined);
      if (nextValue.trim().length === 0) {
        setIR([]);
        setIsParsing(false);
      }
      setError(null);
    },
    [clearLarge, fromLang.language, isAutoDetect],
  );

  const handleClear = useCallback(() => {
    clearLarge();
    setValue("");
    setIR([]);
    setError(null);
    setIsParsing(false);
    setFileName(null);
    setActiveSampleKey(undefined);
  }, [clearLarge]);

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
      if (enabled && largeFile) {
        const selection = ++fileSelectionRef.current;
        void detectFileFormat(largeFile)
          .then((format) => {
            if (selection === fileSelectionRef.current) {
              setFromLang(getSettings(format));
            }
          })
          .catch(() => undefined);
      }
    },
    [largeFile],
  );

  const handleSelectSample = useCallback(
    (sample: SampleData) => {
      clearLarge();
      setValue(sample.value);
      setFromLang(getSettings(sample.from));
      setToLang(getSettings(sample.to));
      setIsAutoDetect(true);
      setFileName(`${sample.key}.${sample.from}`);
      setActiveSampleKey(sample.key);
      setError(null);
      setIR([]);

      if (
        typeof window !== "undefined" &&
        window.matchMedia?.("(max-width: 980px)")?.matches
      ) {
        const converter = document.getElementById("converter");
        converter?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      }
    },
    [clearLarge],
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const selection = ++fileSelectionRef.current;
      setError(null);
      setIR([]);
      setIsParsing(false);
      setActiveSampleKey(undefined);
      setFileName(file.name);
      setValue("");
      stopLargeJob();
      setLargeFile(null);
      setLargeJob(null);

      if (file.size > LARGE_FILE_THRESHOLD) {
        let format: SupportedLanguage =
          formatFromFileName(file.name) ?? SupportedLanguage.csv;
        try {
          format = await detectFileFormat(file);
        } catch {
          // Fall back to the extension/default when sniffing fails.
        }
        if (selection !== fileSelectionRef.current) return;

        setIsAutoDetect(true);
        setFromLang(getSettings(format));
        setLargeFile(file);
        return;
      }

      try {
        const text = await file.text();
        if (selection !== fileSelectionRef.current) return;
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
    [api, stopLargeJob],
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
              largeFile
                ? { name: largeFile.name, size: largeFile.size }
                : null
            }
          />

          <div className="converter__flow" aria-hidden="true">
            <ArrowRightIcon width={18} height={18} />
          </div>

          <OutputPanel
            data={ir}
            error={error}
            isParsing={isAwaitingParse}
            hasInput={isLargeMode || value.trim().length > 0}
            toLang={toLang}
            onFormatChange={handleOutputFormatChange}
            onSelectSample={handleSelectSample}
            api={api}
            largeJob={largeJob}
            onCancelLarge={handleLargeCancel}
            onRetryLarge={handleLargeRetry}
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
