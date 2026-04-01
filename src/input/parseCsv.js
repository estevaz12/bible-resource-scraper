import fs from 'node:fs/promises';
import { parse } from 'csv-parse/sync';

/**
 * @typedef {{ url: string, category?: string, type?: string }} CsvRow
 */

/**
 * @param {string} filePath
 * @returns {Promise<CsvRow[]>}
 */
export async function parseCsv(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  const rows = /** @type {Record<string, string>[]} */ (
    parse(raw, { columns: true, skip_empty_lines: true, trim: true })
  );
  return rows
    .filter((r) => r.url && String(r.url).trim())
    .map((r) => ({
      url: String(r.url).trim(),
      category: r.category ? String(r.category).trim() : undefined,
      type: r.type ? String(r.type).trim() : undefined,
    }));
}
