import test from 'node:test';
import assert from 'node:assert/strict';
import { rpc, resolveConfirmation, reconnectApi, resumeApiConnection, S, K } from '../src/lib/runtime.js';

const NETWORK_ERROR_MESSAGE = 'The server could not be reached. Check your connection and try again.';

async function withRequestMocks(fetchMock, run) {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalFlash = S.flash;
  const originalToken = S.token;
  const originalAccount = S.account;
  globalThis.fetch = fetchMock;
  globalThis.window = { setTimeout: callback => callback() };
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    S.flash = originalFlash;
    S.token = originalToken;
    S.account = originalAccount;
    if (S.confirmation) resolveConfirmation(false);
  }
}

function success(result = 'ok') {
  return { ok: true, json: async () => ({ result }) };
}

test('safe read-only RPCs retry one network failure exactly once', async () => {
  let calls = 0;
  await withRequestMocks(async () => {
    if (calls++ === 0) throw new TypeError('network unavailable');
    return success('employees');
  }, async () => {
    assert.equal(await rpc('svcListEmployees'), 'employees');
    assert.equal(calls, 2);
  });
});

test('read-only RPCs stop after two retries', async () => {
  let calls = 0;
  await withRequestMocks(async () => {
    calls++;
    throw new TypeError('network unavailable');
  }, async () => {
    await assert.rejects(rpc('svcListEmployees'), error => {
      assert.equal(error.code, 503);
      assert.equal(error.appMessage, NETWORK_ERROR_MESSAGE);
      return true;
    });
    assert.equal(calls, 3);
  });
});

test('attendance, incident, and other write RPCs are never replayed', async () => {
  const writeRpcs = [
    'svcAddArea', 'svcAddAttendanceStatus', 'svcAddShift', 'svcChangePassword',
    'svcCreateEmployee', 'svcDeleteArea', 'svcDeleteAttendanceStatus', 'svcDeleteEmployee',
    'svcDeleteIncident', 'svcDeleteShift', 'svcEndSession', 'svcImportEmployees',
    'svcReviewIncident', 'svcSaveAttendance', 'svcSaveIncident', 'svcSaveTeamLeaderBudget', 'svcSavePlanningModelValues',
    'svcUpdateAttendanceStatus', 'svcUpdateEmployee', 'svcUpdateIncident'
  ];

  let calls = 0;
  await withRequestMocks(async () => {
    calls++;
    throw new TypeError('network unavailable');
  }, async () => {
    for (const name of writeRpcs) {
      calls = 0;
      const request = rpc(name);
      if (S.confirmation) resolveConfirmation(true);
      await assert.rejects(request, error => {
        assert.equal(error.code, 503, name);
        assert.equal(error.appMessage, NETWORK_ERROR_MESSAGE, name);
        return true;
      }, name);
      assert.equal(calls, 1, `${name} must not be replayed`);
    }
  });
});

test('concurrent actions after idle share one recovery and preserve the current page draft', async () => {
  const now = Date.now;
  const originalPage = S.page, originalAttendance = S.attendance;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let probes = 0, reads = 0;
  await withRequestMocks(async url => {
    if (url.endsWith('/svcAccountForToken')) {
      probes++;
      await gate;
      return success(null);
    }
    reads++;
    return success('loaded');
  }, async () => {
    try {
      S.token = 'test-session';
      S.account = { username: 'test' };
      S.page = 'attendance';
      S.attendance = [{ employeeNumber: 'test', status: 'P', attendanceTime: '08:45' }];
      const draft = S.attendance, account = S.account, contentKey = K.content;
      await rpc('svcListEmployees');
      const afterIdle = now() + 3 * 60 * 1000;
      Date.now = () => afterIdle;
      const first = rpc('svcListEmployees');
      const second = rpc('svcListShifts');
      assert.equal(S.apiReconnecting, true);
      assert.equal(probes, 1);
      assert.equal(reads, 1);
      release();
      assert.deepEqual(await Promise.all([first, second]), ['loaded', 'loaded']);
      assert.equal(S.apiReconnecting, false);
      assert.equal(reads, 3);
      assert.equal(S.page, 'attendance');
      assert.equal(S.attendance, draft);
      assert.equal(S.account, account);
      assert.equal(K.content, contentKey);
    } finally {
      release();
      Date.now = now;
      S.page = originalPage;
      S.attendance = originalAttendance;
    }
  });
});

test('Reconnect and returning to an errored tab recover without replaying writes or resetting state', async () => {
  const urls = [];
  await withRequestMocks(async url => {
    urls.push(url);
    return success(null);
  }, async () => {
    S.token = 'test-session';
    S.account = { username: 'test' };
    const account = S.account, contentKey = K.content;
    for (const recover of [reconnectApi, resumeApiConnection]) {
      S.flash = { type: 'danger', text: NETWORK_ERROR_MESSAGE };
      await recover();
      assert.equal(S.flash, null);
      assert.equal(S.apiReconnecting, false);
      assert.equal(S.account, account);
      assert.equal(S.token, 'test-session');
      assert.equal(K.content, contentKey);
    }
    assert.deepEqual(urls, ['/api/rpc/svcAccountForToken', '/api/rpc/svcAccountForToken']);
  });
});

test('an exhausted recovery unlocks the page and a later Reconnect can succeed', async () => {
  const originalSetTimeout = globalThis.setTimeout;
  let online = false, calls = 0;
  await withRequestMocks(async () => {
    calls++;
    if (!online) throw new TypeError('Offline');
    return success(null);
  }, async () => {
    // Keep probe deadlines real; accelerate only the retry delays.
    globalThis.setTimeout = (callback, ms) => originalSetTimeout(callback, ms === 8000 ? ms : 0);
    try {
      await assert.rejects(reconnectApi(), error => error.appMessage === NETWORK_ERROR_MESSAGE);
      assert.equal(calls, 5);
      assert.equal(S.apiReconnecting, false);
      online = true;
      await reconnectApi();
      assert.equal(calls, 6);
      assert.equal(S.apiReconnecting, false);
    } finally {
      globalThis.setTimeout = originalSetTimeout;
    }
  });
});

test('cancelling a delete or update confirmation prevents the write request', async () => {
  let calls = 0;
  await withRequestMocks(async () => {
    calls++;
    return success();
  }, async () => {
    for (const [name, destructive] of [['svcDeleteEmployee', true], ['svcUpdateEmployee', false]]) {
      const request = rpc(name, 'E-1');
      assert.equal(calls, 0);
      assert.equal(!!S.confirmation?.destructive, destructive);
      assert.ok(S.confirmation?.title);
      resolveConfirmation(false);
      await assert.rejects(request, error => error.confirmationCancelled === true);
      assert.equal(calls, 0);
      assert.equal(S.confirmation, null);
    }
  });
});

test('a successful request clears only the stale danger connection warning', async () => {
  await withRequestMocks(async () => success(), async () => {
    S.flash = { type: 'danger', text: NETWORK_ERROR_MESSAGE };
    await rpc('svcListEmployees');
    assert.equal(S.flash, null);

    S.flash = { type: 'success', text: NETWORK_ERROR_MESSAGE, n: 1 };
    await rpc('svcListEmployees');
    assert.deepEqual(S.flash, { type: 'success', text: NETWORK_ERROR_MESSAGE, n: 1 });

    S.flash = { type: 'danger', text: 'A different warning', n: 2 };
    await rpc('svcListEmployees');
    assert.deepEqual(S.flash, { type: 'danger', text: 'A different warning', n: 2 });
    S.flash = null;
  });
});
