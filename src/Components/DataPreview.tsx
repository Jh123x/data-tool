import { useMemo, type ReactNode } from "react";
import type { Data, SupportedLanguage } from "./types";

const PREVIEW_ROWS = 5;
const PREVIEW_COLUMNS = 6;

interface DataPreviewProps {
  data: Data;
  format: SupportedLanguage;
}

const formatHeader = (key: string): string =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const isIdColumn = (key: string): boolean => /(^id$|_id$|Id$|ID$)/.test(key);

const isNameColumn = (key: string): boolean => /^(name|full name|full_name|title)$/i.test(key);

const isWideColumn = (key: string): boolean =>
  /(company|organization|org|client|customer|vendor|account|email|description)/i.test(
    key,
  );

const isPlaceColumn = (key: string): boolean =>
  /(city|location|country|region|address)/i.test(key);

const isPillColumn = (key: string): boolean =>
  /(status|plan|role|type|stage|tier|state)/i.test(key);

const pillTone = (value: string): string => {
  const normalized = value.toLowerCase();
  if (/(paid|active|complete|done|approved|success|online|pro)/.test(normalized)) {
    return "green";
  }
  if (/(pending|review|trial|progress|team|waiting|scheduled)/.test(normalized)) {
    return "amber";
  }
  if (/(overdue|failed|blocked|cancel|error|declined)/.test(normalized)) {
    return "red";
  }
  if (/(free|draft|inactive|paused|archived)/.test(normalized)) {
    return "grey";
  }
  return "indigo";
};

const stringifyValue = (value: unknown): string => {
  if (typeof value === "object" && value !== null) {
    try {
      return JSON.stringify(value);
    } catch {
      return "[object]";
    }
  }
  return String(value);
};

const renderValue = (value: unknown, column: string): ReactNode => {
  if (value === null || value === undefined || value === "") {
    return <span className="cell-empty">—</span>;
  }

  if (isPillColumn(column) && typeof value === "string" && value.length <= 16) {
    return (
      <span className={`value-pill value-pill--${pillTone(value)}`}>{value}</span>
    );
  }

  if (typeof value === "number") {
    return <span className="cell-number">{value.toLocaleString()}</span>;
  }

  if (typeof value === "boolean") {
    return <span className="cell-number">{String(value)}</span>;
  }

  const text = stringifyValue(value);
  return <span title={text.length > 32 ? text : undefined}>{text}</span>;
};

export const DataPreview = ({ data, format }: DataPreviewProps) => {
  const columns = useMemo(() => {
    const seen = new Set<string>();
    for (const row of data.slice(0, 50)) {
      for (const key of Object.keys(row)) seen.add(key);
    }
    return Array.from(seen);
  }, [data]);

  const visibleColumns = columns.slice(0, PREVIEW_COLUMNS);
  const hiddenColumns = columns.length - visibleColumns.length;
  const visibleRows = data.slice(0, PREVIEW_ROWS);

  if (visibleColumns.length === 0) {
    return (
      <div className="preview preview--empty">
        <p>We parsed the data, but couldn&apos;t find any columns to preview.</p>
      </div>
    );
  }

  return (
    <div className="preview">
      <div className="preview__scroll">
        <table className="preview-table">
          <caption className="visually-hidden">
            Preview of the converted data
          </caption>
          <thead>
            <tr>
              {visibleColumns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className={[
                    isIdColumn(column) ? "is-id" : "",
                    isNameColumn(column) ? "is-name" : "",
                    isWideColumn(column) ? "is-wide" : "",
                    isPlaceColumn(column) ? "is-place" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  title={column}
                >
                  {formatHeader(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {visibleColumns.map((column) => {
                  const numeric =
                    typeof row[column] === "number" ||
                    typeof row[column] === "boolean";
                  return (
                    <td
                      key={column}
                      className={[
                        isIdColumn(column) ? "is-id" : "",
                        isNameColumn(column) ? "is-name" : "",
                        isWideColumn(column) ? "is-wide" : "",
                        isPlaceColumn(column) ? "is-place" : "",
                        numeric ? "is-number" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      title={
                        typeof row[column] === "string"
                          ? row[column]
                          : undefined
                      }
                    >
                      {renderValue(row[column], column)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="preview__foot">
        <span>
          Showing <b>{visibleRows.length}</b> of{" "}
          <b>{data.length.toLocaleString()}</b> rows ·{" "}
          {columns.length.toLocaleString()}{" "}
          {columns.length === 1 ? "column" : "columns"}
          {hiddenColumns > 0 ? ` · +${hiddenColumns} more` : ""}
        </span>
        <span>
          {format.toUpperCase()} · UTF-8
        </span>
        {columns.length > 4 && (
          <span className="preview__hint" aria-hidden="true">
            Swipe to see all columns →
          </span>
        )}
      </div>
    </div>
  );
};

export default DataPreview;
