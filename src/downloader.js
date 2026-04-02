import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createWriteStream } from 'node:fs';
import axios from 'axios';
import cliProgress from 'cli-progress';
import pLimit from 'p-limit';
import { delay } from './utils/rateLimit.js';
import { sanitizeFilename } from './utils/sanitize.js';

/**
 * @param {string} s
 */
function shortHash(s) {
  return crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
}

/**
 * @param {string} individualDir
 * @param {{ url: string, title: string, category?: string, type?: string, source: string }} item
 */
export function buildLocalPath(individualDir, item) {
  const base = path.join(individualDir, 'bibleproject');
  const h = shortHash(item.url);
  const safeTitle = sanitizeFilename(item.title || 'file');
  const name = `${safeTitle}-${h}.pdf`;

  if (item.source === 'downloads-page') {
    const cat = sanitizeFilename(item.category || 'misc');
    return path.join(base, 'downloads-page', cat, name);
  }
  if (item.source === 'podcast') {
    const slug = (item.category || 'episode').replace(/^podcasts\//, '');
    const seg = sanitizeFilename(slug || 'episode');
    return path.join(base, 'podcasts', seg, name);
  }
  if (item.source === 'classroom') {
    const sub =
      item.type === 'instructor-translation'
        ? 'instructor-translation'
        : 'teacher-notes';
    return path.join(base, 'classroom', sub, name);
  }
  return path.join(base, 'direct', name);
}

/**
 * @param {object} opts
 * @param {ReturnType<import('./indexManager.js').createIndexManager>} opts.indexManager
 * @param {ReturnType<import('./config.js').getConfig>} opts.config
 * @param {{ warn: Function, info: Function }} opts.logger
 * @param {Array<{ url: string, title: string, category?: string, type?: string, source: string }>} opts.items
 * @param {boolean} [opts.force]
 * @param {(item: object, localPath: string) => void} [opts.onProgressStart]
 */
export async function downloadBatch(opts) {
  const { indexManager, config, logger, force = false, items, onProgressStart } = opts;

  const limit = pLimit(config.concurrency);
  const backoff = config.downloadBackoffMs ?? [1000, 2000, 4000];

  const bar = new cliProgress.SingleBar(
    {
      format: 'Downloading [{bar}] {percentage}% | {value}/{total} | {file}',
      hideCursor: true,
    },
    cliProgress.Presets.shades_classic,
  );

  /** @type {{ item: object, localPath: string }[]} */
  const successes = [];
  /** @type {{ item: object, error: Error }[]} */
  const failures = [];

  let i = 0;
  bar.start(items.length, 0, { file: '' });

  const tasks = items.map((item) =>
    limit(async () => {
      const localPath = buildLocalPath(config.individualDir, item);
      const relLocal = path
        .relative(config.rootDir, localPath)
        .split(path.sep)
        .join('/');

      if (!force && indexManager.has(item.url)) {
        const entry = indexManager.getEntry(item.url);
        if (entry?.localFile === null) {
          i += 1;
          bar.update(i, { file: path.basename(localPath) });
          return;
        }
        if (entry?.localFile) {
          const abs = path.join(config.rootDir, entry.localFile);
          try {
            await fs.access(abs);
            i += 1;
            bar.update(i, { file: path.basename(localPath) });
            return;
          } catch {
            /* re-download */
          }
        }
      }

      onProgressStart?.(item, localPath);

      let lastErr;
      for (let attempt = 0; attempt <= config.retries; attempt++) {
        try {
          await fs.mkdir(path.dirname(localPath), { recursive: true });
          const res = await axios.get(item.url, {
            responseType: 'stream',
            timeout: 120000,
            headers: { 'User-Agent': config.userAgent },
            validateStatus: (s) => s === 200,
          });

          const ws = createWriteStream(localPath);
          await new Promise((resolve, reject) => {
            res.data.pipe(ws);
            res.data.on('error', reject);
            ws.on('finish', resolve);
            ws.on('error', reject);
          });

          const st = await fs.stat(localPath);
          await indexManager.add(item.url, {
            localFile: relLocal,
            title: item.title,
            category: item.category ?? '',
            type: item.type ?? 'transcript',
            source: item.source,
            fileSize: st.size,
          });

          successes.push({ item, localPath });
          i += 1;
          bar.update(i, { file: path.basename(localPath) });
          return;
        } catch (e) {
          lastErr = e;
          if (attempt < config.retries) {
            await delay(backoff[attempt] ?? backoff[backoff.length - 1]);
          }
        }
      }

      logger.warn(`Download failed ${item.url}: ${lastErr}`);
      failures.push({ item, error: /** @type {Error} */ (lastErr) });
      i += 1;
      bar.update(i, { file: 'error' });
    }),
  );

  await Promise.all(tasks);
  bar.stop();

  return { successes, failures };
}
