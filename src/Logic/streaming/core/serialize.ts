/**
 * Field serialisation that matches papaparse's `unparse` defaults closely:
 * `"` quoting, doubled quotes, CRLF row breaks, and null/undefined as empty.
 */

export const ROW_BREAK = "\r\n";

const BOM = "\ufeff";

export const escapeDelimitedValue = (
  value: unknown,
  delimiter: string,
): string => {
  if (value === undefined || value === null) return "";

  if (value instanceof Date) {
    const time = value.getTime();
    if (Number.isNaN(time)) return "";
    return value.toISOString();
  }

  const text = typeof value === "string" ? value : String(value);
  if (text.length === 0) return "";

  const escaped = text.replace(/"/g, '""');
  const needsQuotes =
    escaped.includes(delimiter) ||
    escaped.includes('"') ||
    escaped.includes("\r") ||
    escaped.includes("\n") ||
    escaped.includes(BOM) ||
    text.startsWith(" ") ||
    text.endsWith(" ");

  return needsQuotes ? `"${escaped}"` : escaped;
};

export const serializeDelimitedRow = (
  values: readonly unknown[],
  delimiter: string,
): string => {
  let row = "";
  for (let index = 0; index < values.length; index += 1) {
    if (index > 0) row += delimiter;
    row += escapeDelimitedValue(values[index], delimiter);
  }
  return row;
};

export const serializeHeaders = (
  headers: readonly string[],
  delimiter: string,
): string => serializeDelimitedRow(headers, delimiter);

/**
 * Serialises an object in a fixed column order, using papaparse's semantics
 * where a missing key becomes an empty field.
 */
export const serializeObjectRow = (
  row: Record<string, unknown>,
  headers: readonly string[],
  delimiter: string,
): string => {
  let out = "";
  for (let index = 0; index < headers.length; index += 1) {
    if (index > 0) out += delimiter;
    const key = headers[index];
    out += escapeDelimitedValue(key in row ? row[key] : "", delimiter);
  }
  return out;
};
