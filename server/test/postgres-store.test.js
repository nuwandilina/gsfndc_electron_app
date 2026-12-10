import test from 'node:test';
import assert from 'node:assert/strict';
import { DB_SCHEMA } from '../src/store/schema.js';
import { filterSql, PostgresStore } from '../src/store/postgres.js';
import {productivityContextIndexes} from '../src/store/productivity-context.js';

test('PostgreSQL context scan keeps historical identities and full time groups with parameterized dates',async()=>{
 const store=Object.create(PostgresStore.prototype);
 let released=0,query;
 store.pool={async connect(){return {
  query(value){
   query=value;
   value._read=()=>{value.push({id:'one'});};
   value._destroy=(error,done)=>done(error);
   return value;
  },release(){released++;}
 };}};
 for await(const row of store.scanProductivityContext('2026-10-30','2026-10-31',['id','activity_time'])){
  assert.equal(row.id,'one');break;
 }
 assert.equal(released,1);
 assert.deepEqual(query.cursor.values,['20261030','20261031']);
 assert.match(query.cursor.text,/SELECT DISTINCT employee_number,movement_id/);
 assert.match(query.cursor.text,/IS NULL/);
 assert.match(query.cursor.text,/p\.activity_time IN \(SELECT activity_time FROM context_times\)/);
 assert.match(query.cursor.text,/ORDER BY p\.ctid/);
 assert.ok(!query.cursor.text.includes('activity_date'));
 await assert.rejects(async()=>{
  for await(const row of store.scanProductivityContext('2026-10-30','2026-10-31',['id"; DROP TABLE productivity;--']))void row;
 },/Unknown scan field/);
});

test('PostgreSQL context indexes build concurrently outside a transaction and release the shared lock',async()=>{
 const store=Object.create(PostgresStore.prototype),calls=[];
 let released=0;
 store.pool={async connect(){return {
  async query(sql){calls.push(sql);},
  release(){released++;}
 };}};
 await store.ensureProductivityContextIndexes();
 assert.equal(released,1);
 assert.equal(calls.length,productivityContextIndexes.length+2);
 assert.match(calls[0],/pg_advisory_lock/);
 assert.ok(calls.slice(1,-1).every(sql=>sql.startsWith('CREATE INDEX CONCURRENTLY IF NOT EXISTS')));
 assert.match(calls.at(-1),/pg_advisory_unlock/);
});

test('PostgreSQL scan batch sizes reject unsafe memory settings',async()=>{
 const store=Object.create(PostgresStore.prototype);
 await assert.rejects(async()=>{
  for await(const row of store.scan('productivity',[],['id'],{batchSize:1000000}))void row;
 },/Invalid scan batch size/);
});

test('idle PostgreSQL connection errors are handled instead of crashing the server', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const store = new PostgresStore('postgresql://unused:unused@example.invalid/unused');
  try {
    assert.doesNotThrow(() => store.pool.emit('error', Object.assign(new Error('socket closed'), { code: 'ECONNRESET' })));
    assert.equal(log.mock.callCount(), 1);
    assert.match(log.mock.calls[0].arguments[0], /will be replaced/);
  } finally { await store.pool.end(); }
});

test('PostgreSQL scans project fields and release their cursor on early exit', async () => {
  const store = Object.create(PostgresStore.prototype);
  let released = 0, closed = 0, query;
  store.pool = { async connect() {
    return {
      query(value) {
        query = value;
        value._read = () => { value.push({ employee_number: 'P009' }); };
        value._destroy = (error, done) => { closed++; done(error); };
        return value;
      },
      release() { released++; }
    };
  } };
  for await (const row of store.scan('productivity', [['employee_number', '==', 'P009']], ['employee_number'])) {
    assert.deepEqual(row, { employee_number: 'P009' });
    break;
  }
  assert.match(query.cursor.text, /^SELECT "employee_number" FROM "productivity" WHERE "employee_number" = \$1$/);
  assert.equal(closed, 1);
  assert.equal(released, 1);
  await assert.rejects(async () => {
    for await (const row of store.scan('productivity', [], ['not_a_column'])) void row;
  }, /Unknown scan field/);
});

test('PostgreSQL store builds parameterized filters and handles nulls', () => {
  const schema = DB_SCHEMA.find(entry => entry.table === 'attendance');
  assert.deepEqual(
    filterSql(schema, [
      ['employee_number', '==', 'P009'],
      ['attendance_date', '>=', '2026-10-01'],
      ['team_leader_number', '!=', null]
    ]),
    {
      where: ' WHERE "employee_number" = $1 AND "attendance_date" >= $2 AND "team_leader_number" IS NOT NULL',
      values: ['P009', '2026-10-01']
    }
  );
  assert.throws(() => filterSql(schema, [['not_a_column', '==', 'x']]), /Unknown filter field/);
  assert.throws(() => filterSql(schema, [['employee_number', 'LIKE', 'P%']]), /Unsupported/);
});

