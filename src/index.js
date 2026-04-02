#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCli } from './cli.js';
import { getConfig } from './config.js';
import { createIndexManager } from './indexManager.js';
import { createFetcher } from './utils/fetcher.js';
import { createLogger } from './utils/logger.js';
import { crawlDownloadsPage } from './discovery/DownloadsPageCrawler.js';
import { crawlPodcasts } from './discovery/PodcastCrawler.js';
import { crawlClassroom } from './discovery/ClassroomCrawler.js';
import { parseTextFile } from './input/parseTextFile.js';
import { parseCsv } from './input/parseCsv.js';
import { expandInputUrl } from './expandInput.js';
import { downloadBatch } from './downloader.js';
import { appendPdfs, buildFromAll, getCombinedStats } from './pdfMerger.js';

/**
 * @param {object[]} items
 * @param {string[]} types
 */
function filterByTypes(items, types) {
  if (types.includes('all')) return items;
  return items.filter((i) => types.includes(i.type));
}

async function main() {
  const opts = parseCli(process.argv);

  if (!opts.scrape && !opts.input && !opts.csv && !opts.url) {
    console.error('Error: specify at least one of --scrape, --input, --csv, or --url');
    process.exit(1);
  }

  const config = getConfig(
    opts.output
      ? { rootDir: path.resolve(opts.output), concurrency: opts.concurrency }
      : { concurrency: opts.concurrency },
  );

  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.mkdir(config.individualDir, { recursive: true });
  await fs.mkdir(config.logsDir, { recursive: true });

  const indexManager = createIndexManager(config.indexPath, {
    noTranscriptTtlDays: config.noTranscriptTtlDays,
  });
  await indexManager.load();

  if (opts.resetIndex) {
    await indexManager.reset();
  }

  const { logger, logFile } = createLogger({
    logsDir: config.logsDir,
    verbose: opts.verbose,
  });

  const fetcher = createFetcher({
    userAgent: config.userAgent,
    retries: config.retries,
    backoffMs: config.downloadBackoffMs,
    requestDelayMs: config.pageFetchDelayMs,
  });

  let pagesFetched = 0;
  /** @type {object[]} */
  let discovered = [];

  if (opts.scrape) {
    if (opts.sources.includes('downloads')) {
      logger.info('Crawling downloads page...');
      const d = await crawlDownloadsPage(fetcher, config.downloadsPageUrl);
      discovered.push(...d);
      pagesFetched += 1;
    }
    if (opts.sources.includes('podcasts')) {
      logger.info('Crawling podcasts...');
      const r = await crawlPodcasts({
        fetcher,
        sitemapUrl: config.sitemapUrl,
        indexManager,
        log: (m) => logger.info(m),
        showSlugs: config.podcastShowSlugs,
        mutateIndex: !opts.dryRun,
      });
      discovered.push(...r.discovered);
      pagesFetched += r.stats.pagesFetched;
    }
    if (opts.sources.includes('classroom')) {
      logger.info('Crawling classroom...');
      const r = await crawlClassroom({
        fetcher,
        classroomUrl: config.classroomUrl,
        documentsBase: config.documentsBase,
        indexManager,
        log: (m) => logger.warn(m),
        mutateIndex: !opts.dryRun,
      });
      discovered.push(...r.discovered);
      pagesFetched += r.stats.pagesFetched ?? 1;
    }
  }

  if (opts.input) {
    const urls = await parseTextFile(opts.input);
    for (const u of urls) {
      const ex = await expandInputUrl(u, fetcher, config.documentsBase);
      discovered.push(...ex);
    }
  }

  if (opts.csv) {
    const rows = await parseCsv(opts.csv);
    for (const row of rows) {
      const ex = await expandInputUrl(row.url, fetcher, config.documentsBase);
      for (const item of ex) {
        if (row.category) item.category = row.category;
        if (row.type) item.type = row.type;
      }
      discovered.push(...ex);
    }
  }

  if (opts.url) {
    const ex = await expandInputUrl(opts.url, fetcher, config.documentsBase);
    discovered.push(...ex);
  }

  const seen = new Map();
  for (const item of discovered) {
    if (!seen.has(item.url)) seen.set(item.url, item);
  }
  let unique = [...seen.values()];
  unique = filterByTypes(unique, opts.types);

  /** @type {object[]} */
  const toDownload = [];
  for (const item of unique) {
    if (opts.force) {
      toDownload.push(item);
      continue;
    }
    if (!indexManager.has(item.url)) {
      toDownload.push(item);
      continue;
    }
    const entry = indexManager.getEntry(item.url);
    if (entry?.localFile === null) {
      continue;
    }
    if (!entry?.localFile) {
      toDownload.push(item);
      continue;
    }
    try {
      await fs.access(path.join(config.rootDir, entry.localFile));
    } catch {
      toDownload.push(item);
    }
  }

  if (toDownload.length === 0) {
    logger.info('No new resources found.');
    const stats = indexManager.getStats();
    const combined = await getCombinedStats(config.combinedPdfPath);
    logger.info('=== Scrape Complete ===');
    logger.info(
      `Crawl:      ${pagesFetched} pages fetched, ${unique.length} resources in this run (all already indexed)`,
    );
    logger.info(`Downloads:  0 new`);
    logger.info(`Index:      ${stats.entryCount} total entries`);
    logger.info(
      `Combined:   ${config.combinedPdfPath} (${combined.pageCount} pages, ${(combined.bytes / 1024 / 1024).toFixed(1)} MB)`,
    );
    logger.info(`Log:        ${logFile}`);
    return;
  }

  if (opts.dryRun) {
    logger.info(`Dry run: would download ${toDownload.length} file(s)`);
    for (const i of toDownload) logger.info(`  ${i.url}`);
    logger.info(`Log: ${logFile}`);
    return;
  }

  const { successes, failures } = await downloadBatch({
    indexManager,
    config,
    logger,
    force: opts.force,
    items: toDownload,
  });

  if (!opts.noMerge && successes.length > 0) {
    const newPaths = successes.map((s) => s.localPath);
    let combinedExists = false;
    try {
      await fs.access(config.combinedPdfPath);
      combinedExists = true;
    } catch {
      // combinedExists remains false
    }
    /** @type {{ mergedRelPaths: string[] } | null} */
    let buildResult = null;
    if (combinedExists) {
      await appendPdfs(newPaths, config.combinedPdfPath, logger);
    } else {
      buildResult = await buildFromAll(
        indexManager,
        config.combinedPdfPath,
        config.rootDir,
        logger,
      );
    }

    if (!opts.keepIndividual) {
      if (combinedExists) {
        /** @type {Array<[string, { localFile: null }]>}
         */
        const pairs = [];
        for (const { item, localPath } of successes) {
          try {
            await fs.unlink(localPath);
            pairs.push([item.url, { localFile: null }]);
          } catch (e) {
            logger.warn(`Could not remove individual PDF ${localPath}: ${e}`);
          }
        }
        await indexManager.patchEntries(pairs);
      } else if (buildResult) {
        const mergedSet = new Set(buildResult.mergedRelPaths);
        const state = indexManager.getState();
        /** @type {Array<[string, { localFile: null }]>}
         */
        const pairs = [];
        for (const [url, entry] of Object.entries(state.entries)) {
          if (
            typeof entry.localFile !== 'string' ||
            !entry.localFile ||
            !mergedSet.has(entry.localFile)
          ) {
            continue;
          }
          try {
            await fs.unlink(path.join(config.rootDir, entry.localFile));
            pairs.push([url, { localFile: null }]);
          } catch (e) {
            logger.warn(`Could not remove individual PDF ${entry.localFile}: ${e}`);
          }
        }
        await indexManager.patchEntries(pairs);
      }
    }
  }

  const stats = indexManager.getStats();
  const combined = await getCombinedStats(config.combinedPdfPath);

  logger.info('=== Scrape Complete ===');
  logger.info(
    `Crawl:      ${pagesFetched} pages fetched, ${unique.length} unique resources discovered`,
  );
  logger.info(`Downloads:  ${successes.length} succeeded, ${failures.length} failed`);
  logger.info(`Index:      ${stats.entryCount} total entries`);
  logger.info(
    `Combined:   ${config.combinedPdfPath} (${combined.pageCount} pages, ${(combined.bytes / 1024 / 1024).toFixed(1)} MB)`,
  );
  logger.info(`Log:        ${logFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
