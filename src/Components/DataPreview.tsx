import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Data, SupportedLanguage } from "./types";

const DEFAULT_PAGE_SIZE = 5;
const PAGE_SIZE_OPTIONS = [5, 10, 25] as const;
const PREVIEW_COLUMNS = 6;
const MAX_CELL_CHARS = 500;

const truncateCell = (text: string): string =>
  text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}…` : text;

interface DataPreviewProps {
  data: Data;
  format: SupportedLanguage;
  /** Total rows in the source when `data` is only a preview window. */
  totalRows?: number;
  /** Explicit columns, useful when a preview row lacks later JSON keys. */
  columns?: readonly string[];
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
      return truncateCell(JSON.stringify(value));
    } catch {
      return "[object]";
    }
  }
  return truncateCell(String(value));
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

export const DataPreview = ({
  data,
  format,
  totalRows,
  columns: columnsOverride,
}: DataPreviewProps) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const derivedColumns = useMemo(() => {
    const seen = new Set<string>();
    for (const row of data.slice(0, 50)) {
      for (const key of Object.keys(row)) seen.add(key);
    }
    return Array.from(seen);
  }, [data]);

  const columns = columnsOverride ?? derivedColumns;
  const rowCount = totalRows ?? data.length;
  const visibleColumns = columns.slice(0, PREVIEW_COLUMNS);
  const hiddenColumns = columns.length - visibleColumns.length;
  const totalPages = Math.max(1, Math.ceil(data.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const visibleRows = data.slice(startIndex, startIndex + pageSize);
  const firstRow = data.length === 0 ? 0 : startIndex + 1;
  const lastRow = Math.min(startIndex + pageSize, data.length);
  const showPager = data.length > DEFAULT_PAGE_SIZE;
  const isPreviewWindow = rowCount > data.length;

  useEffect(() => {
    setPage(1);
  }, [data]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handlePageSizeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setPageSize(Number(event.target.value));
    setPage(1);
  };

  const goToPage = (nextPage: number) => {
    setPage(Math.min(Math.max(nextPage, 1), totalPages));
  };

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
        <table className="preview-table" id="preview-table">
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
                          ? truncateCell(row[column] as string)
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
          Showing <b>{firstRow.toLocaleString()}–{lastRow.toLocaleString()}</b>{" "}
          of <b>{rowCount.toLocaleString()}</b> rows ·{" "}
          {columns.length.toLocaleString()}{" "}
          {columns.length === 1 ? "column" : "columns"}
          {hiddenColumns > 0 ? ` · +${hiddenColumns} more` : ""}
          {isPreviewWindow
            ? ` · previewing first ${data.length.toLocaleString()}`
            : ""}
        </span>
        <span>{format.toUpperCase()} · UTF-8</span>
        {columns.length > 4 && (
          <span className="preview__hint" aria-hidden="true">
            Swipe to see all columns →
          </span>
        )}
      </div>

      {showPager && (
        <nav className="preview__pager" aria-label="Table pagination">
          <label className="pager__size">
            Rows per page
            <select
              value={pageSize}
              onChange={handlePageSizeChange}
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          <div className="pager__controls">
            <button
              type="button"
              className="pager__btn"
              onClick={() => goToPage(1)}
              disabled={currentPage === 1}
              aria-label="First page"
              aria-controls="preview-table"
            >
              «
            </button>
            <button
              type="button"
              className="pager__btn"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Previous page"
              aria-controls="preview-table"
            >
              ‹
            </button>
            <span className="pager__status" aria-live="polite">
              Page <b>{currentPage}</b> of {totalPages}
              {isPreviewWindow ? " (preview)" : ""}
            </span>
            <button
              type="button"
              className="pager__btn"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              aria-label="Next page"
              aria-controls="preview-table"
            >
              ›
            </button>
            <button
              type="button"
              className="pager__btn"
              onClick={() => goToPage(totalPages)}
              disabled={currentPage === totalPages}
              aria-label="Last page"
              aria-controls="preview-table"
            >
              »
            </button>
          </div>
        </nav>
      )}
    </div>
  );
};

export default DataPreview;
