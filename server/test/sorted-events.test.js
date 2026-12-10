import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { sortedEvents, chronologicalEvents } from '../src/sorted-events.js';

async function withTemp(run) {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'event-sort-test-'));
  try { await run(tempRoot); }
  finally { await rm(tempRoot, { recursive: true, force: true }); }
}

test('external sorting preserves order and stable ties across many batches', async () => {
  await withTemp(async tempRoot => {
    const rows = Array.from({ length: 123 }, (_, id) => ({ id, value: (id * 29) % 13 }));
    const expected = [...rows].sort((a, b) => a.value - b.value);
    const actual = [];
    for await (const row of sortedEvents(rows, row => row, (a, b) => a.value - b.value, { chunkSize: 7, tempRoot })) actual.push(row);
    assert.deepEqual(actual, expected);
    assert.deepEqual(await readdir(tempRoot), []);
  });
});

test('event sorting filters invalid rows and cleans temporary files after failure or early return', async () => {
  await withTemp(async tempRoot => {
    const source = [3, 1, null, 2, 4];
    const values = [];
    for await (const row of sortedEvents(source, row => row, (a, b) => a - b, { chunkSize: 2, tempRoot })) {
      values.push(row);
      break;
    }
    assert.deepEqual(values, [1]);
    assert.deepEqual(await readdir(tempRoot), []);
    await assert.rejects(async () => {
      for await (const row of sortedEvents(source, row => {
        if (row === 4) throw new Error('source failed');
        return row;
      }, (a, b) => a - b, { chunkSize: 2, tempRoot })) void row;
    }, /source failed/);
    assert.deepEqual(await readdir(tempRoot), []);
  });
});

test('chronological sorting applies original tie rules to a complete timestamp group', async () => {
  await withTemp(async tempRoot => {
    const rows = Array.from({ length: 99 }, (_, id) => ({ id: String(id), _time: { ms: id % 3 } }));
    const compare = (a, b) => a._time.ms - b._time.ms || a.id.localeCompare(b.id);
    const actual = [];
    for await (const row of chronologicalEvents(rows, row => row, compare, { chunkSize: 5, tempRoot })) actual.push(row);
    assert.deepEqual(actual, [...rows].sort(compare));
    assert.deepEqual(await readdir(tempRoot), []);
  });
});
