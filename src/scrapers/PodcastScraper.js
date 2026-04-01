import * as cheerio from 'cheerio';

/**
 * @param {string} html
 * @returns {string | null}
 */
export function extractPodcastTranscriptUrl(html) {
  const $ = cheerio.load(html);
  const el = $('a[href*="cloudfront"]')
    .filter((_, e) => {
      const h = $(e).attr('href') || '';
      return h.toLowerCase().endsWith('.pdf');
    })
    .first();
  return el.attr('href') ?? null;
}
