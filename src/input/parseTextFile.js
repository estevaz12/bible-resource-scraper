import fs from 'node:fs/promises';

/**
 * @param {string} filePath
 * @returns {Promise<string[]>}
 */
export async function parseTextFile(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
}
