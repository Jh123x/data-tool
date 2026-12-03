import { useEffect, useState } from "react";
import { Button } from "antd";
import type { NotificationInstance } from "antd/es/notification/interface";
import type { Settings } from "../Logic/types";
import type { Data, SupportedLanguage } from "./types";
import type { SampleData } from "../Logic/samples";
import type { ResultData } from "../Worker/types";
import { spawnResultWorker } from "../Logic/worker";
import DownloadAsFile from "../Logic/download";
import { copyText } from "../Logic/clipboard";
import { DataPreview } from "./DataPreview";
import { Loading } from "./Loading";
import { FormattedCode } from "./FormattedCode";
import { FormatPicker } from "./FormatPicker";
import { SampleChips } from "./SampleChips";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CodeIcon,
  CopyIcon,
  DownloadIcon,
  TableIcon,
  WarningIcon,
} from "./Icons";

interface OutputPanelProps {
  data: Data;
  error: string | null;
  isParsing: boolean;
  hasInput: boolean;
  toLang: Settings;
  onFormatChange: (language: SupportedLanguage) => void;
  onSelectSample: (sample: SampleData) => void;
  api: NotificationInstance;
}

export const OutputPanel = ({
  data,
  error,
  isParsing,
  hasInput,
  toLang,
  onFormatChange,
  onSelectSample,
  api,
}: OutputPanelProps) => {
  const [result, setResult] = useState<string | null>(null);
  const [resultLang, setResultLang] = useState<SupportedLanguage | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    if (data.length === 0) {
      setResult(null);
      setResultLang(null);
      setIsConverting(false);
      return;
    }

    setIsConverting(true);

    let cancelled = false;
    let settled = false;
    let worker: Worker | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const finish = (text: string) => {
      if (settled || cancelled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();
      setResult(text);
      setResultLang(toLang.language);
      setIsConverting(false);
    };

    const convertOnMainThread = () => {
      try {
        finish(toLang.Prettify(toLang.toType(data)));
      } catch {
        finish("");
      }
    };

    try {
      worker = spawnResultWorker();
      worker.onmessage = (event: MessageEvent<string>) => {
        if (cancelled) return;
        finish(toLang.Prettify(event.data));
      };
      worker.onerror = convertOnMainThread;
      worker.onmessageerror = convertOnMainThread;
      timeout = setTimeout(convertOnMainThread, 6000);
      worker.postMessage({
        toType: toLang.language,
        data,
      } as ResultData);
    } catch {
      convertOnMainThread();
    }

    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
      worker?.terminate();
    };
  }, [data, toLang]);

  useEffect(() => {
    if (data.length === 0) setShowCode(false);
  }, [data]);

  const formatted = resultLang === toLang.language ? result ?? "" : "";
  const ready = formatted.length > 0 && !isConverting;
  const formatLabel = toLang.language.toUpperCase();
  const converting = isConverting && data.length > 0;

  const handleCopy = async () => {
    if (!formatted) return;
    const copied = await copyText(formatted);
    if (copied) {
      api.success({
        title: `Copied as ${formatLabel}`,
        description: "The formatted output is on your clipboard.",
        duration: 2.5,
      });
    } else {
      api.error({
        title: "Couldn't copy automatically",
        description: "Open the formatted view and copy the text manually.",
        duration: 3,
      });
    }
  };

  const handleDownload = () => {
    if (!formatted) return;
    DownloadAsFile(toLang.language, "data-tool-output", formatted);
    api.success({
      title: `${formatLabel} downloaded`,
      description: `Saved as data-tool-output.${toLang.language}.`,
      duration: 2.5,
    });
  };

  return (
    <section
      className="converter__pane converter__pane--output"
      aria-labelledby="output-heading"
      aria-busy={converting || isParsing}
    >
      <div className="pane-head">
        <span className="step-badge" aria-hidden="true">
          2
        </span>
        <h2 className="pane-head__title" id="output-heading">
          Choose your output
        </h2>
        <div className="pane-head__meta pane-head__meta--formats">
          <FormatPicker
            value={toLang.language}
            onChange={onFormatChange}
            label="Output format"
          />
        </div>
      </div>

      {error && !isParsing ? (
        <div className="output-state output-state--error" role="alert">
          <div className="output-state__icon output-state__icon--error">
            <WarningIcon width={22} height={22} />
          </div>
          <h3>We couldn&apos;t read that yet</h3>
          <p className="output-state__message">{error}</p>
          <p className="output-state__hint">
            Check the syntax, or switch the input format on the left.
          </p>
        </div>
      ) : isParsing && data.length === 0 ? (
        <div
          className="output-state output-state--loading"
          role="status"
          aria-live="polite"
        >
          <Loading message="Reading your data…" />
          <p>Parsing locally — nothing is uploaded.</p>
        </div>
      ) : data.length === 0 ? (
        <div className="output-state">
          <div className="output-state__icon">
            <TableIcon width={22} height={22} />
          </div>
          <h3>
            {hasInput ? "No rows to preview yet" : "Your converted table lands here"}
          </h3>
          <p>
            {hasInput
              ? "Check that your input includes at least one record — and a header row for CSV or TSV. Or start with a sample."
              : "Paste data on the left, or start with a sample. The preview updates as you type."}
          </p>
          <SampleChips onSelect={onSelectSample} showMeta compact />
        </div>
      ) : (
        <>
          <span className="visually-hidden" role="status">
            {converting
              ? "Converting your data"
              : ready
                ? `Converted ${data.length} rows to ${formatLabel}`
                : ""}
          </span>
          <DataPreview data={data} format={toLang.language} />

          <div className="output-actions">
            <Button
              type="primary"
              size="large"
              className="action-primary"
              icon={<CopyIcon width={14} height={14} />}
              onClick={() => void handleCopy()}
              disabled={!ready}
              loading={converting && !formatted}
            >
              Copy {formatLabel}
            </Button>
            <Button
              size="large"
              icon={<DownloadIcon width={14} height={14} />}
              onClick={handleDownload}
              disabled={!ready}
            >
              Download
            </Button>
            <button
              type="button"
              className="output-actions__code"
              onClick={() => setShowCode((open) => !open)}
              aria-expanded={showCode}
              disabled={!ready}
            >
              <CodeIcon width={13} height={13} />
              Formatted view
              {showCode ? (
                <ChevronUpIcon width={12} height={12} />
              ) : (
                <ChevronDownIcon width={12} height={12} />
              )}
            </button>
          </div>

          {showCode && formatted.length > 0 && (
            <FormattedCode
              results={formatted}
              language={toLang.language}
              onCopy={() => void handleCopy()}
            />
          )}
        </>
      )}
    </section>
  );
};

export default OutputPanel;
