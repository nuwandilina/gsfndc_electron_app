import test from 'node:test';
import assert from 'node:assert/strict';
import { readGrActivityBatches, GR_ACTIVITY_HEADERS } from '../src/lib/xlsx.js';

function csvFile(contents) {
  const file = new Blob([contents], { type: 'text/csv' });
  Object.defineProperty(file, 'name', { value: 'gr-activity.csv' });
  return file;
}

async function collectBatches(batches) {
  const rows = [];
  for await (const batch of batches) rows.push(...batch.items);
  return rows;
}

test('GR Activity importer maps CSV columns and retains source row numbers', async () => {
  const rows = await collectBatches(readGrActivityBatches(csvFile(
    GR_ACTIVITY_HEADERS.join(',') + '\n' +
    '21/10/2026 11:22,Stock Received,92775,HEL6PG013114-411,Knock Sensor,Bay44,,Matthew Baker,34,1,1,D660402\n'
  )));
  assert.deepEqual(rows[0], {
    row: 2, time: '21/10/2026 11:22', type: 'Stock Received', booking: '92775',
    productCode: 'HEL6PG013114-411', product: 'Knock Sensor', bay: 'Bay44', userName: '',
    operatorName: 'Matthew Baker', bookingLineNo: '34', quantityBooked: '1',
    quantityReceived: '1', lpn: 'D660402'
  });
});

test('GR Activity importer rejects headers in a different order', async () => {
  await assert.rejects(collectBatches(readGrActivityBatches(csvFile('Type,Date\nStock Received,21/10/2026'))), /exact order/);
});
