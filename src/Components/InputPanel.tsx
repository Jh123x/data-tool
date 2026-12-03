import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Switch } from "antd";
import type { Settings } from "../Logic/types";
import type { SupportedLanguage } from "./types";
import { FormatPicker } from "./FormatPicker";
import {
  CheckIcon,
  FileIcon,
  UploadIcon,
} from "./Icons";

const MAX_GUTTER_LINES = 500;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

interface InputPanelProps {
  value: string;
  onChange: (value: string) => void;
  fromLang: Settings;
  onFormatChange: (language: SupportedLanguage) => void;
  isAutoDetect: boolean;
  onAutoDetectChange: (enabled: boolean) => void;
  onClear: () => void;
  onFileLoaded: (text: string, fileName: string) => void;
  onNotifyError: (message: string) => void;
  fileName?: string | null;
}

export const InputPanel = ({
  value,
  onChange,
  fromLang,
  onFormatChange,
  isAutoDetect,
  onAutoDetectChange,
  onClear,
  onFileLoaded,
  onNotifyError,
  fileName,
}: InputPanelProps) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const lineCount = useMemo(() => {
    if (value.length === 0) return 1;
    let count = 1;
    for (let index = 0; index < value.length; index += 1) {
      if (value.charCodeAt(index) === 10) count += 1;
    }
    return count;
  }, [value]);

  const showGutter = lineCount <= MAX_GUTTER_LINES;
  const displayName = fileName ?? `input.${fromLang.language}`;

  const handleScroll = () => {
    if (!textareaRef.current || !gutterRef.current) return;
    gutterRef.current.scrollTop = textareaRef.current.scrollTop;
  };

  const acceptFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      onNotifyError("That file is larger than 10 MB. Try a smaller export.");
      return;
    }
    try {
      const text = await file.text();
      if (text.trim().length === 0) {
        onNotifyError("That file looks empty. Try another one.");
        return;
      }
      onFileLoaded(text, file.name);
    } catch {
      onNotifyError("We couldn't read that file. Try pasting the contents instead.");
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void acceptFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    void acceptFile(event.dataTransfer.files?.[0]);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  };

  return (
    <section className="converter__pane converter__pane--input" aria-labelledby="input-heading">
      <div className="pane-head">
        <span className="step-badge" aria-hidden="true">
          1
        </span>
        <h2 className="pane-head__title" id="input-heading">
          Paste your data
        </h2>
        <div className="pane-head__meta">
          {value.length > 0 ? (
            <span
              className={`status-badge${isAutoDetect ? " status-badge--mint" : " status-badge--neutral"}`}
            >
              <CheckIcon width={10} height={10} />
              {fromLang.language.toUpperCase()}{" "}
              {isAutoDetect ? "detected" : "selected"}
            </span>
          ) : (
            <span className="status-badge status-badge--muted">Waiting for data</span>
          )}
        </div>
      </div>

      <div
        className={`editor${isDragging ? " is-dragging" : ""}`}
        onDragEnter={handleDragEnter}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="editor__toolbar">
          <span className="editor__file">
            <FileIcon width={12} height={12} />
            <span title={displayName}>{displayName}</span>
          </span>

          <div className="editor__toolbar-right">
            <FormatPicker
              size="sm"
              label="Input format"
              value={fromLang.language}
              onChange={onFormatChange}
            />
            <label className="auto-toggle">
              <Switch
                size="small"
                checked={isAutoDetect}
                onChange={onAutoDetectChange}
                aria-label="Auto-detect input format"
              />
              <span>Auto-detect</span>
            </label>
            <button
              type="button"
              className="text-button text-button--muted"
              onClick={() => {
                onClear();
                textareaRef.current?.focus();
              }}
              disabled={value.length === 0}
            >
              Clear
            </button>
          </div>
        </div>

        <div className={`editor__body${showGutter ? "" : " editor__body--no-gutter"}`}>
          {showGutter && (
            <div className="editor__gutter" ref={gutterRef} aria-hidden="true">
              {Array.from({ length: lineCount }, (_, index) => (
                <span key={index}>{index + 1}</span>
              ))}
            </div>
          )}
          <textarea
            ref={textareaRef}
            className="editor__input"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onScroll={handleScroll}
            placeholder={"Paste JSON, CSV, or TSV here…\n\nOr drop a file anywhere in this box."}
            aria-label="Data input"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            wrap="off"
          />
          {isDragging && (
            <div className="editor__drop">
              <UploadIcon width={22} height={22} />
              <strong>Drop to load your file</strong>
              <span>JSON, CSV, or TSV · up to 10 MB</span>
            </div>
          )}
        </div>

        <div className="editor__footer">
          <button
            type="button"
            className="editor__upload"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadIcon width={13} height={13} />
            Upload a file
          </button>
          <span className="editor__stats">
            {lineCount.toLocaleString()} {lineCount === 1 ? "line" : "lines"} ·{" "}
            {value.length.toLocaleString()} chars
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/tab-separated-values,text/plain"
          className="visually-hidden"
          onChange={handleFileChange}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>
    </section>
  );
};

export default InputPanel;
