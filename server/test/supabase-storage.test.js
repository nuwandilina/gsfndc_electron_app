import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseStorage } from '../src/storage/supabase.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { createApp } from '../src/server.js';

const config = { url: 'https://storage.example.invalid', serviceRoleKey: 'test-server-key' };
const missing = () => Response.json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, { status: 400 });

test('Supabase Storage uploads original bytes, reads privately, and deletes encoded object paths', async () => {
  const calls = [], bytes = Buffer.from([137, 80, 78, 71]);
  const storage = new SupabaseStorage({
    ...config,
    bucket: 'incident photos',
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      return options.method === 'GET' ? new Response(bytes) : Response.json({ message: 'ok' });
    }
  });
  const path = 'incident_images/report/photo #1';
  await storage.save(path, bytes, 'image/png');
  assert.deepEqual(await storage.read(path), bytes);
  await storage.delete(path);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'GET', 'DELETE']);
  for (const call of calls) {
    assert.equal(call.url, `${config.url}/storage/v1/object/incident%20photos/incident_images/report/photo%20%231`);
    assert.equal(call.headers.Authorization, 'Bearer test-server-key');
    assert.equal(call.headers.apikey, 'test-server-key');
    assert.equal(call.redirect, 'error');
  }
  assert.equal(calls[0].headers['Content-Type'], 'image/png');
  assert.deepEqual(calls[0].body, bytes);
});

test('missing Supabase objects retain legacy image reads and deletion without writing new blobs', async () => {
  const legacyStorage = new MemoryStorage();
  await legacyStorage.save('old', Buffer.from('old photo'), 'image/png');
  const storage = new SupabaseStorage({ ...config, legacyStorage, fetch: async () => missing() });
  assert.deepEqual(await storage.read('old'), Buffer.from('old photo'));
  assert.equal(await storage.read('unknown'), null);
  await storage.delete('old');
  assert.equal(await legacyStorage.read('old'), null);
});

test('Supabase authorization, bucket, network and upload errors never become missing photos', async () => {
  for (const response of [
    () => Response.json({ message: 'Invalid JWT' }, { status: 403 }),
    () => Response.json({ statusCode: '404', message: 'Bucket not found' }, { status: 400 }),
    () => new Response('Unavailable', { status: 503 })
  ]) {
    const storage = new SupabaseStorage({
      ...config,
      legacyStorage: { async read() { assert.fail('must not fall back on storage errors'); } },
      fetch: async () => response()
    });
    await assert.rejects(storage.read('photo'), /Supabase Storage GET failed/);
    await assert.rejects(storage.save('photo', Buffer.from('photo'), 'image/png'), /Supabase Storage POST failed/);
    await assert.rejects(storage.delete('photo'), /Supabase Storage DELETE failed/);
  }
  const failure = new Error('network unavailable');
  const storage = new SupabaseStorage({ ...config, fetch: async () => { throw failure; } });
  await assert.rejects(storage.save('photo', Buffer.from('photo')), error => error === failure);
});

test('PostgreSQL application selects Supabase Storage with legacy PostgreSQL reads', async t => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: config.url,
    SUPABASE_SERVICE_ROLE_KEY: config.serviceRoleKey,
    SUPABASE_STORAGE_BUCKET: 'configured-bucket'
  })) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
  const pool = {};
  const app = await createApp({
    storeMode: 'postgres', connectionString: 'unused', seed: false,
    store: { pool, async ensureSchema() {} }
  });
  assert.ok(app.locals.storage instanceof SupabaseStorage);
  assert.equal(app.locals.storage.legacyStorage.pool, pool);
  assert.equal(app.locals.storage.endpoint, `${config.url}/storage/v1/object/configured-bucket`);
  assert.throws(() => new SupabaseStorage({ url: config.url }), /SUPABASE_SERVICE_ROLE_KEY/);
});
