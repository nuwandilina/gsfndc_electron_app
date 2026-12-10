import test from 'node:test';
import assert from 'node:assert/strict';
import {LoginFailureLimiter} from '../src/security.js';
import {createApp} from '../src/server.js';
import * as services from '../src/services.js';
import {MemoryStore} from '../src/store/memory.js';

test('login failure limiter blocks repeated guesses, expires, and clears after success', async () => {
  let now = 1_000;
  const limiter = new LoginFailureLimiter({maxFailures: 2, windowMs: 500, now: () => now});
  assert.equal(await limiter.isBlocked('worker-1'), false);
  await limiter.recordFailure(' worker-1 ');
  assert.equal(await limiter.isBlocked('WORKER-1'), false);
  await limiter.recordFailure('WORKER-1');
  assert.equal(await limiter.isBlocked('worker-1'), true);
  await limiter.clear('worker-1');
  assert.equal(await limiter.isBlocked('worker-1'), false);
  await limiter.recordFailure('worker-1');
  await limiter.recordFailure('worker-1');
  now += 501;
  assert.equal(await limiter.isBlocked('worker-1'), false);
});

test('login failure state is shared by limiters using the same store and expires', async () => {
  let now = 1_000;
  const store = new MemoryStore();
  let limiter = new LoginFailureLimiter({store, maxFailures: 2, windowMs: 500, now: () => now});
  await limiter.recordFailure('worker-1');
  await limiter.recordFailure('worker-1');

  limiter = new LoginFailureLimiter({store, maxFailures: 2, windowMs: 500, now: () => now});
  assert.equal(await limiter.isBlocked('WORKER-1'), true);
  now += 501;
  assert.equal(await limiter.isBlocked('worker-1'), false);
});

test('concurrent failed-login writes preserve every failure in the shared store', async () => {
  const store = new MemoryStore();
  const limiters = [0, 1].map(() => new LoginFailureLimiter({store, maxFailures: 10, windowMs: 500}));
  await Promise.all(Array.from({length: 40}, (_, index) =>
    limiters[index % limiters.length].recordFailure('worker-1')
  ));
  assert.equal(await limiters[0].isBlocked('worker-1'), true);
});

test('application sends security headers without changing the existing RPC routes', async t => {
  const app = await createApp({storeMode: 'memory', seed: false});
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/rpc/svcLogin`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({args: ['unknown', 'invalid']})
  });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(response.headers.get('content-security-policy'), /object-src 'none'/);
  assert.equal(response.headers.get('x-frame-options'), null);
});

test('RPC sign-in route throttles failed guesses and clears the limit after a successful login', async t => {
  let now = 1_000;
  const store = new MemoryStore();
  const limiter = new LoginFailureLimiter({store, maxFailures: 2, windowMs: 500, now: () => now});
  const app = await createApp({storeMode: 'memory', store, seed: false, iterations: 1000, loginFailureLimiter: limiter});
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/rpc/`;
  const call = async (name, ...args) => fetch(url + name, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({args})
  });
  const registration = await services.svcRegister({
    username: 'LIMIT-1',
    employeeNumber: 'LIMIT-1',
    employeeName: 'Limit Test',
    telephone: '1',
    email: 'limit@example.com',
    password: 'password1'
  });
  assert.equal(registration.account.role, 'SUPER_ADMIN');
  assert.equal((await call('svcRegister', {
    username: 'BLOCKED-REGISTRATION',
    employeeNumber: 'BLOCKED-REGISTRATION',
    employeeName: 'Blocked Registration',
    telephone: '1',
    email: 'blocked@example.com',
    password: 'password1'
  })).status, 404);
  assert.equal((await call('svcLogin', 'limit-1', 'wrong')).status, 401);
  assert.equal((await call('svcLogin', 'LIMIT-1', 'password1')).status, 200);
  assert.equal((await call('svcLogin', 'LIMIT-1', 'wrong')).status, 401);
  assert.equal((await call('svcLogin', 'LIMIT-1', 'wrong')).status, 401);
  assert.equal((await call('svcLogin', 'LIMIT-1', 'password1')).status, 429);
  now += 501;
  assert.equal((await call('svcLogin', 'LIMIT-1', 'password1')).status, 200);
  const concurrentFailures = await Promise.all(
    Array.from({length: 6}, () => call('svcLogin', 'LIMIT-1', 'wrong'))
  );
  assert.ok(concurrentFailures.every(response => [401, 429].includes(response.status)));
  assert.ok(concurrentFailures.some(response => response.status === 401));
  assert.equal((await call('svcLogin', 'LIMIT-1', 'password1')).status, 429);
});
