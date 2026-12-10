import test from 'node:test';
import assert from 'node:assert/strict';
import tabularjs from 'tabularjs';
import { exportOperatorProductivityToExcel, saveLocationTemplate } from '../src/lib/xlsx.js';

async function captureDownload(action) {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let blob;
  globalThis.document = {
    createElement() {
      return { click() {}, remove() {} };
    },
    body: { appendChild() {} }
  };
  globalThis.window = { setTimeout() {} };
  URL.createObjectURL = value => {
    blob = value;
    return 'blob:spreadsheet-test';
  };
  URL.revokeObjectURL = () => {};
  try {
    const fileName = action();
    return { fileName, workbook: await tabularjs(await blob.arrayBuffer(), { extension: 'xlsx' }) };
  } finally {
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
}

function trimTrailingBlanks(rows) {
  return rows.map(row => {
    const values = [...row];
    while (values.length && values.at(-1) === '') values.pop();
    return values;
  });
}

test('location template workbook keeps its original worksheet and sample rows', async () => {
  const { fileName, workbook } = await captureDownload(saveLocationTemplate);
  assert.equal(fileName, 'location-import-template.xlsx');
  assert.equal(workbook.worksheets[0].worksheetName, 'Locations');
  assert.deepEqual(workbook.worksheets[0].data, [
    ['Location Code', 'Location Type', 'Area'],
    ['AR18P1', 'Put Away / Replen Staging', 'Hazardous Storage']
  ]);
});

test('operator productivity workbook keeps its sheet order and cell data', async () => {
  const { fileName, workbook } = await captureDownload(() => exportOperatorProductivityToExcel({
    hourlyCounts: [{ movement_type: 'Put Away', hours: Array.from({ length: 24 }, (_, hour) => hour === 8 ? 1 : 0) }],
    movementDurations: [{ movement_type: 'Put Away', count: 1, average_seconds: 60 }],
    operatorTargetHourlyRows: [{ hour: 8, fromLocationType: 'Bulk', toLocationType: 'Pick Face', proposedTarget: 10, achievedTarget: 12 }],
    betweenMovementDetails: [{ gap_seconds: 300, completed_at: '21/10/2026 08:30:00', next_at: '21/10/2026 08:35:00' }],
    movementCountDetails: [{ from_location_type: 'Bulk', to_location_type: 'Pick Face' }]
  }, { number: 'E1001', name: 'Jane Smith', shift: 'Day' }, '2026-10-01', '2026-10-31'));

  assert.match(fileName, /^operator-productivity-E1001-2026-10-01-to-2026-10-31-/);
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.worksheetName), [
    'Hourly Movement Count', 'Average Movement Duration', 'Operator Target by Hour',
    'Ideal Time Between', 'Location Type Movement Count'
  ]);
  assert.deepEqual(trimTrailingBlanks(workbook.worksheets[0].data.slice(0, 8)), [
    ['Employee', 'E1001 — Jane Smith'],
    ['Shift', 'Day'],
    ['Shift Time'],
    ['From', '2026-10-01'],
    ['To', '2026-10-31'],
    [],
    ['Hour', 'Put Away', 'Total'],
    ['08:00 - 09:00', 1, 1]
  ]);
  assert.deepEqual(workbook.worksheets[1].data.at(-1), ['Total', 1, '', '']);
  assert.deepEqual(workbook.worksheets[2].data.at(-1), ['08:00 - 09:00', 'Bulk → Pick Face', 10, 12]);
  assert.deepEqual(workbook.worksheets[4].data.at(-1), ['Total', '', 1]);
});

test('GR Activity productivity workbook keeps its dedicated receivings output', async () => {
  const { workbook } = await captureDownload(() => exportOperatorProductivityToExcel({
    hourlyCounts: [],
    movementDurations: [],
    operatorTargetHourlyRows: [],
    betweenMovementDetails: [],
    movementCountDetails: [],
    bayCounts: [{ bay: 'Bay44', count: 3 }]
  }, { number: 'E1001', name: 'Jane Smith' }, '', '', true));

  assert.deepEqual(workbook.worksheets.map(sheet => sheet.worksheetName), [
    'Hourly Movement Count', 'Average Movement Duration', 'Ideal Time Between', 'Bay Receivings'
  ]);
  assert.deepEqual(workbook.worksheets[3].data.at(-1), ['Total', 3]);
});
