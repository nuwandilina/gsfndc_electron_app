import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {serveFrontend} from '../src/frontend.js';

test('frontend serves matching assets, uncached HTML, and real asset 404s', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wms-frontend-'));
  t.after(() => fs.rm(directory, {recursive: true, force: true}));
  await fs.mkdir(path.join(directory, 'assets'));
  const html = '<html><script type="module" src="/assets/current.js"></script></html>';
  await fs.writeFile(path.join(directory, 'index.html'), html);
  await fs.writeFile(path.join(directory, 'assets/current.js'), 'console.log("ready");');
  await fs.writeFile(path.join(directory, 'assets/current.css'), 'body { color: blue; }');
  const app = express();
  serveFrontend(app, directory);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const url of ['/', '/index.html', '/reports']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), html);
  }
  for (const [url, type] of [['/assets/current.js', 'javascript'], ['/assets/current.css', 'text/css']]) {
    const response = await fetch(base + url);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').includes(type));
  }
  for (const url of ['/assets/old.js', '/assets/old.css', '/api', '/api/unknown']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 404);
    assert.notEqual(await response.text(), html);
  }
});
