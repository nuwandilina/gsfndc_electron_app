import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/actions.js',import.meta.url),'utf8');
const importer=source.slice(source.indexOf('async function runResumableImport('),source.indexOf('async function requireAccount('));
const action=source.slice(source.indexOf('  importProductivity() {'),source.indexOf('  selectGrActivityFile()'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const saved={created:1,duplicates:0,employeesCreated:0,errorCount:0,errors:[]};

function harness({reader,rpc}){
 const S={productivityFile:{name:'movements.csv'}},states=[],errors=[],calls=[];
 const context=vm.createContext({
  S,Promise,crypto:{randomUUID:()=> 'upload-id'},
  readProductivityBatches:reader,
  rpc:async(...args)=>{calls.push(args);return rpc(...args);},
  update:()=>states.push(S.productivityProgress?{...S.productivityProgress}:null),
  flash:()=>{},handleError:error=>errors.push(error),
  // The previous implementation used this full-page spinner and hid progress.
  act:()=>{throw new Error('Uploads must show their progress, not a blocking overlay');}
 });
 vm.runInContext(`${importer}\nconst UI={${action}};globalThis.actions=UI;`,context);
 return {S,states,errors,calls,upload:()=>context.actions.importProductivity()};
}

test('productivity upload exposes file-reading and batch progress without a blocking spinner',async()=>{
 let finishParsing,finishFirstBatch;
 const parsing=new Promise(resolve=>{finishParsing=resolve;});
 const firstBatch=new Promise(resolve=>{finishFirstBatch=resolve;});
 const h=harness({
  reader:async function*(){
   await parsing;
   yield {items:[{row:2}],total:2};
   yield {items:[{row:3}],total:2};
  },
  rpc:async(_name,items,id)=>id.endsWith(':0')?firstBatch:saved
 });
 const done=h.upload();
 assert.equal(h.S.productivityProgress.phase,'Reading file');
 assert.equal(h.upload(),undefined,'duplicate clicks must not start another upload');
 finishParsing();await tick();
 assert.equal(h.S.productivityProgress.phase,'Checking existing records');
 assert.equal(h.S.productivityProgress.total,2);
 finishFirstBatch(saved);await done;
 assert.ok(h.states.some(state=>state?.processed===1&&state.percent===50));
 assert.ok(h.states.some(state=>state?.processed===2&&state.percent===100));
 assert.equal(h.S.productivityProgress,null);
 assert.equal(h.S.productivityImportSession,null);
 assert.equal(h.S.productivityResult.created,2);
 assert.equal(h.calls.length,2);
 assert.equal(h.errors.length,0);
});

test('productivity upload displays failures and preserves the same batch for safe resume',async()=>{
 let attempts=0;
 const networkError=new Error('network unavailable');
 const h=harness({
  reader:async function*(){yield {items:[{row:2,time:'09/11/2026 06:00:00'}],total:1};},
  rpc:async()=>{if(++attempts===1)throw networkError;return saved;}
 });
 await h.upload();
 assert.equal(h.S.productivityProgress,null);
 assert.equal(h.errors[0],networkError);
 assert.equal(h.S.productivityImportSession.pendingBatch.items.length,1);
 await h.upload();
 assert.equal(h.calls[0][2],h.calls[1][2]);
 assert.equal(h.calls[0][1],h.calls[1][1]);
 assert.equal(h.S.productivityImportSession,null);
 assert.equal(h.S.productivityResult.created,1);
});

test('unreadable productivity files stop loading and show an error',async()=>{
 const error=new Error('invalid CSV quoting');
 const h=harness({
  reader:async function*(){throw error;},
  rpc:async()=>{throw new Error('must not upload an invalid file');}
 });
 await h.upload();
 assert.equal(h.S.productivityProgress,null);
 assert.equal(h.S.productivityImportSession,null);
 assert.equal(h.errors[0],error);
 assert.equal(h.calls.length,0);
});
