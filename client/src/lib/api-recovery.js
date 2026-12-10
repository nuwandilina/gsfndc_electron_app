// Only a read-only session probe is retried. Never replay the interrupted action.
export async function probeApiConnection({
  token,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8000,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout
} = {}) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl('/api/rpc/svcAccountForToken', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify({ args: [] }),
          cache: 'no-store',
          signal: controller.signal
        });
        const body = await response.json();
        if (response.status >= 500 || !body ||
            (!Object.hasOwn(body, 'result') && !Object.hasOwn(body, 'error'))) {
          throw new Error('The API is temporarily unavailable.');
        }
        return body;
      })(),
      new Promise((_, reject) => {
        timer = setTimer(() => {
          controller.abort();
          reject(new Error('The connection probe timed out.'));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimer(timer);
  }
}

export async function recoverApiConnection({
  token,
  probe = probeApiConnection,
  wait = ms => new Promise(resolve => globalThis.setTimeout(resolve, ms))
} = {}) {
  const delays = [1000, 2000, 4000, 5000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await probe({ token });
    } catch (error) {
      if (attempt === delays.length) throw error;
      await wait(delays[attempt]);
    }
  }
}
