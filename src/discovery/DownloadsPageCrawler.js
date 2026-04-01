import * as cheerio from 'cheerio';

/**
 * @typedef {{ url: string, title: string, category: string, type: string, source: 'downloads-page' }} DiscoveredItem
 */

/**
 * @param {string} html
 * @returns {DiscoveredItem[]}
 */
export function parseDownloadsPageHtml(html) {
  const $ = cheerio.load(html);
  /** @type {DiscoveredItem[]} */
  const out = [];

  $('.accordion-item.downloads-accordion-item').each((_, accEl) => {
    const $acc = $(accEl);
    const category =
      $acc.find('h2.downloads-accordion-item-title').first().text().trim() || 'Unknown';

    $acc.find('.downloads-accordion-item-episode').each((__, epEl) => {
      const $ep = $(epEl);
      const title =
        $ep.find('.downloads-accordion-item-episode-text').first().text().trim() ||
        'Unknown';

      $ep.find('a.downloads-accordion-item-episode-link').each((___, aEl) => {
        const $a = $(aEl);
        const label = $a.find('.button-text').first().text().trim();
        const href = $a.attr('href');
        if (!href) return;

        if (label === 'Transcript' && href.toLowerCase().endsWith('.pdf')) {
          out.push({
            url: href,
            title: `${title} — Transcript`,
            category,
            type: 'transcript',
            source: 'downloads-page',
          });
        } else if (label === 'Study Notes' && href.toLowerCase().endsWith('.pdf')) {
          out.push({
            url: href,
            title: `${title} — Study Notes`,
            category,
            type: 'study-notes',
            source: 'downloads-page',
          });
        }
      });
    });
  });

  return out;
}

/**
 * @param {{ getText: (url: string) => Promise<string> }} fetcher
 * @param {string} downloadsPageUrl
 */
export async function crawlDownloadsPage(fetcher, downloadsPageUrl) {
  const html = await fetcher.getText(downloadsPageUrl);
  return parseDownloadsPageHtml(html);
}
