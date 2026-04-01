import * as cheerio from 'cheerio';
import { extractPodcastTranscriptUrl } from '../scrapers/PodcastScraper.js';

/**
 * @typedef {{ url: string, title: string, category: string, type: 'transcript', source: 'podcast' }} PodcastDiscovered
 */

/**
 * @param {string} xml
 * @returns {string[]}
 */
export function parseEpisodeSlugsFromSitemap(xml) {
  /** @type {string[]} */
  const slugs = [];
  const locRe = /<loc[^>]*>([^<]+)<\/loc>/gi;
  let m;
  while ((m = locRe.exec(xml)) !== null) {
    const url = m[1].trim();
    const slug = episodeSlugFromUrl(url);
    if (slug) slugs.push(slug);
  }
  return [...new Set(slugs)];
}

/**
 * @param {string} url
 * @returns {string | null}
 */
export function episodeSlugFromUrl(url) {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith('bibleproject.com')) return null;
    const parts = u.pathname.replace(/\/$/, '').split('/').filter(Boolean);
    if (parts[0] !== 'podcasts') return null;
    if (parts[1] === 'series' || parts[1] === 'shows') return null;
    if (parts.length < 2) return null;
    return parts[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {ReturnType<import('../indexManager.js').createIndexManager>} indexManager
 * @param {string} slug
 * @param {Set<string>} processedSet
 */
export function shouldFetchEpisodePage(indexManager, slug, processedSet) {
  const inProcessed = processedSet.has(slug);
  const noTr = /** @type {Record<string, string>} */ (
    indexManager.getDiscoveredPages('podcast-episodes-no-transcript')
  );
  const marked = noTr[slug];
  if (!inProcessed) return true;
  if (!marked) return false;
  return !indexManager.isNoTranscript(slug);
}

/**
 * @param {object} ctx
 * @param {{ getText: (url: string) => Promise<string> }} ctx.fetcher
 * @param {string} ctx.sitemapUrl
 * @param {string} [ctx.baseSite] defaults to https://bibleproject.com
 * @param {ReturnType<import('../indexManager.js').createIndexManager>} ctx.indexManager
 * @param {(msg: string) => void} [ctx.log]
 * @param {string[]} [ctx.showSlugs]
 * @param {boolean} [ctx.mutateIndex] when false, do not write index checkpoints (e.g. dry-run)
 */
export async function crawlPodcasts(ctx) {
  const {
    fetcher,
    sitemapUrl,
    baseSite = 'https://bibleproject.com',
    indexManager,
    log = () => {},
    showSlugs = [],
    mutateIndex = true,
  } = ctx;

  const save = async (fn) => {
    if (mutateIndex) await fn();
  };

  /** @type {PodcastDiscovered[]} */
  const discovered = [];
  let pagesFetched = 0;
  let noTranscriptCount = 0;

  const processedArr = /** @type {string[]} */ (
    indexManager.getDiscoveredPages('podcast-episodes')
  );
  const processedSet = new Set(processedArr);

  /** @type {string[]} */
  let slugs;

  try {
    const xml = await fetcher.getText(sitemapUrl);
    pagesFetched += 1;
    slugs = parseEpisodeSlugsFromSitemap(xml);
  } catch (e) {
    log(`Sitemap failed, using fallback crawl: ${e}`);
    slugs = await fallbackEpisodeSlugs(fetcher, baseSite, showSlugs, log);
    pagesFetched += 1 + showSlugs.length;
  }

  for (const slug of slugs) {
    if (!shouldFetchEpisodePage(indexManager, slug, processedSet)) {
      continue;
    }

    const episodeUrl = `${baseSite}/podcasts/${slug}/`;
    let html;
    try {
      html = await fetcher.getText(episodeUrl);
      pagesFetched += 1;
    } catch (e) {
      log(`Episode fetch failed ${episodeUrl}: ${e}`);
      continue;
    }

    const title = extractEpisodeTitle(html) || slug;
    const pdfUrl = extractPodcastTranscriptUrl(html);

    if (pdfUrl) {
      await save(() => indexManager.clearNoTranscript(slug));
      discovered.push({
        url: pdfUrl,
        title: `${title} — Podcast Transcript`,
        category: `podcasts/${slug}`,
        type: 'transcript',
        source: 'podcast',
      });
    } else {
      await save(() => indexManager.markNoTranscript(slug));
      noTranscriptCount += 1;
    }

    await save(() => indexManager.addDiscoveredPage('podcast-episodes', slug));
    processedSet.add(slug);
  }

  return {
    discovered,
    stats: {
      pagesFetched,
      episodeSlugs: slugs.length,
      noTranscriptCount,
    },
  };
}

/**
 * @param {string} html
 */
function extractEpisodeTitle(html) {
  const $ = cheerio.load(html);
  const og = $('meta[property="og:title"]').attr('content');
  if (og) return og.replace(/\s*\|\s*BibleProject\s*$/i, '').trim();
  const h1 = $('h1').first().text().trim();
  return h1 || null;
}

/**
 * @param {{ getText: (url: string) => Promise<string> }} fetcher
 * @param {string} baseSite
 * @param {string[]} showSlugs
 * @param {(s: string) => void} log
 */
async function fallbackEpisodeSlugs(fetcher, baseSite, showSlugs, log) {
  /** @type {Set<string>} */
  const episodes = new Set();

  for (const show of showSlugs) {
    const showUrl = `${baseSite}/podcasts/shows/${show}/?tab=series`;
    let html;
    try {
      html = await fetcher.getText(showUrl);
    } catch (e) {
      log(`Show page failed ${showUrl}: ${e}`);
      continue;
    }

    const $ = cheerio.load(html);
    const seriesLinks = new Set();
    $('a[href*="/podcasts/series/"]').each((_, el) => {
      const href = $(el).attr('href');
      if (!href) return;
      try {
        const u = new URL(href, baseSite);
        const p = u.pathname.replace(/\/$/, '');
        if (/\/podcasts\/series\/[^/]+\/?$/.test(p)) {
          seriesLinks.add(u.href);
        }
      } catch {
        /* ignore */
      }
    });

    for (const seriesUrl of seriesLinks) {
      try {
        const shtml = await fetcher.getText(seriesUrl);
        const $s = cheerio.load(shtml);
        $s('a[href*="/podcasts/"]').each((_, el) => {
          const href = $s(el).attr('href');
          if (!href) return;
          const slug = episodeSlugFromUrl(new URL(href, baseSite).href);
          if (slug) episodes.add(slug);
        });
      } catch (e) {
        log(`Series page failed ${seriesUrl}: ${e}`);
      }
    }
  }

  return [...episodes];
}
