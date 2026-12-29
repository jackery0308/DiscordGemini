'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../package.json');
const lock = require('../package-lock.json');

test('retired Gemini SDK stays out of both the manifest and resolved dependency graph', () => {
  const retired = '@google/generative-ai';
  for (const entry of [manifest, ...Object.values(lock.packages)]) {
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      assert.equal(Object.hasOwn(entry[field] || {}, retired), false);
    }
  }
  assert.equal(Object.keys(lock.packages).some(path =>
    path === 'node_modules/' + retired || path.endsWith('/node_modules/' + retired)), false);
  assert.deepEqual(lock.packages[''].dependencies, manifest.dependencies);
});
