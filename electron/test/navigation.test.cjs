const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveAppUrl, isAppNavigation } = require('../navigation.cjs');

test('production requires a configured HTTPS application without credentials', () => {
  assert.equal(resolveAppUrl({ applicationUrl: 'https://warehouse.example.com' }), 'https://warehouse.example.com/');
  for (const applicationUrl of ['', 'http://localhost:3001', 'file:///app.html', 'javascript:alert(1)', 'https://user:secret@example.com', 'not a URL']) {
    assert.throws(() => resolveAppUrl({ applicationUrl }));
  }
});

test('development defaults to shared Vite and only permits HTTP on loopback', () => {
  assert.equal(resolveAppUrl({ development: true }), 'http://localhost:5173/');
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(resolveAppUrl({ applicationUrl: `http://${host}:3001`, development: true }), `http://${host}:3001/`);
  }
  assert.throws(() => resolveAppUrl({ applicationUrl: 'http://warehouse.example.com', development: true }));
  assert.throws(() => resolveAppUrl({ applicationUrl: 'http://localhost.evil.example', development: true }));
});

test('navigation permits application routes but rejects other origins and protocols', () => {
  const applicationUrl = 'https://warehouse.example.com/';
  assert.equal(isAppNavigation('https://warehouse.example.com/reports?date=2026-12-10', applicationUrl), true);
  for (const target of ['https://other.example.com', 'https://warehouse.example.com.evil.example', 'https://warehouse.example.com:8443', 'http://warehouse.example.com', 'file:///app.html', 'javascript:alert(1)', 'https://user:secret@warehouse.example.com', 'invalid']) {
    assert.equal(isAppNavigation(target, applicationUrl), false, target);
  }
});
