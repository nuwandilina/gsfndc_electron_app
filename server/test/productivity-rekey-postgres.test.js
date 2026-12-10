import test from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {PostgresStore} from '../src/store/postgres.js';
import {MemoryStorage} from '../src/storage/memory.js';
import {seedStore} from '../src/store/schema.js';
import * as services from '../src/services.js';

// Run against an isolated local PostgreSQL instance, never the shared database.
test('PostgreSQL productivity username reconciliation', {
 skip: !process.env.REKEY_TEST_SOCKET,
 timeout: 60000
}, async t => {
 const store=Object.create(PostgresStore.prototype);
 store.pool=new Pool({host:process.env.REKEY_TEST_SOCKET,port:54329,user:'rekey_test',database:'postgres'});
 t.after(()=>store.close());
 await store.ensureSchema();
 await seedStore(store);
 services.configureServices(store,new MemoryStorage(),{iterations:1000});
 const historic=index=>({
  id:'historic-'+index,activity_time:'20/10/2026 08:00:00',activity_date:'2026-10-20',
  employee_number:'LEGACY',employee_name:'Legacy Worker',movement_id:'OLD-'+index,
  movement_type:'Put Away',action:'MovementCompleted',description:'Completed',product_code:'SKU',
  product:'Item',from_location:'A1',to_location:'B1',lpn:'L-'+index,
  qty_to_move:1,qty_moved:1,dedupe_hash:'old-hash-'+index,
  uploaded_at:'2026-10-20T08:00:00.000Z',source_row:2
 });
 const incoming={
  row:2,time:'20/10/2026 08:00:00',employeeNumber:'E-100',employeeName:'Spreadsheet Name',
  movement:'OLD-0',movementType:'Put Away',action:'MovementCompleted',description:'Completed',
  productCode:'SKU',product:'Item',fromLocation:'A1',toLocation:'B1',lpn:'L-0',qtyToMove:'1',qtyMoved:'1'
 };
 async function fixture(count){
  await store.pool.query('TRUNCATE employees, sessions, productivity, productivity_import_keys, import_batches');
  const {account}=await services.svcRegister({
   username:'ROOT',employeeNumber:'ROOT',employeeName:'Test Admin',telephone:'1',
   email:'root@example.invalid',password:'test-password'
  });
  await store.setDoc('employees','LEGACY',{username:'LEGACY',employee_number:'E-100',employee_name:'Legacy Worker',user_role:'NORMAL_USER'});
  // The old username also identifies a different employee number, so history
  // for that other employee must remain untouched.
  await store.setDoc('employees','OTHER',{username:'OTHER',employee_number:'LEGACY',employee_name:'Other Worker',user_role:'NORMAL_USER'});
  await store.setDoc('sessions','legacy-session',{token_hash:'legacy-session',username:'LEGACY',expires_at:'2099-01-01T00:00:00.000Z'});
  const history=Array.from({length:count},(_,index)=>historic(index));
  history.push({...historic('unrelated'),employee_name:'Other Worker'});
  await store.transaction(async tx=>{
   await tx.insertManyIgnore('productivity',history);
   await tx.insertManyIgnore('productivity_import_keys',history.map(row=>({
    id:row.dedupe_hash,created_at:'2020-01-01T00:00:00.000Z'
   })));
   await tx.setDoc('productivity_import_keys','__migration_v1__',{id:'__migration_v1__',complete:true});
  });
  return account;
 }

 await t.test('14,526 historical rows use 45 bulk queries and preserve unrelated history',async()=>{
  const root=await fixture(14526);
  const original=store.rekeyProductivityRowsWithClient;
  let queries=0;
  store.rekeyProductivityRowsWithClient=(client,updates)=>original.call(store,{
   query(...args){queries++;return client.query(...args);}
  },updates);
  const started=performance.now();
  const result=await services.svcImportProductivity(root,[incoming],'bulk-test:0');
  store.rekeyProductivityRowsWithClient=original;
  t.diagnostic(`Reconciled 14,526 rows in ${Math.round(performance.now()-started)}ms using ${queries} bulk statements`);
  assert.equal(result.errorCount,0);
  assert.equal(result.created,0);
  assert.equal(result.duplicates,1);
  assert.equal(queries,45);
  assert.equal((await store.list('productivity',[['employee_number','==','E-100']])).length,14526);
  assert.equal((await store.getDoc('productivity','historic-unrelated')).employee_number,'LEGACY');
  assert.ok(await store.getDoc('productivity_import_keys','old-hash-unrelated'));
  assert.equal(await store.getDoc('productivity_import_keys','old-hash-0'),null);
  const first=await store.getDoc('productivity','historic-0');
  assert.equal((await store.getDoc('productivity_import_keys',first.dedupe_hash)).created_at,'2020-01-01T00:00:00.000Z');
  assert.equal(await store.getDoc('employees','LEGACY'),null);
  assert.equal((await store.getDoc('employees','E-100')).employee_number,'E-100');
  assert.equal((await store.getDoc('sessions','legacy-session')).username,'E-100');
  assert.deepEqual(await services.svcImportProductivity(root,[incoming],'bulk-test:0'),result);
 });

 await t.test('concurrent imports reconcile once without lock-induced row failures',async()=>{
  const root=await fixture(1500);
  const results=await Promise.all([
   services.svcImportProductivity(root,[incoming],'concurrent-a:0'),
   services.svcImportProductivity(root,[incoming],'concurrent-b:0')
  ]);
  for(const result of results){
   assert.equal(result.errorCount,0);
   assert.equal(result.created,0);
   assert.equal(result.duplicates,1);
  }
  assert.equal((await store.list('productivity',[['employee_number','==','E-100']])).length,1500);
 });

 await t.test('a failed reconciliation rolls back activity, keys, account and sessions',async()=>{
  const root=await fixture(1),original=store.rekeyProductivityRowsWithClient;
  store.rekeyProductivityRowsWithClient=async(client,updates)=>{
   await original.call(store,client,updates);
   throw new Error('simulated reconciliation failure');
  };
  const result=await services.svcImportProductivity(root,[incoming],'rollback:0');
  store.rekeyProductivityRowsWithClient=original;
  assert.equal(result.errorCount,1);
  assert.equal((await store.getDoc('productivity','historic-0')).employee_number,'LEGACY');
  assert.equal((await store.getDoc('productivity','historic-0')).dedupe_hash,'old-hash-0');
  assert.ok(await store.getDoc('productivity_import_keys','old-hash-0'));
  assert.equal(await store.getDoc('employees','E-100'),null);
  assert.ok(await store.getDoc('employees','LEGACY'));
  assert.equal((await store.getDoc('sessions','legacy-session')).username,'LEGACY');
 });
});
