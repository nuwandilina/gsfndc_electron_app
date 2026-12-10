import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
 defaultProductivityDashboardRange,
 productivityDashboardRangeError
} from '../src/lib/productivityDashboardRange.js';

test('default overall dashboard window covers a warehouse day from 06:00 to 06:00',()=>{
 assert.deepEqual(defaultProductivityDashboardRange(new Date(2026,10,10,14,30)),{
  from:'2026-11-09T06:00',
  to:'2026-11-10T06:00'
 });
});

test('date/time validation accepts a 24-hour window and rejects invalid or reversed values',()=>{
 assert.equal(productivityDashboardRangeError('2026-11-09T06:00','2026-11-10T06:00'),'');
 assert.match(productivityDashboardRangeError('2026-02-30T06:00','2026-03-01T06:00'),/valid/);
 assert.match(productivityDashboardRangeError('2026-11-10T06:00','2026-11-09T06:00'),/on or before/);
});

test('overall productivity controls send the selected date and time values',async()=>{
 const dashboard=await readFile(new URL('../src/pages/Dashboard.jsx',import.meta.url),'utf8');
 const actions=await readFile(new URL('../src/actions.js',import.meta.url),'utf8');
 assert.match(dashboard,/id="productivity_dashboard_from" className="form-control" type="datetime-local"/);
 assert.match(dashboard,/id="productivity_dashboard_to" className="form-control" type="datetime-local"/);
 assert.match(actions,/rpc\('svcProductivityDashboard', from, to\)/);
});
