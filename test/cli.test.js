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

test('parseCli keep-individual defaults false', () => {
  const o = parseCli(['node', 'index.js', '--scrape']);
  assert.equal(o.keepIndividual, false);
});

test('parseCli keep-individual', () => {
  const o = parseCli(['node', 'index.js', '--scrape', '--keep-individual']);
  assert.equal(o.keepIndividual, true);
});
