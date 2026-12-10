import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({
  root,
  configFile: path.join(root, 'vite.config.js'),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }
});
let pageGrActivityUpload, S;
try {
  ({ pageGrActivityUpload } = await vite.ssrLoadModule('/src/pages/Productivity.jsx'));
  ({ S } = await vite.ssrLoadModule('/src/lib/runtime.js'));
} finally {
  await vite.close();
}

const html = () => renderToStaticMarkup(React.createElement(pageGrActivityUpload));

test('GR page shows each phase and row percentage while disabling duplicate submissions', () => {
  S.grActivityFile = { name: 'gr.csv' };
  S.grActivityImportSession = {};
  for (const [phase, message] of [
    ['Reading file', 'Reading spreadsheet...'],
    ['Checking existing records', 'Checking existing activity records and processing the first batch...'],
    ['Uploading', 'Uploading 1,000 of 2,000 rows']
  ]) {
    S.grActivityProgress = { phase, processed: 1000, total: phase === 'Reading file' ? 0 : 2000, percent: 50 };
    const markup = html();
    assert.ok(markup.includes(message));
    assert.match(markup, /<button[^>]*disabled=""[^>]*>.*?Choose file<\/button>/);
    assert.match(markup, /<button[^>]*disabled=""[^>]*>.*?Resume GR Activity Upload<\/button>/);
    if (phase === 'Reading file') assert.doesNotMatch(markup, /role="progressbar"/);
    else assert.match(markup, /role="progressbar"[^>]*aria-valuenow="50"/);
    assert.match(markup, /completion summary appears after every batch has finished/);
    assert.doesNotMatch(markup, /upload paused/);
  }
});

test('GR page offers resume after failure and renders final totals and row errors', () => {
  S.grActivityProgress = null;
  let markup = html();
  assert.match(markup, /upload paused before the next batch was confirmed/);
  assert.match(markup, /Resume GR Activity Upload/);
  assert.doesNotMatch(markup, /disabled=""/);
  S.grActivityImportSession = null;
  S.grActivityResult = {
    created: 1000, duplicates: 5, errorCount: 2,
    errors: ['Row 8: invalid quantity'], errorsTruncated: true
  };
  markup = html();
  assert.match(markup, /1,000 new row\(s\) saved; 5 duplicate\(s\) skipped; 2 row\(s\) failed/);
  assert.match(markup, /Showing the first 1 errors/);
  assert.match(markup, /Row 8: invalid quantity/);
  assert.doesNotMatch(markup, /upload paused|Resume GR Activity Upload|role="progressbar"/);
});
