import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/actions.js',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('function loadOverallProductivityData('),source.indexOf('/* Section refreshes'));

function harness(){
 let resolve,reject;
 const pending=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const calls=[],argumentsPassed=[];
 const S={account:{role:'MANAGER'},token:'session',page:'dashboard',
  productivityDashboardData:null,productivityDashboardLoading:false};
 const context=vm.createContext({
  S,Date,Promise,productivityDashboardRequestId:0,
  isManagerAccount:()=>true,currentDashboard:()=> 'employees',
   defaultProductivityDashboardRange:()=>({from:'2026-10-12T06:00',to:'2026-10-13T06:00'}),
  pad:value=>String(value).padStart(2,'0'),update:()=>{},
   rpc:(method,...args)=>{calls.push(method);argumentsPassed.push(args);return pending;},
  handleError:()=>calls.push('error'),
  loadMovementProductivityReport:()=>calls.push('movement'),
  UI:{loadGrProcessingDashboard:()=>calls.push('gr')}
 });
 vm.runInContext(functions,context);
  return {S,calls,argumentsPassed,resolve,reject,run:()=>context.preloadProductivityTabs()};
}

test('overall dashboard finishes before competing movement and GR preloads start',async()=>{
 const h=harness(),done=h.run();
 assert.deepEqual(h.calls,['svcProductivityDashboard']);
  assert.deepEqual(h.argumentsPassed[0],['2026-10-12T06:00','2026-10-13T06:00']);
 const data={totalMovements:12};
 h.resolve(data);await done;
 assert.equal(h.S.productivityDashboardData,data);
 assert.equal(h.S.productivityDashboardLoading,false);
 assert.deepEqual(h.calls,['svcProductivityDashboard','movement','gr']);
});

test('pending preloads do not start after sign-out or leaving the dashboard',async()=>{
 for(const leave of [h=>{h.S.token=null;},h=>{h.S.page='employees';}]){
  const h=harness(),done=h.run();
  leave(h);h.resolve({});await done;
  assert.deepEqual(h.calls,['svcProductivityDashboard']);
 }
});

test('failed dashboard preloads clear loading and do not block other reports',async()=>{
 const h=harness(),done=h.run();
 h.reject(new Error('offline'));await done;
 assert.equal(h.S.productivityDashboardLoading,false);
 assert.deepEqual(h.calls,['svcProductivityDashboard','error','movement','gr']);
});
