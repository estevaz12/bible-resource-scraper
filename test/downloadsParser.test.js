import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDownloadsPageHtml } from '../src/discovery/DownloadsPageCrawler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('parseDownloadsPageHtml extracts transcript and study notes', async () => {
  const html = await fs.readFile(
    path.join(__dirname, 'fixtures', 'downloads-sample.html'),
    'utf8',
  );
  const items = parseDownloadsPageHtml(html);
  assert.equal(items.length, 2);
  const tr = items.find((i) => i.type === 'transcript');
  assert.ok(tr?.url.includes('TaNak'));
  assert.equal(tr?.category, 'Old Testament Overviews');
  const sn = items.find((i) => i.type === 'study-notes');
  assert.ok(sn?.url.includes('Study'));
});
