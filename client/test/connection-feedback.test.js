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
let Flash, S;
try {
  ({ Flash } = await vite.ssrLoadModule('/src/components/Flash.jsx'));
  ({ S } = await vite.ssrLoadModule('/src/lib/runtime.js'));
} finally {
  await vite.close();
}

test('connection feedback offers in-place recovery without suggesting a page refresh', () => {
  S.flash = { type: 'danger', text: 'The server could not be reached. Check your connection and try again.' };
  let markup = renderToStaticMarkup(React.createElement(Flash));
  assert.match(markup, />Reconnect<\/button>/);
  assert.match(markup, /No page refresh is needed/);
  assert.match(markup, /check whether it completed before saving again/);

  S.apiReconnecting = true;
  markup = renderToStaticMarkup(React.createElement(Flash));
  assert.match(markup, /role="status" aria-live="polite"/);
  assert.match(markup, /current page is being kept open/);
  assert.match(markup, /<button[^>]*disabled=""[^>]*>Reconnecting/);

  S.apiReconnecting = false;
  S.flash = { type: 'danger', text: 'Choose a valid date.' };
  markup = renderToStaticMarkup(React.createElement(Flash));
  assert.doesNotMatch(markup, /Reconnect/);
  S.flash = null;
});
