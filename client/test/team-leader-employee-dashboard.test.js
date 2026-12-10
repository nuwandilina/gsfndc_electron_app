import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('employee operations dashboard hides only the two requested charts for team leaders',async()=>{
 const source=await readFile(new URL('../src/pages/Dashboard.jsx',import.meta.url),'utf8');
 const dashboard=source.slice(source.indexOf('function employeeDashboard()'),source.indexOf('function analytics('));
 assert.match(dashboard,/const list = S\.workforce \|\| \[\], leader = S\.account\.role === ROLE\.TEAM_LEADER/);
 assert.match(dashboard,/\{!leader \? <div className="col-lg-6"><div className="m-card"><h2>Team size by reporting line<\/h2>/);
 assert.match(dashboard,/<div className=\{leader \? 'col-lg-12' : 'col-lg-6'\}><div className="m-card"><h2>Core \/ Agency<\/h2>/);
 assert.match(dashboard,/\{!leader \? <section className="m-card attendance-coverage-card"/);
 assert.match(dashboard,/Employees by shift/);
 assert.match(dashboard,/Skill \/ Task/);
 assert.match(dashboard,/Finance/);
});
