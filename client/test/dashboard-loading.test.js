import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {act} from '../src/lib/runtime.js';

const source=await readFile(new URL('../src/actions.js',import.meta.url),'utf8');
const movementLoader=source.slice(source.indexOf('function loadMovementProductivityReport('),source.indexOf('function loadOverallProductivityData('));
const actions=source.slice(source.indexOf('  loadMovementProductivityDashboard('),source.indexOf('  grProcessingDateChanged('));

async function withHarness(run){
 const originalDocument=globalThis.document,originalWindow=globalThis.window;
 const overlay={className:'busy',setAttribute(){}};
 globalThis.document={getElementById:id=>id==='busy'?overlay:null};
 globalThis.window={setTimeout:callback=>callback()};
 let resolve,reject;
 const pending=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const calls=[],errors=[];
 const S={
  movementProductivityDate:'2026-10-30',movementProductivityFilters:{activityStatuses:[],startHour:0,endHour:23},
  movementProductivityData:null,movementProductivityLoading:false,
  grProcessingDate:'2026-10-30',grProcessingFilters:{startHour:0,endHour:23},
  grProcessingData:null,grProcessingLoading:false
 };
 const context=vm.createContext({
  S,act,Date,Promise,movementProductivityRequestId:0,grProcessingRequestId:0,
  readDate:()=>S.movementProductivityDate,flash:()=>{},update:()=>{},
  rpc:(...args)=>{calls.push(args);return pending;},handleError:error=>errors.push(error),
  dayKey:()=> '2026-10-30'
 });
 vm.runInContext(`${movementLoader}\nconst UI={${actions}}; globalThis.actions=UI;`,context);
 try{await run({S,overlay,resolve,reject,calls,errors,actions:context.actions});}
 finally{
  if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
}

for(const kind of ['movement','gr']){
 const loading=kind==='movement'?'movementProductivityLoading':'grProcessingLoading';
 const dataKey=kind==='movement'?'movementProductivityData':'grProcessingData';
 const load=(h,manual)=>kind==='movement'
  ?h.actions.loadMovementProductivityDashboard(manual)
  :h.actions.loadGrProcessingDashboard(h.S.grProcessingDate,manual);

 test(`${kind} manual Load uses the Overall Productivity page overlay until the report finishes`,async()=>{
  await withHarness(async h=>{
   const done=load(h,true);
   assert.equal(h.S[loading],true);
   assert.equal(h.overlay.className,'busy on');
   await Promise.resolve();
   assert.equal(h.calls.length,1);
   // Duplicate manual clicks must not start a second request.
   assert.equal(load(h,true),undefined);
   const data={shiftDate:'2026-10-30'};
   h.resolve(data);await done;
   assert.equal(h.S[dataKey],data);
   assert.equal(h.S[loading],false);
   assert.equal(h.overlay.className,'busy');
  });
 });

 test(`${kind} manual Load always restores page interaction after a failure`,async()=>{
  await withHarness(async h=>{
   const done=load(h,true);
   assert.equal(h.overlay.className,'busy on');
   const error=new Error('offline');
   h.reject(error);await done;
   assert.equal(h.errors[0],error);
   assert.equal(h.S[loading],false);
   assert.equal(h.overlay.className,'busy');
  });
 });

 test(`${kind} automatic and background loads remain nonblocking`,async()=>{
  await withHarness(async h=>{
   const done=load(h,false);
   assert.equal(h.S[loading],true);
   assert.equal(h.overlay.className,'busy');
   h.resolve({});await done;
   assert.equal(h.S[loading],false);
  });
 });
}

test('GR Processing Load button explicitly requests a foreground page lock',async()=>{
 const page=await readFile(new URL('../src/pages/GrProcessingDashboard.jsx',import.meta.url),'utf8');
 assert.match(page,/onClick=\{\(\) => UI\.loadGrProcessingDashboard\(S\.grProcessingDate, true\)\}/);
});
