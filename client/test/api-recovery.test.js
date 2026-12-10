import test from 'node:test';
import assert from 'node:assert/strict';
import { probeApiConnection, recoverApiConnection } from '../src/lib/api-recovery.js';

test('reconnection probes only the read-only session endpoint, without caching', async () => {
  const result = await probeApiConnection({
    token: 'test-session',
    fetchImpl: async (url, options) => {
      assert.equal(url, '/api/rpc/svcAccountForToken');
      assert.equal(options.headers.Authorization, 'Bearer test-session');
      assert.equal(options.cache, 'no-store');
      assert.deepEqual(JSON.parse(options.body), { args: [] });
      assert.ok(options.signal instanceof AbortSignal);
      return { status: 200, json: async () => ({ result: null }) };
    }
  });
  // An expired session is not renewed or replaced by connectivity recovery.
  assert.deepEqual(result, { result: null });
});

for (const phase of ['fetch', 'body']) {
  test(`a stalled ${phase} is aborted and releases the reconnect timeout`, async () => {
    let expire, signal, cleared;
    const pending = new Promise(() => {});
    const request = probeApiConnection({
      setTimer: callback => { expire = callback; return 42; },
      clearTimer: timer => { cleared = timer; },
      fetchImpl: async (_url, options) => {
        signal = options.signal;
        return phase === 'fetch' ? pending : { status: 200, json: () => pending };
      }
    });
    expire();
    await assert.rejects(request, /timed out/);
    assert.equal(signal.aborted, true);
    assert.equal(cleared, 42);
  });
}

test('proxy error pages and temporary server errors are not considered recovered', async () => {
  for (const response of [
    { status: 503, json: async () => ({ error: 'Unavailable' }) },
    { status: 200, json: async () => ({ proxy: 'Waking up' }) },
    { status: 200, json: async () => { throw new SyntaxError('HTML, not JSON'); } }
  ]) {
    await assert.rejects(probeApiConnection({ fetchImpl: async () => response }));
  }
});

test('recovery allows slow wake-up with bounded backoff and never sends mutations', async () => {
  let attempts = 0;
  const delays = [];
  const result = await recoverApiConnection({
    token: 'test-session',
    probe: async ({ token }) => {
      assert.equal(token, 'test-session');
      if (++attempts < 5) throw new TypeError('Connection unavailable');
      return { result: 'reachable' };
    },
    wait: async ms => { delays.push(ms); }
  });
  assert.equal(attempts, 5);
  assert.deepEqual(delays, [1000, 2000, 4000, 5000]);
  assert.deepEqual(result, { result: 'reachable' });
});

test('a permanent outage stops recovery instead of trapping later attempts', async () => {
  let attempts = 0;
  const options = {
    probe: async () => { attempts++; throw new Error('Offline'); },
    wait: async () => {}
  };
  await assert.rejects(recoverApiConnection(options), /Offline/);
  assert.equal(attempts, 5);
  assert.deepEqual(await recoverApiConnection({ probe: async () => ({ result: null }) }), { result: null });
});
