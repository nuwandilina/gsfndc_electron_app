import test from 'node:test';
import assert from 'node:assert/strict';
import * as services from '../src/services.js';
import {MemoryStore} from '../src/store/memory.js';
import {MemoryStorage} from '../src/storage/memory.js';
import {seedStore} from '../src/store/schema.js';

async function fixture(){
 const store=new MemoryStore();
 services.configureServices(store,new MemoryStorage(),{iterations:1000});
 await seedStore(store);
 const {account}=await services.svcRegister({username:'ROOT',employeeNumber:'ROOT',employeeName:'Admin',telephone:'1',email:'root@example.com',password:'password1'});
 for(const [number,shift] of [['DAY','06:00-14:00'],['NIGHT','22:00-06:00'],['OTHER','']]){
  await store.setDoc('employees',number,{username:number,employee_number:number,employee_name:number,shift_time:shift,user_role:'MANAGER'});
 }
 let sequence=0;
 const add=async(employee,date,time,movement,type,action)=>{
  const id=String(++sequence);
  // Intentionally incorrect stored date: timestamps remain the source of truth.
  await store.setDoc('productivity',id,{id,employee_number:employee,employee_name:employee,activity_date:'2000-01-01',activity_time:`${date} ${time}`,movement_id:movement,movement_type:type,action,from_location:'A',to_location:'B',qty_moved:5});
 };
 for(const [employee,date,time,movement,type,action] of [
  ['DAY','12/10/2026','23:50:00','CROSS','Put Away','MovementStarted'],
  ['DAY','13/10/2026','06:10:00','CROSS','Put Away','MovementCompleted'],
  ['DAY','13/10/2026','06:20:01','P2','Put Away','MovementStarted'],
  ['DAY','13/10/2026','06:25:00','P2','Put Away','MovementPartMoved'],
  ['DAY','13/10/2026','06:26:00','P2','Put Away','MovementCompleted'],
  ['DAY','13/10/2026','06:30:00','CANCEL','Transfer','MovementStarted'],
  ['DAY','13/10/2026','06:31:00','CANCEL','Transfer','MovementCancelled'],
  ['DAY','13/10/2026','06:40:00','S1','SHU Consolidation','MovementCompleted'],
  ['DAY','13/10/2026','06:40:00','S1','SHU Consolidation','MovementCompleted'],
  ['DAY','13/10/2026','06:50:01','S2','SHU Consolidation','MovementCompleted'],
  ['DAY','13/10/2026','07:00:00','P2','Put Away','MovementStarted'],
  ['DAY','13/10/2026','07:02:00','P2','Put Away','MovementCompleted'],
  ['NIGHT','13/10/2026','22:10:00','N1','Replenishment','MovementStarted'],
  ['NIGHT','13/10/2026','22:20:00','N1','Replenishment','MovementCompleted'],
  ['NIGHT','14/10/2026','05:20:00','N2','Replenishment','MovementStarted'],
  ['NIGHT','14/10/2026','05:30:00','N2','Replenishment','MovementCompleted'],
  ['OTHER','13/10/2026','10:00:00','T1','Transfer','MovementCompleted']
 ])await add(employee,date,time,movement,type,action);
 return {store,account,add};
}

