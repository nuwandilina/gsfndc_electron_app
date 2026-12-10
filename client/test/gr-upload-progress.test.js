import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/actions.js', import.meta.url), 'utf8');
const importer = source.slice(source.indexOf('async function runResumableImport('), source.indexOf('async function requireAccount('));
const action = source.slice(source.indexOf('  importGrActivity() {'), source.indexOf('  searchGrActivity()'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const saved = { created: 1, duplicates: 0, errorCount: 0, errors: [] };

function harness({ reader, rpc }) {
  const S = { grActivityFile: { name: 'gr.csv' }, grProcessingData: {} };
  const states = [], errors = [], calls = [], flashes = [];
  const context = vm.createContext({
    S, Promise, crypto: { randomUUID: () => 'gr-upload-id' },
    readGrActivityBatches: reader,
    rpc: async (...args) => { calls.push(args); return rpc(...args); },
    update: () => states.push(S.grActivityProgress ? { ...S.grActivityProgress } : null),
    flash: (...args) => flashes.push(args),
    handleError: error => errors.push(error),
    act: () => { throw new Error('GR progress must not be covered by a blocking overlay'); }
  });
  vm.runInContext(`${importer}\nconst UI={${action}};globalThis.actions=UI;`, context);
  return { S, states, errors, calls, flashes, upload: () => context.actions.importGrActivity() };
}

test('GR upload exposes reading, checking, row progress and final totals without a blocking overlay', async () => {
  let finishParsing, finishFirstBatch, finishSecondBatch;
  const parsing = new Promise(resolve => { finishParsing = resolve; });
  const firstBatch = new Promise(resolve => { finishFirstBatch = resolve; });
  const secondBatch = new Promise(resolve => { finishSecondBatch = resolve; });
  const h = harness({
    reader: async function* () {
      await parsing;
      yield { items: [{ row: 2 }, { row: 3 }], total: 3 };
      yield { items: [{ row: 4 }], total: 3 };
    },
    rpc: async (_name, _items, id) => id.endsWith(':0') ? firstBatch : secondBatch
  });
  const done = h.upload();
  assert.equal(h.S.grActivityProgress.phase, 'Reading file');
  assert.equal(h.upload(), undefined);
  finishParsing(); await tick();
  assert.equal(h.S.grActivityProgress.phase, 'Checking existing records');
  assert.equal(h.S.grActivityProgress.total, 3);
  assert.equal(h.upload(), undefined);
  finishFirstBatch({ ...saved, duplicates: 1 }); await tick();
  assert.equal(h.S.grActivityProgress.phase, 'Uploading');
  assert.equal(h.S.grActivityProgress.processed, 2);
  assert.equal(h.S.grActivityProgress.percent, 66);
  assert.equal(h.S.grActivityResult, null, 'no partial completion summary');
  assert.equal(h.upload(), undefined);
  finishSecondBatch({ created: 0, duplicates: 0, errorCount: 1, errors: ['Row 4: invalid quantity'] });
  await done;
  assert.ok(h.states.some(state => state?.processed === 3 && state.percent === 100));
  assert.equal(h.S.grActivityProgress, null);
  assert.equal(h.S.grActivityImportSession, null);
  assert.equal(h.S.grProcessingData, null);
  assert.equal(h.S.grActivityResult.created, 1);
  assert.equal(h.S.grActivityResult.duplicates, 1);
  assert.equal(h.S.grActivityResult.errorCount, 1);
  assert.equal(h.S.grActivityResult.errors[0], 'Row 4: invalid quantity');
  assert.equal(h.calls.length, 2);
  assert.ok(h.calls.every(call => call[0] === 'svcImportGrActivity'));
  assert.equal(h.flashes.at(-1)[0], 'warning');
  assert.equal(h.errors.length, 0);
});

test('GR network failure preserves the unconfirmed batch and its ID without double-counting confirmed totals', async () => {
  const networkError = new Error('network unavailable');
  let attempts = 0, reads = 0;
  const h = harness({
    reader: async function* () {
      reads++;
      yield { items: [{ row: 2 }], total: 2 };
      yield { items: [{ row: 3 }], total: 2 };
    },
    rpc: async () => {
      if (++attempts === 2) throw networkError;
      return saved;
    }
  });
  await h.upload();
  assert.equal(h.S.grActivityProgress, null);
  assert.equal(h.errors[0], networkError);
  assert.equal(h.S.grActivityResult, null);
  assert.equal(h.S.grActivityImportSession.processed, 1);
  assert.equal(h.S.grActivityImportSession.pendingBatch.items[0].row, 3);
  await h.upload();
  assert.equal(h.calls[1][2], h.calls[2][2], 'retry must use the same request ID');
  assert.equal(h.calls[1][1], h.calls[2][1], 'retry must use the same payload');
  assert.notEqual(h.calls[0][2], h.calls[1][2]);
  assert.equal(reads, 1);
  assert.equal(h.S.grActivityImportSession, null);
  assert.equal(h.S.grActivityResult.created, 2);
});

test('invalid GR files clear loading and session and report the parsing error', async () => {
  const error = new Error('Use these columns in this exact order');
  const h = harness({
    reader: async function* () { throw error; },
    rpc: async () => { throw new Error('invalid rows must not be submitted'); }
  });
  await h.upload();
  assert.equal(h.S.grActivityProgress, null);
  assert.equal(h.S.grActivityImportSession, null);
  assert.equal(h.errors[0], error);
  assert.equal(h.calls.length, 0);
});

test('GR upload without a file shows the existing validation message', () => {
  const h = harness({});
  h.S.grActivityFile = null;
  h.upload();
  assert.deepEqual(h.flashes, [['danger', 'Choose a GR Activity Excel or CSV file first.']]);
  assert.equal(h.calls.length, 0);
});
