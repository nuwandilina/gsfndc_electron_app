import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  readEmployeeSheet,
  readProductivityBatches,
  readGrActivityBatches,
  readLocationSheet
} from '../src/lib/xlsx.js';

function fixture(name, extension) {
  const bytes = readFileSync(new URL(`./fixtures/spreadsheets/${name}.${extension}`, import.meta.url));
  const file = new Blob([bytes]);
  Object.defineProperty(file, 'name', { value: `${name}.${extension}` });
  return file;
}

async function collectBatches(batches) {
  const result = [];
  for await (const batch of batches) result.push(batch);
  return result;
}

const employee = {
  row: 2, holidayTaken: '5', sick: '1', awol: '0', authorised: '2', holidayEntitled: '28',
  holidayLeft: '23', startDate: '2026-03-01', shift: 'Day', shiftTime: '06:00-14:00',
  employmentType: 'Core', finance: 'F1', skillTask: 'Picker', reportingLine: 'T1001',
  reportingManager: '', employeeNumber: 'E1001', employeeName: 'Jane Smith', telephone: '0123456789',
  contactEmail: 'jane.smith@example.com', role: 'NORMAL_USER', password: ''
};

const productivity = [
  {
    row: 2, time: '09/10/2026 21:53:14', employeeNumber: 'P08393', employeeName: 'Eduard Tischler',
    movement: '4365461', movementType: 'Put Away', action: 'MovementCompleted', description: 'Movement Completed',
    productCode: 'DREA8272', product: 'Alternator', fromLocation: 'WANS', toLocation: 'WN18-009-F',
    lpn: 'D591098', qtyToMove: '16', qtyMoved: '16'
  },
  {
    row: 3, time: '10/10/2026 08:00:00', employeeNumber: 'P08394', employeeName: 'Second Operator',
    movement: '4365462', movementType: 'Put Away', action: 'MovementCompleted', description: 'Movement Completed',
    productCode: 'DREA8272', product: 'Alternator', fromLocation: 'WANS', toLocation: 'WN18-009-F',
    lpn: 'D591099', qtyToMove: '1', qtyMoved: '1'
  }
];

const grActivity = {
  row: 2, time: '21/10/2026 11:22', type: 'Stock Received', booking: '92775',
  productCode: 'HEL6PG013114-411', product: 'Knock Sensor', bay: 'Bay44', userName: '',
  operatorName: 'Matthew Baker', bookingLineNo: '34', quantityBooked: '1',
  quantityReceived: '1', lpn: 'D660402'
};

const location = {
  row: 2, locationCode: 'AR18P1', locationType: 'Put Away / Replen Staging', area: 'Hazardous Storage'
};

for (const extension of ['xlsx', 'xls']) {
  test(`employee spreadsheet fixture preserves imported values from .${extension}`, async () => {
    assert.deepEqual(await readEmployeeSheet(fixture('employee', extension)), [employee]);
  });

  test(`productivity spreadsheet fixture preserves imported values from .${extension}`, async () => {
    const batches = await collectBatches(readProductivityBatches(fixture('productivity', extension), 1));
    assert.deepEqual(batches.map(batch => batch.total), [2, 2]);
    assert.deepEqual(batches.flatMap(batch => batch.items), productivity);
  });

  test(`GR Activity spreadsheet fixture preserves imported values from .${extension}`, async () => {
    const batches = await collectBatches(readGrActivityBatches(fixture('gr-activity', extension)));
    assert.deepEqual(batches.map(batch => batch.total), [1]);
    assert.deepEqual(batches.flatMap(batch => batch.items), [grActivity]);
  });

  test(`location spreadsheet fixture preserves imported values from .${extension}`, async () => {
    assert.deepEqual(await readLocationSheet(fixture('location', extension)), [location]);
  });
}