// Independent projection of the existing full report, including every dashboard
// field. This catches drift between the full and dashboard-only event paths.
function expectedSummary(full){
 const types=[...new Set(full.hourlyCounts.map(row=>row.movement_type))].sort((a,b)=>a.localeCompare(b));
 const typeTotals=types.map(label=>({label,value:full.hourlyCounts.filter(row=>row.movement_type===label).reduce((sum,row)=>sum+row.hours.reduce((a,b)=>a+b,0),0)}));
 const numbers=[...new Set(full.hourlyCounts.map(row=>row.employee_number))];
 const employee=(number,rows)=>({employee_number:number,employee_name:rows[0].employee_name,total:rows.reduce((sum,row)=>sum+row.hours.reduce((a,b)=>a+b,0),0)});
 const label=row=>row.employee_name?`${row.employee_name} (${row.employee_number})`:String(row.employee_number);
 const rank=rows=>rows.sort((a,b)=>b.total-a.total||label(a).localeCompare(label(b)));
 const topEmployees=rank(numbers.map(number=>employee(number,full.hourlyCounts.filter(row=>row.employee_number===number)))).slice(0,10).map(row=>({...row,label:label(row)}));
 const topEmployeesByType=[...new Set(full.hourlyCounts.map(row=>row.movement_type))].map(movement_type=>{
  const rows=full.hourlyCounts.filter(row=>row.movement_type===movement_type);
  return {movement_type,employees:rank(rows.map(row=>employee(row.employee_number,[row]))).slice(0,15).map(row=>({...row,label:label(row)}))};
 });
 const gapEmployees=[...new Set(full.betweenMovementDetails.map(row=>row.employee_number))].map(number=>{
  const gaps=full.betweenMovementDetails.filter(row=>row.employee_number===number);
  return {employee_number:number,employee_name:gaps[0].employee_name,gaps:gaps.length,longGaps:gaps.filter(row=>row.gap_seconds>300).length,
   over10:gaps.filter(row=>row.gap_seconds>600).length,highest:Math.max(...gaps.map(row=>row.gap_seconds))};
 });
 return {from:full.from,to:full.to,totalMovements:typeTotals.reduce((sum,row)=>sum+row.value,0),activeEmployees:numbers.length,
  longGapCount:gapEmployees.reduce((sum,row)=>sum+row.longGaps,0),typeTotals,
  hourlyCounts:Array.from({length:24},(_,hour)=>({hour,values:types.map(type=>full.hourlyCounts.filter(row=>row.movement_type===type).reduce((sum,row)=>sum+row.hours[hour],0))})),
  idealTimeByOperator:gapEmployees.map(row=>({employee_number:row.employee_number,employee_name:row.employee_name,operator:label(row),over5Minutes:row.longGaps,over10Minutes:row.over10,highestGapSeconds:row.highest}))
   .sort((a,b)=>b.over5Minutes-a.over5Minutes||b.over10Minutes-a.over10Minutes||b.highestGapSeconds-a.highestGapSeconds||a.operator.localeCompare(b.operator)),
  topEmployees,topEmployeesByType,
  longGapEmployees:gapEmployees.filter(row=>row.longGaps).map(({over10,highest,...row})=>({...row,share:row.longGaps/row.gaps*100,label:label(row)}))
   .sort((a,b)=>b.longGaps-a.longGaps||a.label.localeCompare(b.label)).slice(0,10)};
}

test('dashboard summary matches all fields of the full historical calculation without fetching unused details',async()=>{
 const {store,account}=await fixture();
 for(const [from,to] of [['2026-10-13','2026-10-13'],['2026-10-12','2026-10-14'],['2026-01-01','2026-01-01']]){
  const full=await services.svcOperatorProductivity(account,from,to,'*');
  let locationReads=0,fields;
  const list=store.list.bind(store),scan=store.scan.bind(store);
  store.list=async(c,...args)=>{if(c==='locations')locationReads++;return list(c,...args);};
  store.scan=function(c,f,projection){if(c==='productivity')fields=projection;return scan(c,f,projection);};
  assert.deepEqual(await services.svcProductivityDashboard(account,from,to),expectedSummary(full));
  assert.equal(locationReads,0);
  assert.ok(!fields.includes('from_location'));
  assert.ok(!fields.includes('qty_moved'));
  store.list=list;store.scan=scan;
 }
});

