import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseEpisodeSlugsFromSitemap,
  episodeSlugFromUrl,
} from '../src/discovery/PodcastCrawler.js';
import { extractPodcastTranscriptUrl } from '../src/scrapers/PodcastScraper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('parseEpisodeSlugsFromSitemap', async () => {
  const xml = await fs.readFile(
    path.join(__dirname, 'fixtures', 'sitemap-sample.xml'),
    'utf8',
  );
  const slugs = parseEpisodeSlugsFromSitemap(xml);
  assert.ok(slugs.includes('test-episode-one'));
  assert.ok(!slugs.includes('foo'));
});

test('episodeSlugFromUrl', () => {
  assert.equal(episodeSlugFromUrl('https://bibleproject.com/podcasts/my-ep/'), 'my-ep');
  assert.equal(episodeSlugFromUrl('https://bibleproject.com/podcasts/shows/x/'), null);
});

test('extractPodcastTranscriptUrl', () => {
  const html = `
    <html><body>
    <a href="https://d1bsmz3sdihplr.cloudfront.net/media/x.pdf">x</a>
    </body></html>`;
  const u = extractPodcastTranscriptUrl(html);
  assert.equal(u, 'https://d1bsmz3sdihplr.cloudfront.net/media/x.pdf');
});
