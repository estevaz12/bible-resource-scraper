import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createIndexManager } from '../src/indexManager.js';

test('indexManager add and has', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'brs-'));
  const indexPath = path.join(dir, 'index.json');
  const im = createIndexManager(indexPath, { noTranscriptTtlDays: 30 });
  await im.load();
  const url = 'https://example.com/a.pdf';
  assert.equal(im.has(url), false);
  await im.add(url, {
    localFile: 'downloads/x.pdf',
    title: 't',
    category: 'c',
    type: 'transcript',
    source: 'test',
    fileSize: 1,
  });
  assert.equal(im.has(url), true);
});