test('dashboard date/time filters include the selected end minute and keep overnight gaps in range',async()=>{
 const {account,add}=await fixture();
 for(const [time,movement] of [['06:06:00','T6-A'],['06:06:59','T6-B'],['06:07:00','T7']]){
  await add('OTHER','13/10/2026',time,movement,'Transfer','MovementCompleted');
 }
 const minute=await services.svcProductivityDashboard(account,'2026-10-13T06:06','2026-10-13T06:06');
 assert.equal(minute.totalMovements,2);
 assert.equal(minute.typeTotals.find(item=>item.label==='Transfer').value,2);
 assert.equal(minute.from,'2026-10-13T06:06');
 assert.equal(minute.to,'2026-10-13T06:06');

 const overnight=await services.svcProductivityDashboard(account,'2026-10-13T22:00','2026-10-14T06:00');
 assert.equal(overnight.totalMovements,2);
 assert.ok(overnight.idealTimeByOperator.some(item=>item.employee_number==='NIGHT'));
 assert.equal(overnight.from,'2026-10-13T22:00');
 assert.equal(overnight.to,'2026-10-14T06:00');
});

test('dashboard rejects invalid, mixed, or reversed date/time windows',async()=>{
 const {account}=await fixture();
 await assert.rejects(services.svcProductivityDashboard(account,'2026-10-13T25:00','2026-10-14T06:00'),/valid From date and time/);
 await assert.rejects(services.svcProductivityDashboard(account,'2026-10-13T06:00','2026-10-14'),/both a From and To date and time/);
 await assert.rejects(services.svcProductivityDashboard(account,'2026-10-14T06:00','2026-10-13T06:00'),/on or before/);
});

test('dashboard coalesces manager requests, rechecks permissions, and invalidates after employee and import changes',async()=>{
 const {store,account}=await fixture();
 let scans=0;
 const scan=store.scan.bind(store);
 store.scan=function(c,...args){if(c==='productivity')scans++;return scan(c,...args);};
 const manager={username:'DAY'};
 const [first,second]=await Promise.all([services.svcProductivityDashboard(account,'2026-10-13','2026-10-13'),services.svcProductivityDashboard(manager,'2026-10-13','2026-10-13')]);
 assert.deepEqual(first,second);assert.equal(scans,1);
 await store.updateDoc('employees','DAY',{user_role:'NORMAL_USER'});
 await assert.rejects(services.svcProductivityDashboard(manager,'2026-10-13','2026-10-13'),error=>error.code===403);
 assert.equal(scans,1);
 await services.svcUpdateEmployee(account,'NIGHT',{employeeNumber:'NIGHT',username:'NIGHT',employeeName:'NIGHT',role:'MANAGER',shift:'',shiftTime:''});
 await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13');
 assert.equal(scans,2);
 const imported=await services.svcImportProductivity(account,[{row:2,time:'13/10/2026 11:00:00',employeeNumber:'ROOT',employeeName:'Admin',movement:'NEW',movementType:'Transfer',action:'MovementCompleted',qtyMoved:'1'}]);
 assert.equal(imported.created,1);
 const updated=await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13');
 assert.equal(updated.totalMovements,first.totalMovements+1);
 assert.ok(scans>=3);
});

