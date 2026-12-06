/**
 * Header helpers shared by the streaming parsers.
 *
 * Duplicate headers are renamed the same way papaparse does (`name`, `name_1`,
 * `name_2`, …) so JSON produced from CSV/TSV keeps every column.
 */

export const stripBom = (value: string): string =>
  value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;

export const normalizeHeaders = (fields: readonly string[]): string[] => {
  const stripped = fields.map(stripBom);
  // Match papaparse: reserve every original header up front so a renamed
  // duplicate cannot collide with a later column (a,a,a_1 -> a,a_2,a_1).
  const used = new Set<string>(stripped);
  const counts: Record<string, number> = Object.create(null);

  return stripped.map((header) => {
    if (counts[header] === undefined) {
      counts[header] = 1;
      return header;
    }

    let suffix = counts[header];
    let candidate = `${header}_${suffix}`;
    while (used.has(candidate)) {
      suffix += 1;
      candidate = `${header}_${suffix}`;
    }

    counts[header] = suffix + 1;
    used.add(candidate);
    return candidate;
  });
};

/**
 * Creates an object without Object.prototype. This keeps hostile headers such
 * as `__proto__` from touching any prototype chain while still serialising
 * normally with JSON.stringify.
 */
export const createRow = (): Record<string, unknown> =>
  Object.create(null) as Record<string, unknown>;
