import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readLocationSheet, readProductivityBatches, PRODUCTIVITY_HEADERS } from '../src/lib/xlsx.js';

function csvFile(contents) {
  const file = new Blob([contents], { type: 'text/csv' });
  Object.defineProperty(file, 'name', { value: 'locations.csv' });
  return file;
}

function chunkedProductivityCsv(contents, chunkSize = 5) {
  const bytes = new TextEncoder().encode(contents);
  return {
    name: 'productivity.csv',
    stream() {
      let offset = 0;
      return new ReadableStream({
        pull(controller) {
          if (offset >= bytes.length) {
            controller.close();
            return;
          }
          const end = Math.min(offset + chunkSize, bytes.length);
          controller.enqueue(bytes.slice(offset, end));
          offset = end;
        }
      });
    }
  };
}

async function collectBatches(batches) {
  const result = [];
  for await (const batch of batches) result.push(batch);
  return result;
}

test('location importer reads the sample CSV columns in their required order', async () => {
  const rows = await readLocationSheet(csvFile(
    'Location Code,Location Type,Area\n' +
    'AR18P1,Put Away / Replen Staging,Hazardous Storage\n' +
    'WS22P1,Put Away / Replen Staging,Wide Aisle East\n'
  ));
  assert.deepEqual(rows, [
    { row: 2, locationCode: 'AR18P1', locationType: 'Put Away / Replen Staging', area: 'Hazardous Storage' },
    { row: 3, locationCode: 'WS22P1', locationType: 'Put Away / Replen Staging', area: 'Wide Aisle East' }
  ]);
});

test('location importer rejects headers in a different order', async () => {
  await assert.rejects(
    readLocationSheet(csvFile('Area,Location Code,Location Type\nA,B,C')),
    /Use these columns in this order/
  );
});

test('productivity importer reads every column in the supplied order', async () => {
  const batches = await collectBatches(readProductivityBatches(csvFile(
    PRODUCTIVITY_HEADERS.join(',') + '\n' +
    '09/10/2026 21:53:14,P08393,Eduard Tischler,4365461,Put Away,MovementCompleted,Movement Completed,DREA8272,Alternator,WANS,WN18-009-F,D591098,16,16\n'
  )));
  assert.equal(batches.length, 1);
  assert.equal(batches[0].total, 1);
  const [row] = batches[0].items;
  assert.deepEqual(row, {
    row: 2, time: '09/10/2026 21:53:14', employeeNumber: 'P08393', employeeName: 'Eduard Tischler',
    movement: '4365461', movementType: 'Put Away', action: 'MovementCompleted', description: 'Movement Completed',
    productCode: 'DREA8272', product: 'Alternator', fromLocation: 'WANS', toLocation: 'WN18-009-F',
    lpn: 'D591098', qtyToMove: '16', qtyMoved: '16'
  });
});

test('productivity importer rejects columns in a different order', async () => {
  await assert.rejects(collectBatches(readProductivityBatches(csvFile('User Name,Time\nP08393,09/10/2026'))), /exact order/);
});

test('productivity importer validates the full CSV before yielding an upload batch', async () => {
  const csv = PRODUCTIVITY_HEADERS.join(',') + '\n' +
    '09/10/2026 21:53:14,P08393,Eduard Tischler,4365461,Put Away,MovementCompleted,Movement Completed,DREA8272,Alternator,WANS,WN18-009-F,D591098,16,16\n' +
    '"incomplete quoted field';
  const batches = readProductivityBatches(chunkedProductivityCsv(csv), 1);
  await assert.rejects(batches.next(), /invalid quoting/);
});

test('productivity CSV batches retain exact totals and parse quoted newlines', async () => {
  const csv = PRODUCTIVITY_HEADERS.join(',') + '\r\n' +
    '09/10/2026 21:53:14,P08393,"Eduard, Tischler",4365461,Put Away,MovementCompleted,"Movement\r\nCompleted",DREA8272,Alternator,WANS,WN18-009-F,D591098,16,16\r\n' +
    '\r\n' +
    '10/10/2026 08:00:00,P08394,Second Operator,4365462,Put Away,MovementCompleted,Movement Completed,DREA8272,Alternator,WANS,WN18-009-F,D591099,1,1';
  const batches = await collectBatches(readProductivityBatches(chunkedProductivityCsv(csv), 1));
  assert.equal(batches.length, 2);
  assert.deepEqual(batches.map(batch => batch.total), [2, 2]);
  assert.deepEqual(batches.map(batch => batch.items[0].row), [2, 4]);
  assert.equal(batches[0].items[0].employeeName, 'Eduard, Tischler');
  assert.equal(batches[0].items[0].description, 'Movement\r\nCompleted');
});

test('productivity Excel workbooks still import as bounded batches', async () => {
  const bytes = readFileSync(new URL('./fixtures/spreadsheets/productivity.xlsx', import.meta.url));
  const file = new Blob([bytes]);
  Object.defineProperty(file, 'name', { value: 'productivity.xlsx' });
  const batches = await collectBatches(readProductivityBatches(file, 1));
  assert.deepEqual(batches.map(batch => batch.total), [2, 2]);
  assert.deepEqual(batches.map(batch => batch.items[0].row), [2, 3]);
});
