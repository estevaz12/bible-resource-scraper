import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeFilename } from '../src/utils/sanitize.js';

test('sanitizeFilename removes illegal chars', () => {
  assert.equal(sanitizeFilename('Foo: Bar'), 'foo-bar');
});

test('sanitizeFilename handles empty', () => {
  assert.equal(sanitizeFilename(''), 'file');
});
