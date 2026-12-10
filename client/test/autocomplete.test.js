import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutocomplete } from '../src/lib/autocomplete.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 10));
test('autocomplete debounces requests and ignores responses after selection or newer typing', async () => {
  const pending = new Map(), calls = [], states = [];
  const control = createAutocomplete({ delay: 1,
    fetchSuggestions(query) { calls.push(query); return new Promise(resolve => pending.set(query, resolve)); },
    onChange: (matches, status) => states.push({ matches, status })
  });
  control.search('old'); await tick();
  control.search('new'); await tick();
  pending.get('new')(['New']); await tick();
  pending.get('old')(['Old']); await tick();
  assert.deepEqual(states.at(-1), { matches: ['New'], status: 'ready' });
  control.search('selected'); await tick(); control.cancel();
  pending.get('selected')(['Should not reopen']); await tick();
  assert.deepEqual(states.at(-1), { matches: [], status: '' });
  control.search('cancelled'); control.search('final'); await tick();
  assert.ok(!calls.includes('cancelled'));
  pending.get('final')([]); await tick();
  assert.equal(states.at(-1).status, 'empty');
});

test('autocomplete shows errors and makes no request for blank queries', async () => {
  let calls = 0, status;
  const control = createAutocomplete({ delay: 1,
    async fetchSuggestions() { calls++; throw new Error('offline'); },
    onChange: (_, value) => { status = value; }
  });
  control.search('  '); await tick(); assert.equal(calls, 0);
  control.search('x'); await tick(); assert.equal(status, 'error');
});
