import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const defaults = {
  rootDir: ROOT,
  downloadsDir: path.join(ROOT, 'downloads'),
  individualDir: path.join(ROOT, 'downloads', 'individual'),
  combinedPdfPath: path.join(ROOT, 'downloads', 'bible-resources-combined.pdf'),
  dataDir: path.join(ROOT, 'data'),
  indexPath: path.join(ROOT, 'data', 'index.json'),
  logsDir: path.join(ROOT, 'logs'),
  downloadsPageUrl: 'https://bibleproject.com/downloads/',
  classroomUrl: 'https://bibleproject.com/classroom/',
  sitemapUrl: 'https://bibleproject.com/sitemap-en.xml',
  podcastShowSlugs: ['the-bible-project-podcast', 'exploring-my-strange-bible'],
  documentsBase: 'https://documents.bibleproject.com',
  userAgent: 'Mozilla/5.0 (compatible; BibleResourceScraper/1.0; +https://github.com/)',
  concurrency: 3,
  retries: 3,
  pageFetchDelayMs: 500,
  downloadBackoffMs: [1000, 2000, 4000],
  noTranscriptTtlDays: 30,
};

/**
 * @param {Partial<typeof defaults>} [overrides]
 */
export function getConfig(overrides = {}) {
  const rootDir = overrides.rootDir ?? defaults.rootDir;
  const downloadsDir = overrides.downloadsDir ?? path.join(rootDir, 'downloads');
  const dataDir = overrides.dataDir ?? path.join(rootDir, 'data');
  return {
    ...defaults,
    ...overrides,
    rootDir,
    downloadsDir,
    individualDir: overrides.individualDir ?? path.join(downloadsDir, 'individual'),
    combinedPdfPath:
      overrides.combinedPdfPath ??
      path.join(downloadsDir, 'bible-resources-combined.pdf'),
    dataDir,
    indexPath: overrides.indexPath ?? path.join(dataDir, 'index.json'),
    logsDir: overrides.logsDir ?? path.join(rootDir, 'logs'),
  };
}
