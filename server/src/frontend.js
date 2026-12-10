import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

export function serveFrontend(app, directory) {
  const index = path.join(directory, 'index.html');
  if (!fs.existsSync(index)) {
    if (process.env.CLIENT_DIST_DIR) throw new Error('The configured frontend build is missing. Run the frontend build before starting the server.');
    return;
  }
  app.use(express.static(directory, {
    setHeaders(res, file) {
      if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
    }
  }));
  // Missing scripts must not receive the HTML page from the SPA fallback.
  app.use('/assets', (_req, res) => res.status(404).json({error: 'Asset not found.'}));
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) =>
    res.sendFile(index, {headers: {'Cache-Control': 'no-store'}}));
}
