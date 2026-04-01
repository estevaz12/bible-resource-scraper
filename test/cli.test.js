import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCli } from '../src/cli.js';

test('parseCli defaults', () => {
  const o = parseCli(['node', 'index.js', '--scrape']);
  assert.equal(o.scrape, true);
  assert.ok(o.sources.includes('downloads'));
});

test('parseCli source all', () => {
  const o = parseCli(['node', 'index.js', '--scrape', '--source', 'all']);
  assert.ok(o.sources.includes('podcasts'));
});