test('PostgreSQL movement search parameterizes substring filters and database paging', async () => {
  const store = Object.create(PostgresStore.prototype);
  const calls = [];
  store.pool = {
    async query(text, values) {
      calls.push({ text, values });
      if (calls.length === 1) return { rows: [{ count: '205' }] };
      return { rows: [{ id: 'gr-101', activity_date: '2026-10-10', activity_time: '10/10/2026 10:00:00' }] };
    }
  };
  const result = await store.searchPage('gr_activity', {
    query: 'A_%',
    searchFields: ['booking', 'operator_name'],
    filters: [['activity_date', '>=', '2026-10-01']],
    orderBy: [['activity_date', 'DESC'], ['activity_time', 'DESC']],
    limit: 100,
    offset: 100,
    fields: ['id', 'activity_date', 'activity_time']
  });
  assert.deepEqual(result, {
    records: [{ id: 'gr-101', activity_date: '2026-10-10', activity_time: '10/10/2026 10:00:00' }],
    total: 205
  });
  assert.match(calls[0].text, /^SELECT COUNT\(\*\)::bigint AS count FROM "gr_activity" WHERE "activity_date" >= \$1 AND \(/);
  assert.equal((calls[0].text.match(/LIKE LOWER\(\$2\)/g) || []).length, 2);
  assert.ok(calls[0].text.includes("ESCAPE '\\'"));
  assert.deepEqual(calls[0].values, ['2026-10-01', '%A\\_\\%%']);
  assert.match(calls[1].text, /ORDER BY "activity_date" DESC, "activity_time" DESC LIMIT \$3 OFFSET \$4$/);
  assert.deepEqual(calls[1].values, ['2026-10-01', '%A\\_\\%%', 100, 100]);
});

test('PostgreSQL store updates only requested fields in one query', async () => {
  const store = Object.create(PostgresStore.prototype);
  let queryCount = 0;
  const client = {
    async query(text, values) {
      queryCount++;
      assert.match(text, /^UPDATE "employees" SET "telephone" = \$1 WHERE "doc_id" = \$2 RETURNING /);
      assert.deepEqual(values, ['555', 'P009']);
      return { rows: [{ username: 'P009', telephone: '555' }] };
    }
  };
  const row = await store.updateWithClient(client, 'employees', 'P009', { telephone: '555' });
  assert.equal(queryCount, 1);
  assert.deepEqual(row, { username: 'P009', telephone: '555' });
});

test('PostgreSQL store inserts bulk rows with conflict-safe duplicate skipping', async () => {
  const store = Object.create(PostgresStore.prototype);
  const records = [
    { id: 'first', created_at: '2026-10-22T00:00:00.000Z' },
    { id: 'second', created_at: '2026-10-22T00:00:00.000Z' }
  ];
  let queryCount = 0;
  const client = {
    async query(text, values) {
      queryCount++;
      assert.match(text, /^INSERT INTO "productivity_import_keys"/);
      assert.match(text, /ON CONFLICT \("doc_id"\) DO NOTHING RETURNING "doc_id"$/);
      assert.equal(values.length, 8);
      return { rows: [{ doc_id: 'first' }, { doc_id: 'second' }] };
    }
  };
  const inserted = await store.insertManyIgnoreWithClient(client, 'productivity_import_keys', records);
  assert.equal(queryCount, 1);
  assert.deepEqual(inserted, ['first', 'second']);
});

test('PostgreSQL productivity suggestions fetch distinct values in one projected query', async () => {
  const store = Object.create(PostgresStore.prototype);
  let query;
  store.pool = { async query(text, values) { query = { text, values }; return { rows: [{ value: 'Put Away' }, { value: 'P-1' }] }; } };
  const values = await store.distinctValues('productivity', ['employee_number', 'movement_type']);
  assert.deepEqual(values, ['Put Away', 'P-1']);
  assert.match(query.text, /^SELECT MIN\(BTRIM\(values_table\.value\)\) AS value FROM "productivity"/);
  assert.match(query.text, /GROUP BY LOWER\(BTRIM\(values_table\.value\)\)$/);
  assert.match(query.text, /VALUES \("employee_number"\), \("movement_type"\)/);
  assert.deepEqual(query.values, []);
  await assert.rejects(store.distinctValues('productivity', ['not_a_column']), /Unknown suggestion field/);
});

test('PostgreSQL employee suggestions fetch distinct identities without movement detail', async () => {
  const store = Object.create(PostgresStore.prototype);
  store.pool = { async query(text) {
    assert.equal(text, 'SELECT DISTINCT "employee_number", "employee_name" FROM "productivity"');
    return { rows: [{ employee_number: 'P1', employee_name: 'Worker' }] };
  } };
  assert.equal((await store.distinctRows('productivity', ['employee_number', 'employee_name'])).length, 1);
  await assert.rejects(store.distinctRows('productivity', ['unknown']), /Unknown distinct field/);
});
