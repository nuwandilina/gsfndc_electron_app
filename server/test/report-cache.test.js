import test from 'node:test';
import assert from 'node:assert/strict';
import {ReportCache} from '../src/report-cache.js';

test('report cache coalesces pending loads and never retains errors',async()=>{
 const cache=new ReportCache();
 let resolve,calls=0;
 const pending=new Promise(done=>{resolve=done;});
 const load=async()=>{calls++;return {value:await pending};};
 const first=cache.get('report',load),second=cache.get('report',load);
 assert.equal(first,second);
 resolve('saved');
 assert.deepEqual(await Promise.all([first,second]),['saved','saved']);
 assert.equal(calls,1);
 await assert.rejects(cache.get('failed',()=>{throw new Error('offline');}),/offline/);
 assert.equal(await cache.get('failed',async()=>({value:'recovered'})),'recovered');
 cache.clear();
});

test('report cache honors dependency expiry rather than extending stale data',async()=>{
 const realNow=Date.now,cache=new ReportCache();
 let now=realNow(),calls=0;
 Date.now=()=>now;
 const dependencyExpiry=now+1000;
 const load=async()=>({value:++calls,expiresAt:dependencyExpiry});
 try{
  assert.equal(await cache.get('report',load),1);
  now+=999;
  assert.equal(await cache.get('report',load),1);
  now+=2;
  assert.equal(await cache.get('report',load),2);
  // Already-expired results are returned to their callers but not retained.
  assert.equal(await cache.get('report',load),3);
 }finally{Date.now=realNow;cache.clear();}
});

test('report cache invalidation prevents an older in-flight load from replacing newer data',async()=>{
 const cache=new ReportCache();
 let resolve;
 const pending=new Promise(done=>{resolve=done;});
 const old=cache.get('report',async()=>({value:await pending}));
 cache.clear();
 assert.equal(await cache.get('report',async()=>({value:'new'})),'new');
 resolve('old');
 assert.equal(await old,'old');
 assert.equal(await cache.get('report',()=>{throw new Error('must stay cached');}),'new');
 cache.clear();
});

test('report cache bounds both pending and completed entries',async()=>{
 const cache=new ReportCache({maxEntries:2});
 let resolve;
 const pending=new Promise(done=>{resolve=done;});
 const load=async()=>({value:await pending});
 const requests=['a','b','c'].map(key=>cache.get(key,load));
 assert.equal(cache.entries.size,2);
 resolve('ok');await Promise.all(requests);
 assert.equal(cache.entries.size,2);
 await cache.get('d',async()=>({value:'new'}));
 assert.equal(cache.entries.size,2);
 cache.clear();
});
