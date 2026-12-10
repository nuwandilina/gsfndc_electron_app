import { Pool } from 'pg';
import QueryStream from 'pg-query-stream';
import fs from 'node:fs';
import { DB_SCHEMA, COLLECTIONS } from './schema.js';
import {productivityContextIndexes,productivityContextSql} from './productivity-context.js';

const integerFields = new Set(['password_iterations', 'file_size', 'source_row', 'display_order']);
const realFields = new Set([
  'holiday_entitled', 'holiday_taken', 'holiday_left', 'sick_days', 'awol_days',
  'authorised_days', 'qty_to_move', 'qty_moved', 'budget_headcount',
  'revised_budget_headcount', 'primary_target_per_hr_lpn', 'secondary_target_per_hr_lpn'
]);
const booleanFields = new Set(['complete', 'is_active']);
const quote = value => `"${String(value).replaceAll('"', '""')}"`;

function fieldType(field) {
  if (integerFields.has(field)) return 'INTEGER';
  if (realFields.has(field)) return 'DOUBLE PRECISION';
  if (booleanFields.has(field)) return 'BOOLEAN';
  return 'TEXT';
}

function sqlValue(value, field) {
  if (value === undefined) return null;
  if (booleanFields.has(field) && value !== null) return !!value;
  return value;
}

function matches(row, filters) {
  return filters.every(([field, operator, value]) => {
    if (operator === '==') return row[field] === value;
    if (operator === '!=') return row[field] !== value;
    if (operator === '<') return row[field] < value;
    if (operator === '<=') return row[field] <= value;
    if (operator === '>') return row[field] > value;
    if (operator === '>=') return row[field] >= value;
    throw new Error(`Unsupported PostgreSQL store filter: ${operator}`);
  });
}

export function filterSql(schema, filters = []) {
  const values = [];
  const conditions = filters.map(([field, operator, value]) => {
    if (!schema.columns.includes(field)) throw new Error(`Unknown filter field for ${schema.table}: ${field}`);
    const sqlOperator = { '==': '=', '!=': '<>', '<': '<', '<=': '<=', '>': '>', '>=': '>=' }[operator];
    if (!sqlOperator) throw new Error(`Unsupported PostgreSQL store filter: ${operator}`);
    if (value == null && (operator === '==' || operator === '!=')) {
      return `${quote(field)} IS ${operator === '!=' ? 'NOT ' : ''}NULL`;
    }
    values.push(value);
    return `${quote(field)} ${sqlOperator} $${values.length}`;
  });
  return { where: conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '', values };
}

function searchSql(schema, { query, searchFields = [], filters = [] }) {
  const { where, values } = filterSql(schema, filters);
  if (!query) return { where, values };
  for (const field of searchFields) {
    if (!schema.columns.includes(field)) throw new Error(`Unknown search field for ${schema.table}: ${field}`);
  }
  if (!searchFields.length) throw new Error(`Search fields are required for ${schema.table}.`);
  const pattern = `%${String(query).replace(/[\\%_]/g, '\\$&')}%`;
  const parameter = `$${values.length + 1}`;
  values.push(pattern);
  const conditions = searchFields.map(field => `LOWER(COALESCE(${quote(field)}, '')) LIKE LOWER(${parameter}) ESCAPE '\\'`);
  return {
    where: `${where}${where ? ' AND ' : ' WHERE '}(${conditions.join(' OR ')})`,
    values
  };
}

const DB_INDEXES = [
  ['employees', ['contact_email']],
  ['employees', ['reporting_line']],
  ['employees', ['user_role']],
  ['sessions', ['username']],
  ['sessions', ['expires_at']],
  ['attendance', ['attendance_date']],
  ['attendance', ['attendance_date', 'team_leader_number']],
  ['locations', ['location_type']],
  ['locations', ['area']],
  ['productivity', ['activity_date']],
  ['productivity', ['employee_number', 'activity_date']],
  ['productivity', ['dedupe_hash']],
  ['gr_activity', ['activity_date']],
  ['incidents', ['reporter_number', 'created_at']],
  ['incident_images', ['incident_id']]
];

