export class PostgresStorage {
  constructor(pool) {
    this.pool = pool;
  }

  async save(storagePath, bytes, contentType = 'application/octet-stream') {
    await this.pool.query(
      `INSERT INTO "incident_image_blobs" ("storage_path", "content_type", "content")
       VALUES ($1, $2, $3)
       ON CONFLICT ("storage_path") DO UPDATE
       SET "content_type" = EXCLUDED."content_type", "content" = EXCLUDED."content"`,
      [String(storagePath), contentType, Buffer.from(bytes)]
    );
  }

  async read(storagePath) {
    const result = await this.pool.query(
      'SELECT "content" FROM "incident_image_blobs" WHERE "storage_path" = $1',
      [String(storagePath)]
    );
    return result.rows[0]?.content || null;
  }

  async delete(storagePath) {
    await this.pool.query('DELETE FROM "incident_image_blobs" WHERE "storage_path" = $1', [String(storagePath)]);
  }
}
