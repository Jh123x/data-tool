import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfigProvider, notification } from "antd";
import { debounce } from "lodash";
import { warmTheme } from "./theme";
import { GetSettings, SetSettings } from "./Logic/storage";
import type { UserSettings } from "./Logic/user_settings";
import { getSettings } from "./Logic/resolver";
import { detectFormat } from "./Logic/auto_detect_format";
import type { Settings } from "./Logic/types";
import type { Data, Result, SupportedLanguage } from "./Components/types";
import { spawnParserWorker } from "./Logic/worker";
import useDebounce from "./Logic/useDebounce";
import type { MessageData } from "./Worker/types";
import type { SampleData } from "./Logic/samples";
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
  const [api, contextHolder] = notification.useNotification();

  const isAwaitingParse =
    isParsing || (value.trim().length > 0 && value !== debouncedValue);

  const activeFromLang = useMemo(() => {
    if (!isAutoDetect || debouncedValue.length === 0) return fromLang;
    return detectFormat(debouncedValue);
  }, [isAutoDetect, debouncedValue, fromLang]);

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
    if (!isAutoDetect || debouncedValue.length === 0) return;
    setFromLang(detectFormat(debouncedValue));
  }, [isAutoDetect, debouncedValue]);

  useEffect(() => {
    const userSettings: UserSettings = {
      isAutoDetect,
      fromLang: fromLang.language,
      toLang: toLang.language,
    };
    SetSettings(userSettings);
  }, [fromLang, toLang, isAutoDetect]);

  useEffect(() => {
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
  }, [activeFromLang, debouncedValue, notifyUser]);

  const handleValueChange = useCallback((nextValue: string) => {
    setValue(nextValue);
    setFileName(null);
    setActiveSampleKey(undefined);
    if (nextValue.trim().length === 0) {
      setIR([]);
      setIsParsing(false);
    }
    setError(null);
  }, []);

  const handleClear = useCallback(() => {
    setValue("");
    setIR([]);
    setError(null);
    setIsParsing(false);
    setFileName(null);
    setActiveSampleKey(undefined);
  }, []);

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

  const handleSelectSample = useCallback((sample: SampleData) => {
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
  }, []);

  const handleFileLoaded = useCallback((text: string, name: string) => {
    setValue(text);
    setFileName(name);
    setActiveSampleKey(undefined);
    setIsAutoDetect(true);
    setError(null);
    setIR([]);

    const extension = name.split(".").pop()?.toLowerCase();
    if (extension === "json" || extension === "csv" || extension === "tsv") {
      setFromLang(getSettings(extension));
    }
  }, []);

  const handleFileError = useCallback(
    (message: string) => {
      api.error({
        title: "File not loaded",
        description: message,
        duration: 3,
      });
    },
    [api],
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
            onAutoDetectChange={setIsAutoDetect}
            onClear={handleClear}
            onFileLoaded={handleFileLoaded}
            onNotifyError={handleFileError}
            fileName={fileName}
          />

          <div className="converter__flow" aria-hidden="true">
            <ArrowRightIcon width={18} height={18} />
          </div>

          <OutputPanel
            data={ir}
            error={error}
            isParsing={isAwaitingParse}
            hasInput={value.trim().length > 0}
            toLang={toLang}
            onFormatChange={handleOutputFormatChange}
            onSelectSample={handleSelectSample}
            api={api}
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