export class PostgresStore {
  constructor(connectionString) {
    const ca = fs.readFileSync(new URL('../../certs/supabase-root-ca.crt', import.meta.url), 'utf8');
    const url = new URL(connectionString);
    for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'sslpassword']) {
      url.searchParams.delete(key);
    }
    this.pool = new Pool({
      connectionString: url.toString(),
      ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
    // An idle socket can be closed by the database/pooler. pg removes that
    // client itself; handling the event prevents an unrelated process crash.
    this.pool.on('error', error => {
      console.error('Idle PostgreSQL connection closed; it will be replaced.', error.code || error.name);
    });
  }

  schema(collection) {
    const schema = DB_SCHEMA.find(entry => entry.table === collection);
    if (!schema) throw new Error(`Unknown database collection: ${collection}`);
    return schema;
  }

  async ensureSchema() {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const schema of DB_SCHEMA) {
        const columns = ['"doc_id" TEXT PRIMARY KEY NOT NULL', ...schema.columns.map(field => `${quote(field)} ${fieldType(field)}`)];
        const constraints = (schema.unique || []).map(fields =>
          `UNIQUE (${fields.map(quote).join(', ')})`
        );
        await client.query(`CREATE TABLE IF NOT EXISTS ${quote(schema.table)} (${columns.concat(constraints).join(', ')})`);
        const info = await client.query(
          'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1',
          [schema.table]
        );
        const existing = new Set(info.rows.map(row => row.column_name));
        for (const field of schema.columns) {
          if (!existing.has(field)) {
            await client.query(`ALTER TABLE ${quote(schema.table)} ADD COLUMN ${quote(field)} ${fieldType(field)}`);
          }
        }
      }
      for (const [table, fields] of DB_INDEXES) {
        const name = `idx_${table}_${fields.join('_')}`;
        await client.query(
          `CREATE INDEX IF NOT EXISTS ${quote(name)} ON ${quote(table)} (${fields.map(quote).join(', ')})`
        );
      }
      await client.query(`CREATE TABLE IF NOT EXISTS "incident_image_blobs" (
        "storage_path" TEXT PRIMARY KEY NOT NULL,
        "content_type" TEXT,
        "content" BYTEA NOT NULL
      )`);
      await client.query(`CREATE TABLE IF NOT EXISTS "login_failure_counters" (
        "username_key" TEXT PRIMARY KEY NOT NULL,
        "failure_count" INTEGER NOT NULL,
        "expires_at" BIGINT NOT NULL
      )`);
      await client.query('CREATE INDEX IF NOT EXISTS "idx_login_failure_counters_expires_at" ON "login_failure_counters" ("expires_at")');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    await this.ensureProductivityContextIndexes();
  }

  async ensureProductivityContextIndexes(){
    const client=await this.pool.connect();
    try{
      // Concurrent builds don't block uploads. Serialize these builds between
      // development and published instances sharing this external database.
      await client.query("SELECT pg_advisory_lock(hashtext('productivity-context-indexes'))");
      for(const [name,definition] of productivityContextIndexes){
        await client.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS ${quote(name)} ON "productivity" ${definition}`);
      }
    }finally{
      try{await client.query("SELECT pg_advisory_unlock(hashtext('productivity-context-indexes'))");}
      finally{client.release();}
    }
  }

  async queryRows(client, collection, filters = []) {
    const schema = this.schema(collection);
    const { where, values } = filterSql(schema, filters);
    const result = await client.query(
      `SELECT ${schema.columns.map(quote).join(', ')} FROM ${quote(schema.table)}${where}`,
      values
    );
    return result.rows;
  }

  async isLoginFailureBlocked(key, now, maxFailures) {
    const result = await this.pool.query(
      'SELECT "failure_count" FROM "login_failure_counters" WHERE "username_key" = $1 AND "expires_at" > $2',
      [key, now]
    );
    return !!result.rows[0] && result.rows[0].failure_count >= maxFailures;
  }

  async recordLoginFailure(key, now, expiresAt) {
    await this.pool.query(
      `INSERT INTO "login_failure_counters" ("username_key", "failure_count", "expires_at") VALUES ($1, 1, $3)
       ON CONFLICT ("username_key") DO UPDATE SET
         "failure_count" = CASE WHEN "login_failure_counters"."expires_at" <= $2 THEN 1 ELSE "login_failure_counters"."failure_count" + 1 END,
         "expires_at" = CASE WHEN "login_failure_counters"."expires_at" <= $2 THEN EXCLUDED."expires_at" ELSE "login_failure_counters"."expires_at" END`,
      [key, now, expiresAt]
    );
    await this.pool.query('DELETE FROM "login_failure_counters" WHERE "expires_at" <= $1', [now]);
  }

  async clearLoginFailure(key) {
    await this.pool.query('DELETE FROM "login_failure_counters" WHERE "username_key" = $1', [key]);
  }

  async *scan(collection, filters = [], fields = this.schema(collection).columns, {batchSize=1000}={}) {
    if(!Number.isInteger(batchSize)||batchSize<1||batchSize>10000)throw new Error('Invalid scan batch size');
    const schema = this.schema(collection);
    for (const field of fields) {
      if (!schema.columns.includes(field)) throw new Error(`Unknown scan field for ${collection}: ${field}`);
    }
    const { where, values } = filterSql(schema, filters);
    const client = await this.pool.connect();
    const query = new QueryStream(
      `SELECT ${fields.map(quote).join(', ')} FROM ${quote(collection)}${where}`,
      values,
      { batchSize }
    );
    try {
      const stream = client.query(query);
      for await (const row of stream) yield row;
    } finally {
      // Destroy also closes a cursor when the caller stops reading early.
      await new Promise(resolve => query.destroy(null, resolve));
      client.release();
    }
  }

  async *scanProductivityContext(fromDate,toDate,fields){
    const schema=this.schema('productivity');
    for(const field of fields)if(!schema.columns.includes(field))throw new Error(`Unknown scan field for productivity: ${field}`);
    const client=await this.pool.connect();
    const query=new QueryStream(productivityContextSql(fields),[fromDate.replaceAll('-',''),toDate.replaceAll('-','')],{batchSize:10000});
    try{
      const stream=client.query(query);
      for await(const row of stream)yield row;
    }finally{
      await new Promise(resolve=>query.destroy(null,resolve));
      client.release();
    }
  }

  async *scanSearch(collection, { query, searchFields = [], filters = [], fields = this.schema(collection).columns }) {
    const schema = this.schema(collection);
    for (const field of fields) {
      if (!schema.columns.includes(field)) throw new Error(`Unknown scan field for ${collection}: ${field}`);
    }
    const { where, values } = searchSql(schema, { query, searchFields, filters });
    const client = await this.pool.connect();
    const streamQuery = new QueryStream(
      `SELECT ${fields.map(quote).join(', ')} FROM ${quote(collection)}${where}`,
      values,
      { batchSize: 1000 }
    );
    try {
      const stream = client.query(streamQuery);
      for await (const row of stream) yield row;
    } finally {
      await new Promise(resolve => streamQuery.destroy(null, resolve));
      client.release();
    }
  }

  async searchPage(collection, {
    query,
    searchFields = [],
    filters = [],
    orderBy = [],
    limit = 100,
    offset = 0,
    fields = this.schema(collection).columns
  }) {
    const schema = this.schema(collection);
    for (const field of fields) {
      if (!schema.columns.includes(field)) throw new Error(`Unknown search result field for ${collection}: ${field}`);
    }
    const ordering = orderBy.map(([field, direction]) => {
      if (!schema.columns.includes(field)) throw new Error(`Unknown sort field for ${collection}: ${field}`);
      const normalizedDirection = String(direction).toUpperCase();
      if (normalizedDirection !== 'ASC' && normalizedDirection !== 'DESC') {
        throw new Error(`Unsupported sort direction for ${collection}: ${direction}`);
      }
      return `${quote(field)} ${normalizedDirection}`;
    });
    const { where, values } = searchSql(schema, { query, searchFields, filters });
    const countResult = await this.pool.query(
      `SELECT COUNT(*)::bigint AS count FROM ${quote(collection)}${where}`,
      values
    );
    const pageResult = await this.pool.query(
      `SELECT ${fields.map(quote).join(', ')} FROM ${quote(collection)}${where}` +
        `${ordering.length ? ` ORDER BY ${ordering.join(', ')}` : ''} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );
    return { records: pageResult.rows, total: Number(countResult.rows[0].count) };
  }

  async distinctValues(collection, fields) {
    const schema = this.schema(collection);
    if (!Array.isArray(fields) || !fields.length) throw new Error(`Search fields are required for ${schema.table}.`);
    for (const field of fields) {
      if (!schema.columns.includes(field)) throw new Error(`Unknown suggestion field for ${schema.table}: ${field}`);
    }
    const columns = fields.map(field => `(${quote(field)})`).join(', ');
    const result = await this.pool.query(
      `SELECT MIN(BTRIM(values_table.value)) AS value FROM ${quote(collection)} ` +
      `CROSS JOIN LATERAL (VALUES ${columns}) AS values_table(value) ` +
      `WHERE values_table.value IS NOT NULL AND BTRIM(values_table.value) <> '' ` +
      `GROUP BY LOWER(BTRIM(values_table.value))`,
      []
    );
    return result.rows.map(row => row.value);
  }

  async distinctRows(collection, fields) {
    const schema = this.schema(collection);
    if (!fields.length) throw new Error('Distinct fields are required.');
    for (const field of fields) {
      if (!schema.columns.includes(field)) throw new Error(`Unknown distinct field for ${collection}: ${field}`);
    }
    const result = await this.pool.query(`SELECT DISTINCT ${fields.map(quote).join(', ')} FROM ${quote(collection)}`);
    return result.rows;
  }

  async getDoc(collection, id) {
    const schema = this.schema(collection);
    const result = await this.pool.query(
      `SELECT ${schema.columns.map(quote).join(', ')} FROM ${quote(collection)} WHERE "doc_id" = $1`,
      [String(id)]
    );
    return result.rows[0] || null;
  }

  async list(collection, filters = []) {
    return this.queryRows(this.pool, collection, filters);
  }

  async writeDoc(client, collection, id, data) {
    const schema = this.schema(collection);
    const unknown = Object.keys(data).filter(field => !schema.columns.includes(field));
    if (unknown.length) throw new Error(`PostgreSQL schema for ${collection} is missing field(s): ${unknown.join(', ')}.`);
    const columns = ['doc_id', ...schema.columns];
    const values = [String(id), ...schema.columns.map(field => sqlValue(
      Object.hasOwn(data, field) ? data[field] : (field === schema.documentId ? id : null),
      field
    ))];
    const updates = schema.columns.map(field => `${quote(field)} = EXCLUDED.${quote(field)}`).join(', ');
    await client.query(
      `INSERT INTO ${quote(collection)} (${columns.map(quote).join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) ` +
      `ON CONFLICT ("doc_id") DO UPDATE SET ${updates}`,
      values
    );
  }

  async setDoc(collection, id, data) {
    await this.writeDoc(this.pool, collection, id, data);
  }

  async updateDoc(collection, id, patch) {
    return this.updateWithClient(this.pool, collection, id, patch);
  }

  async updateWithClient(client, collection, id, patch) {
    const schema = this.schema(collection);
    const fields = Object.keys(patch);
    const unknown = fields.filter(field => !schema.columns.includes(field));
    if (unknown.length) throw new Error(`PostgreSQL schema for ${collection} is missing field(s): ${unknown.join(', ')}.`);
    if (!fields.length) {
      const result = await client.query(
        `SELECT ${schema.columns.map(quote).join(', ')} FROM ${quote(collection)} WHERE "doc_id" = $1`,
        [String(id)]
      );
      if (!result.rows[0]) throw new Error(`Cannot update missing ${collection} record ${id}`);
      return result.rows[0];
    }
    const values = fields.map(field => sqlValue(patch[field], field));
    values.push(String(id));
    const result = await client.query(
      `UPDATE ${quote(collection)} SET ${fields.map((field, index) => `${quote(field)} = $${index + 1}`).join(', ')} ` +
      `WHERE "doc_id" = $${values.length} RETURNING ${schema.columns.map(quote).join(', ')}`,
      values
    );
    if (!result.rows[0]) throw new Error(`Cannot update missing ${collection} record ${id}`);
    return result.rows[0];
  }

  async deleteDoc(collection, id) {
    this.schema(collection);
    await this.pool.query(`DELETE FROM ${quote(collection)} WHERE "doc_id" = $1`, [String(id)]);
  }

  async transaction(work) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        lock: key => client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]),
        getDoc: async (collection, id) => {
          const schema = this.schema(collection);
          const result = await client.query(`SELECT ${schema.columns.map(quote).join(', ')} FROM ${quote(collection)} WHERE "doc_id" = $1`, [String(id)]);
          return result.rows[0] || null;
        },
        list: (collection, filters = []) => this.queryRows(client, collection, filters),
        insertManyIgnore: (collection, records) => this.insertManyIgnoreWithClient(client, collection, records),
        rekeyProductivityRows: updates => this.rekeyProductivityRowsWithClient(client, updates),
        setDoc: (collection, id, data) => this.writeDoc(client, collection, id, data),
        updateDoc: (collection, id, patch) => this.updateWithClient(client, collection, id, patch),
        deleteDoc: async (collection, id) => {
          this.schema(collection);
          await client.query(`DELETE FROM ${quote(collection)} WHERE "doc_id" = $1`, [String(id)]);
        }
      };
      const result = await work(tx);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  batch(work) { return this.transaction(work); }

  async rekeyProductivityRowsWithClient(client, updates) {
    // Keep the entire reconciliation in the caller's transaction, but avoid
    // four network round trips for every historical activity row.
    const mapping = `jsonb_to_recordset($1::jsonb) AS changes(
      id TEXT, old_hash TEXT, new_hash TEXT, employee_number TEXT, created_at TEXT)`;
    for (let start = 0; start < updates.length; start += 1000) {
      const payload = JSON.stringify(updates.slice(start, start + 1000));
      await client.query(
        `INSERT INTO "productivity_import_keys" ("doc_id", "id", "created_at")
         SELECT changes.new_hash, changes.new_hash,
                COALESCE(NULLIF(old_key.created_at, ''), changes.created_at)
         FROM ${mapping}
         LEFT JOIN "productivity_import_keys" old_key ON old_key.doc_id = changes.old_hash
         ON CONFLICT ("doc_id") DO NOTHING`,
        [payload]
      );
      await client.query(
        `UPDATE "productivity" p
         SET "employee_number" = changes.employee_number, "dedupe_hash" = changes.new_hash
         FROM ${mapping}
         WHERE p."doc_id" = changes.id`,
        [payload]
      );
    }
    const oldHashes = [...new Set(updates.map(update => update.old_hash))];
    for (let start = 0; start < oldHashes.length; start += 1000) {
      await client.query(
        'DELETE FROM "productivity_import_keys" WHERE "doc_id" = ANY($1::text[])',
        [oldHashes.slice(start, start + 1000)]
      );
    }
  }

  async insertManyIgnoreWithClient(client, collection, records) {
    const schema = this.schema(collection);
    if (!Array.isArray(records) || !records.length) return [];
    const unknown = records.flatMap(record => Object.keys(record).filter(field => !schema.columns.includes(field)));
    if (unknown.length) throw new Error(`PostgreSQL schema for ${collection} is missing field(s): ${[...new Set(unknown)].join(', ')}.`);
    const columns = ['doc_id', ...schema.columns];
    const maxBatchSize = Math.max(1, Math.floor(60000 / columns.length));
    const inserted = [];
    for (let start = 0; start < records.length; start += maxBatchSize) {
      const batch = records.slice(start, start + maxBatchSize);
      const values = [];
      const tuples = batch.map((record, recordIndex) => {
        const id = record[schema.documentId];
        const rowValues = [String(id), ...schema.columns.map(field => sqlValue(
          Object.hasOwn(record, field) ? record[field] : (field === schema.documentId ? id : null),
          field
        ))];
        const offset = recordIndex * columns.length;
        values.push(...rowValues);
        return `(${rowValues.map((_, i) => `$${offset + i + 1}`).join(', ')})`;
      });
      const result = await client.query(
        `INSERT INTO ${quote(collection)} (${columns.map(quote).join(', ')}) VALUES ${tuples.join(', ')} ` +
        `ON CONFLICT ("doc_id") DO NOTHING RETURNING "doc_id"`,
        values
      );
      inserted.push(...result.rows.map(row => row.doc_id));
    }
    return inserted;
  }

  async upsertMany(collection, records, batchSize = 250) {
    const schema = this.schema(collection);
    const columns = ['doc_id', ...schema.columns];
    const updates = schema.columns.map(field => `${quote(field)} = EXCLUDED.${quote(field)}`).join(', ');
    for (let start = 0; start < records.length; start += batchSize) {
      const batch = records.slice(start, start + batchSize);
      const values = [];
      const tuples = batch.map((record, recordIndex) => {
        const id = record[schema.documentId];
        const rowValues = [String(id), ...schema.columns.map(field => sqlValue(
          Object.hasOwn(record, field) ? record[field] : (field === schema.documentId ? id : null),
          field
        ))];
        const offset = recordIndex * columns.length;
        values.push(...rowValues);
        return `(${rowValues.map((_, i) => `$${offset + i + 1}`).join(', ')})`;
      });
      await this.pool.query(
        `INSERT INTO ${quote(collection)} (${columns.map(quote).join(', ')}) VALUES ${tuples.join(', ')} ` +
        `ON CONFLICT ("doc_id") DO UPDATE SET ${updates}`,
        values
      );
    }
  }

  async count(collection) {
    this.schema(collection);
    const result = await this.pool.query(`SELECT COUNT(*)::bigint AS count FROM ${quote(collection)}`);
    return Number(result.rows[0].count);
  }

  async close() { await this.pool.end(); }
}

export { COLLECTIONS };