test('dashboard does not cache failed calculations or accept invalid date windows',async()=>{
 const {store,account}=await fixture();
 const scan=store.scan.bind(store);
 let fail=true;
 store.scan=function(c,...args){if(c==='productivity'&&fail){fail=false;throw new Error('database unavailable');}return scan(c,...args);};
 await assert.rejects(services.svcProductivityDashboard(account,'2026-10-13','2026-10-13'),/database unavailable/);
 assert.ok((await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13')).totalMovements>0);
 await assert.rejects(services.svcProductivityDashboard(account,'bad','bad'));
 await assert.rejects(services.svcProductivityDashboard(account,'2026-10-14','2026-10-13'));
});

test('dashboard retains the existing freshness limit for external database writes',async()=>{
 const {account,add}=await fixture();
 const realNow=Date.now;
 let now=realNow();
 Date.now=()=>now;
 try{
  const first=await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13');
  await add('OTHER','13/10/2026','12:00:00','EXTERNAL','Transfer','MovementCompleted');
  assert.equal((await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13')).totalMovements,first.totalMovements);
  now+=60001;
  assert.equal((await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13')).totalMovements,first.totalMovements+1);
 }finally{Date.now=realNow;}
});

async function movementFixture(){
 const data=await fixture();
 for(const row of await data.store.list('productivity')){
  const date=row.activity_time.slice(0,10).split('/').reverse().join('-');
  await data.store.updateDoc('productivity',row.id,{activity_date:date});
 }
 await data.store.updateDoc('employees','DAY',{shift:'Day',reporting_line:'TL-1'});
 await data.store.updateDoc('employees','NIGHT',{shift:'Night',reporting_line:'TL-2'});
 return data;
}

test('movement reports coalesce manager loads and normalize status sets without mixing other filters',async()=>{
 const {store,account}=await movementFixture();
 const scan=store.scan.bind(store);
 let scans=0;
 store.scan=function(c,...args){if(c==='productivity')scans++;return scan(c,...args);};
 const report=()=>services.svcMovementProductivityReport(account,'2026-10-13');
 const [first,second]=await Promise.all([report(),services.svcMovementProductivityReport({username:'OTHER'},'2026-10-13')]);
 assert.deepEqual(first,second);assert.equal(scans,2);
 assert.deepEqual(await report(),first);assert.equal(scans,2);
 const filterA={activityStatuses:['MovementCompleted','MovementPartMoved']};
 const filterB={activityStatuses:['MovementPartMoved','MovementCompleted','MovementCompleted']};
 assert.deepEqual(
  await services.svcMovementProductivityReport(account,'2026-10-13',filterA),
  await services.svcMovementProductivityReport(account,'2026-10-13',filterB)
 );
 assert.equal(scans,3);
 for(const filters of [{teamLeader:'TL-1'},{shiftType:'Night'},{startHour:22,endHour:23}]){
  const filtered=await services.svcMovementProductivityReport(account,'2026-10-13',filters);
  assert.ok(filtered.operators.length<first.operators.length);
  // Scanner Ideal Time historically ignores these filters: keep that behavior.
  assert.deepEqual(filtered.scannerIdealTimeByHour,first.scannerIdealTimeByHour);
  assert.deepEqual(filtered.scannerIdealTimeByOperator,first.scannerIdealTimeByOperator);
 }
 assert.equal(scans,6);
 await services.svcMovementProductivityReport(account,'2026-10-14');
 assert.equal(scans,8);
 await store.updateDoc('employees','OTHER',{user_role:'NORMAL_USER'});
 await assert.rejects(services.svcMovementProductivityReport({username:'OTHER'},'2026-10-13'),error=>error.code===403);
 await assert.rejects(services.svcMovementProductivityReport(account,'2026-10-13',{endHour:24}));
 assert.equal(scans,8);
});

test('movement reports invalidate after employee edits and productivity imports',async()=>{
 const {store,account}=await movementFixture();
 const report=()=>services.svcMovementProductivityReport(account,'2026-10-13');
 const first=await report();
 await services.svcUpdateEmployee(account,'DAY',{employeeNumber:'DAY',username:'DAY',employeeName:'Renamed Operator',role:'MANAGER'});
 const renamed=await report();
 assert.equal(renamed.operators.find(row=>row.employeeNumber==='DAY').operatorName,'Renamed Operator');
 const imported=await services.svcImportProductivity(account,[{row:2,time:'13/10/2026 11:00:00',employeeNumber:'ROOT',employeeName:'Admin',movement:'IMPORTED',movementType:'Transfer',action:'MovementCompleted',qtyMoved:'7'}]);
 assert.equal(imported.created,1);
 const updated=await report();
 assert.equal(updated.hourTotals.reduce((sum,row)=>sum+row.count,0),first.hourTotals.reduce((sum,row)=>sum+row.count,0)+1);
 assert.equal(updated.operators.find(row=>row.employeeNumber==='ROOT').totalQty,7);
 await store.deleteDoc('employees','ROOT');
 await assert.rejects(report(),error=>error.code===401);
});

test('movement cache cannot extend the shared Ideal Time freshness deadline',async()=>{
 const {store,account,add}=await movementFixture();
 const realNow=Date.now;
 let now=realNow();
 Date.now=()=>now;
 try{
  await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13');
  now+=50000;
  const first=await services.svcMovementProductivityReport(account,'2026-10-13');
  await add('OTHER','13/10/2026','12:00:00','EXTERNAL-M','Transfer','MovementCompleted');
  const added=[...(await store.list('productivity'))].at(-1);
  await store.updateDoc('productivity',added.id,{activity_date:'2026-10-13'});
  now+=10001;
  const updated=await services.svcMovementProductivityReport(account,'2026-10-13');
  assert.equal(updated.hourTotals.reduce((sum,row)=>sum+row.count,0),first.hourTotals.reduce((sum,row)=>sum+row.count,0)+1);
 }finally{Date.now=realNow;}
});

test('movement reports recover from failed scans without caching the error',async()=>{
 const {store,account}=await movementFixture();
 const scan=store.scan.bind(store);
 let fail=true;
 store.scan=function(c,...args){if(c==='productivity'&&fail){fail=false;throw new Error('offline');}return scan(c,...args);};
 await assert.rejects(services.svcMovementProductivityReport(account,'2026-10-13'),/offline/);
 assert.ok((await services.svcMovementProductivityReport(account,'2026-10-13')).operators.length>0);
});

test('date context preserves prior movement state, legacy dates, timestamp ties and overnight gaps',async()=>{
 const {store,account,add}=await movementFixture();
 // Historical completion suppresses a repeated terminal without a new start.
 await add('DAY','01/10/2026','06:01:00','REUSED','Put Away','MovementCompleted');
 await add('DAY','13/10/2026','08:00:00','REUSED','Put Away','MovementCompleted');
 await add('DAY','01/10/2026','06:01:00','IRRELEVANT-TIE','Transfer','MovementStarted');
 // Noncanonical but valid timestamps must be conservatively included.
 await store.setDoc('productivity','iso',{id:'iso',employee_number:'OTHER',employee_name:'OTHER',movement_id:'ISO',movement_type:'Transfer',action:'MovementCompleted',activity_date:'2000-01-01',activity_time:'2026-10-13T09:00:00Z'});
 for(let i=0;i<1000;i++)await add('OTHER','01/09/2026','10:00:00','OLD-'+i,'Transfer','MovementCompleted');
 const expectedDashboard=await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13');
 const expectedMovement=await services.svcMovementProductivityReport(account,'2026-10-13');
 let fullScans=0,contextRows=0,contextTo;
 const scan=store.scan.bind(store);
 store.scan=async function*(collection,...args){if(collection==='productivity')fullScans++;yield* scan(collection,...args);};
 // Model the SQL selection while retaining input order. The PostgreSQL-specific
 // query is verified separately; the same event engine must produce parity.
 store.scanProductivityContext=async function*(from,to,fields){
  contextTo=to;
  const rows=await store.list('productivity');
  const identity=row=>JSON.stringify([row.employee_number,row.movement_id,String(row.movement_type||'').toLowerCase()]);
  const relevant=new Set(rows.filter(row=>{
   if(!/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(row.activity_time))return true;
   const date=row.activity_time.slice(0,10).split('/').reverse().join('-');
   return date>=from&&date<=to;
  }).map(identity));
  const times=new Set(rows.filter(row=>relevant.has(identity(row))).map(row=>row.activity_time));
  for(const row of rows)if(times.has(row.activity_time)){
   contextRows++;
   yield Object.fromEntries(fields.map(field=>[field,row[field]]));
  }
 };
 services.configureServices(store,new MemoryStorage());
 assert.deepEqual(await services.svcProductivityDashboard(account,'2026-10-13','2026-10-13'),expectedDashboard);
 assert.equal(contextTo,'2026-10-14');
 assert.ok(contextRows<50,'irrelevant historical movements should not be transferred');
 assert.equal(fullScans,0);
 assert.deepEqual(await services.svcMovementProductivityReport(account,'2026-10-13'),expectedMovement);
 assert.equal(fullScans,1,'movement Count and Qty still use their existing eight-day window');
 const priorContextRows=contextRows;
 await services.svcOperatorProductivity(account,'2026-10-13','2026-10-13','*');
 assert.equal(contextRows,priorContextRows,'full Operator Productivity keeps its original history path');
});
