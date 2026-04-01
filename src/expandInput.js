import path from 'node:path';
import { classifyUrl } from './router.js';
import { crawlDownloadsPage } from './discovery/DownloadsPageCrawler.js';
import { extractPodcastTranscriptUrl } from './scrapers/PodcastScraper.js';
import { isDirectPdfUrl } from './scrapers/DirectDownloader.js';
import { discoverClassroomForSlug } from './discovery/ClassroomCrawler.js';

/**
 * @param {string} pageUrl
 * @param {{ getText: (u: string) => Promise<string>, headStatus: (url: string) => Promise<number> }} fetcher
 */
export async function expandInputUrl(pageUrl, fetcher, documentsBase) {
  const kind = classifyUrl(pageUrl);
  if (kind === 'direct' && isDirectPdfUrl(pageUrl)) {
    return [
      {
        url: pageUrl,
        title: path.basename(new URL(pageUrl).pathname, '.pdf') || 'resource',
        category: 'direct',
        type: 'transcript',
        source: 'direct',
      },
    ];
  }

  if (kind === 'downloads-page') {
    return await crawlDownloadsPage(fetcher, pageUrl);
  }

  if (kind === 'podcast-episode') {
    const html = await fetcher.getText(pageUrl);
    const pdf = extractPodcastTranscriptUrl(html);
    if (!pdf) return [];
    const slug = new URL(pageUrl).pathname.split('/').filter(Boolean)[1] || 'episode';
    return [
      {
        url: pdf,
        title: `Podcast — ${slug}`,
        category: `podcasts/${slug}`,
        type: 'transcript',
        source: 'podcast',
      },
    ];
  }

  if (kind === 'classroom') {
    const m = pageUrl.match(/\/classroom\/([^/]+)/);
    const slug = m ? m[1] : null;
    if (!slug || slug === 'downloads') return [];
    return await discoverClassroomForSlug(slug, fetcher, documentsBase);
  }

  return [];
}
