import dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import { serveFrontend } from './frontend.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryStore } from './store/memory.js';
import { PostgresStore } from './store/postgres.js';
import { seedStore } from './store/schema.js';
import { MemoryStorage } from './storage/memory.js';
import { PostgresStorage } from './storage/postgres.js';
import { SupabaseStorage } from './storage/supabase.js';
import { configureServices, warmProductivitySuggestions } from './services.js';
import { createRpcHandler } from './rpc.js';
import { LoginFailureLimiter, securityHeaders } from './security.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function createApp(options = {}) {
  const mode = options.storeMode || process.env.STORE || 'postgres';
  let store = options.store;
  let storage = options.storage;

  if (mode === 'memory') {
    store ||= new MemoryStore();
    storage ||= new MemoryStorage();
  } else if (mode === 'postgres') {
    const connectionString =
      options.connectionString || process.env.SUPABASE_DATABASE_URL;
    if (!connectionString) {
      throw new Error('STORE=postgres requires the SUPABASE_DATABASE_URL secret.');
    }

    store ||= new PostgresStore(connectionString);
    storage ||= new SupabaseStorage({
      url: process.env.SUPABASE_URL,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      bucket: process.env.SUPABASE_STORAGE_BUCKET || 'incident-images',
      legacyStorage: new PostgresStorage(store.pool)
    });
    await store.ensureSchema();
  } else {
    throw new Error('STORE must be postgres or memory');
  }

  configureServices(store, storage, {
    iterations: options.iterations || Number(process.env.PBKDF2_ITERATIONS) || 60000
  });
  const loginFailureLimiter = options.loginFailureLimiter || new LoginFailureLimiter({ store });
  if (options.seed !== false) await seedStore(store);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use('/api/rpc', (req, res, next) => {
    const largeIncidentUpload = req.path === '/svcSaveIncident';
    const bulkImport = /^\/svcImport/.test(req.path);
    express.json({ limit: largeIncidentUpload ? '60mb' : bulkImport ? '5mb' : '1mb' })(req, res, next);
  });
  app.post('/api/rpc/:name', createRpcHandler({
    loginFailureLimiter
  }));
  app.use('/api/rpc', (error, req, res, next) => {
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'The upload request is too large.' });
    next(error);
  });

  const client = path.resolve(
    here,
    '..',
    '..',
    process.env.CLIENT_DIST_DIR || 'client/dist'
  );
  serveFrontend(app, client);

  app.locals.store = store;
  app.locals.storage = storage;
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createApp();
  const port = Number(process.env.PORT) || 3001;
  const mode = process.env.STORE || 'postgres';
  app.listen(port, () => {
    console.log(`WMS MIS backend listening on ${port} (${mode})`);
    warmProductivitySuggestions().catch(error => {
      console.warn('Productivity suggestion startup warm-up failed.', error.code || error.name);
    });
  });
}
