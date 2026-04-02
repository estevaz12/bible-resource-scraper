import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';

/**
 * Merge strategy: process **one source PDF at a time**. For each file, every page
 * is copied in original order (0, 1, 2, …) so each document stays intact as a block.
 * The sequence of those blocks in the output follows the given path list (e.g. download
 * order); that **between-PDF order is not semantically specified** by the app.
 *
 * @param {import('pdf-lib').PDFDocument} merged
 * @param {import('pdf-lib').PDFDocument} source
 */
async function appendEntireSourcePdf(merged, source) {
  const indices = source.getPageIndices();
  const copied = await merged.copyPages(source, indices);
  for (const page of copied) {
    merged.addPage(page);
  }
}

/**
 * @param {string[]} newPdfAbsPaths
 * @param {string} combinedPdfPath
 * @param {{ warn: (m: string) => void }} logger
 */
export async function appendPdfs(newPdfAbsPaths, combinedPdfPath, logger) {
  /** @type {import('pdf-lib').PDFDocument} */
  let merged;
  try {
    const buf = await fs.readFile(combinedPdfPath);
    merged = await PDFDocument.load(buf);
  } catch {
    merged = await PDFDocument.create();
  }

  for (const abs of newPdfAbsPaths) {
    try {
      const bytes = await fs.readFile(abs);
      const doc = await PDFDocument.load(bytes);
      await appendEntireSourcePdf(merged, doc);
    } catch (e) {
      logger.warn(`Skipping corrupt or unreadable PDF: ${abs} (${e})`);
    }
  }

  const out = await merged.save();
  await fs.mkdir(path.dirname(combinedPdfPath), { recursive: true });
  await fs.writeFile(combinedPdfPath, out);
}

/**
 * @param {ReturnType<import('./indexManager.js').createIndexManager>} indexManager
 * @param {string} combinedPdfPath
 * @param {string} rootDir
 * @param {{ warn: (m: string) => void }} logger
 * @returns {Promise<{ mergedRelPaths: string[] }>}
 */
export async function buildFromAll(indexManager, combinedPdfPath, rootDir, logger) {
  const merged = await PDFDocument.create();
  const relFiles = indexManager.getAllFiles();
  const files = relFiles.map((f) => path.join(rootDir, f));

  /** @type {string[]} */
  const mergedRelPaths = [];

  for (let i = 0; i < files.length; i++) {
    const abs = files[i];
    const rel = relFiles[i];
    try {
      const bytes = await fs.readFile(abs);
      const doc = await PDFDocument.load(bytes);
      await appendEntireSourcePdf(merged, doc);
      mergedRelPaths.push(rel);
    } catch (e) {
      logger.warn(`Skipping corrupt PDF in rebuild: ${abs} (${e})`);
    }
  }

  const out = await merged.save();
  await fs.mkdir(path.dirname(combinedPdfPath), { recursive: true });
  await fs.writeFile(combinedPdfPath, out);
  return { mergedRelPaths };
}

/**
 * @param {string} combinedPdfPath
 * @returns {Promise<{ pageCount: number, bytes: number }>}
 */
export async function getCombinedStats(combinedPdfPath) {
  try {
    const buf = await fs.readFile(combinedPdfPath);
    const doc = await PDFDocument.load(buf);
    const st = await fs.stat(combinedPdfPath);
    return { pageCount: doc.getPageCount(), bytes: st.size };
  } catch {
    return { pageCount: 0, bytes: 0 };
  }
}
