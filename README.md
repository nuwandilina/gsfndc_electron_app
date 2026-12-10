# GSF NDC Warehouse Operations — web edition

This is a web version of the former Windows HTA app, which is now retired. Application records are stored in Supabase PostgreSQL; new incident photos are saved in private Supabase Storage. Existing PostgreSQL image blobs remain readable. Every form, page, chart, report and Excel workbook preserves the existing operations.

| Folder | What it is |
| --- | --- |
| [client](./client) | React 18 + Vite front end, ported from the HTA `ui.js` and `xlsx.js` |
| [server](./server) | Node/Express API using Supabase PostgreSQL |
| [electron](./electron) | Separate desktop shell that loads the shared hosted frontend and API |

## Prerequisites

- Node.js 20+ (on PowerShell, run `npm.cmd`)
- Node.js 20+

## Configure the server

```powershell
Set-Location .\server
npm.cmd install
# Configure PostgreSQL and Supabase Storage in .env (see server/README.md)
```

`.env` keys: `PORT` (default 3001), `STORE` (`postgres` or `memory`), `SUPABASE_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (default `incident-images`), and `PBKDF2_ITERATIONS`. Supabase keys belong only on the server, never in client configuration.

Postgres is the default. `STORE=memory` runs against in-memory stores for demos and tests; nothing is saved.

## Development

Run each command in its own terminal:

```powershell
# API on http://localhost:3001
Set-Location .\server; npm.cmd start

# UI on http://localhost:5173 (proxies /api to :3001)
Set-Location .\client; npm.cmd install; npm.cmd run dev
```

## Production

```powershell
Set-Location .\client; npm.cmd run build      # outputs client\dist
Set-Location ..\server; npm.cmd start        # serves the API and client\dist on PORT
```

Put the server behind HTTPS (for example a reverse proxy or Cloud Run). Sign-in tokens travel in the `Authorization` header.

## Electron desktop app

The separate [Electron project](./electron/README.md) reuses the hosted web app
without copying client or server code. Deploy application changes once; desktop
users receive them on reload or next launch, without a new installer. During
development it loads the existing Vite client with live updates. See its README
for configuration, development commands and Windows installer builds.

## Migrated data

The API uses the shared Supabase database.

## Behaviour differences from the HTA app

These differences come from running in a browser rather than as an HTA:

- **Excel exports and the import template** download through the browser instead of being saved to the Desktop. The flash message shows the file name.
- **Keep me signed in** stores the session token in `localStorage`. Otherwise it goes in `sessionStorage` and is cleared when the browser closes. Sessions expire after 30 days on the server.
- **Incident photos** are uploaded to private Supabase Storage on submission and served as data URIs through the authenticated API. Existing PostgreSQL blobs remain readable.

Two bugs from the original were fixed:

- Signing out now returns to the sign-in screen straight away.
- Deleting an employee works.
