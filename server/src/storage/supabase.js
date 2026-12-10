export class SupabaseStorage {
  constructor({ url, serviceRoleKey, bucket = 'incident-images', legacyStorage, fetch = globalThis.fetch }) {
    if (!url || !serviceRoleKey) {
      throw new Error('Supabase Storage requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    }
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
      throw new Error('SUPABASE_URL must be an HTTPS project URL.');
    }
    this.endpoint = `${endpoint.origin}/storage/v1/object/${encodeURIComponent(bucket)}`;
    this.headers = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
    this.legacyStorage = legacyStorage;
    this.fetch = fetch;
  }

  async request(method, storagePath, { bytes, contentType, allowMissing = false } = {}) {
    const path = String(storagePath).split('/').map(encodeURIComponent).join('/');
    const response = await this.fetch(`${this.endpoint}/${path}`, {
      method,
      headers: { ...this.headers, ...(contentType ? { 'Content-Type': contentType } : {}) },
      ...(bytes ? { body: bytes } : {}),
      signal: AbortSignal.timeout(60000),
      redirect: 'error'
    });
    if (response.ok) return response;
    const text = await response.text();
    let detail;
    try {
      detail = JSON.parse(text);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    // Storage can return HTTP 400 with a 404 payload for an absent object.
    if (allowMissing && (response.status === 404 || Number(detail?.statusCode) === 404) &&
        (detail?.message === 'Object not found' || detail?.error === 'NoSuchKey')) {
      return null;
    }
    throw new Error(`Supabase Storage ${method} failed (HTTP ${response.status}).`);
  }

  async save(storagePath, bytes, contentType = 'application/octet-stream') {
    await this.request('POST', storagePath, { bytes: Buffer.from(bytes), contentType });
  }

  async read(storagePath) {
    const response = await this.request('GET', storagePath, { allowMissing: true });
    if (response) return Buffer.from(await response.arrayBuffer());
    return this.legacyStorage ? this.legacyStorage.read(storagePath) : null;
  }

  async delete(storagePath) {
    await this.request('DELETE', storagePath, { allowMissing: true });
    if (this.legacyStorage) await this.legacyStorage.delete(storagePath);
  }
}
