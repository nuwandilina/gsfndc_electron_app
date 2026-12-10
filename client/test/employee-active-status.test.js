import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('employee active status editor, report, and dashboard expose inactive details',async()=>{
 const [form,actions,report,dashboard]=await Promise.all([
  readFile(new URL('../src/pages/EditEmployees.jsx',import.meta.url),'utf8'),
  readFile(new URL('../src/actions.js',import.meta.url),'utf8'),
  readFile(new URL('../src/pages/EmployeeReport.jsx',import.meta.url),'utf8'),
  readFile(new URL('../src/pages/Dashboard.jsx',import.meta.url),'utf8')
 ]);
 assert.match(form,/id="ee_isActive" type="checkbox" defaultChecked=\{e\.isActive !== false\}/);
 assert.match(form,/id="ee_inactiveReason"[^>]+disabled=\{e\.isActive !== false\} required=\{e\.isActive === false\}/);
 assert.match(actions,/employeeStatusChanged\(\) \{\s*const active = \$\('ee_isActive'\)\.checked, reason = \$\('ee_inactiveReason'\)/);
 assert.match(actions,/isActive: \$\('ee_isActive'\)\.checked, inactiveReason: val\('ee_inactiveReason'\)/);
 assert.match(report,/field\('Status', e\.isActive === false \? 'Inactive' : 'Active'\)/);
 assert.match(report,/field\('Inactive reason', e\.inactiveReason\)/);
 assert.match(dashboard,/statCard\('Inactive employees', list\.filter\(e => e\.isActive === false\)\.length/);
});
