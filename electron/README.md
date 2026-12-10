# GSF NDC desktop

This separate Electron project displays the existing hosted web application. It
does not copy or bundle the client, server, database credentials, or business
logic. Both the browser and desktop use the same frontend and backend.

## Install

Use Node.js 20.19+ and run from this directory:

```powershell
npm.cmd install
```

## Develop

Start the existing server and Vite client as described in the root README, each
in its own terminal. Then, in a third terminal:

```powershell
Set-Location .\electron
npm.cmd run dev
```

Development opens `http://localhost:5173`. Vite applies client edits live; it
already proxies API requests to port 3001. Run the server with `npm.cmd run dev`
to restart it automatically after server edits. No Electron source edits are
needed for client/server changes. If you change server environment variables,
restart the server as usual.

To use a different local port or test a deployed application:

```powershell
$env:WMS_APP_URL = "https://your-warehouse-host.example"
npm.cmd start
```

HTTP loopback URLs are supported only by `npm.cmd run dev`. Packaged applications
require HTTPS with a valid certificate; do not disable certificate checks.

## Build a Windows installer

1. Deploy the existing client and server using the root README's production
   instructions. The URL must serve both the frontend and `/api` on the same
   origin.
2. Set `applicationUrl` in `app-config.json` to that HTTPS URL. This public URL is
   the only deployment configuration shipped in the installer.
3. Run:

   ```powershell
   npm.cmd test
   npm.cmd run dist
   ```

The NSIS installer is written to `dist`. For managed machines, `WMS_APP_URL` can
override the packaged URL at runtime; setting it only during the build does
**not** embed it in the installer. Missing or invalid configuration displays an
error instead of silently connecting somewhere else.

The installer is unsigned unless you configure electron-builder code signing;
Windows may display a SmartScreen warning. The packaging tools currently report
transitive npm audit advisories; review these before release. They are development
dependencies, and no `node_modules` are included in the desktop app.

## How updates work

- Change application code only in `client` and `server`.
- Build/deploy the updated client and restart/redeploy the updated server as you
  already do for the website.
- Desktop users receive the updated frontend on **View > Reload** (`Ctrl+R`) or
  the next launch. Server changes apply after deployment. An open window is not
  forcibly reloaded, preserving unsaved work.
- Changing source files alone does not update a hosted deployment.
- Electron runtime or desktop-shell changes still need a new installer. This
  project does not implement installer auto-updates.

This is an online app, not an offline copy. Login, reports, image uploads and
spreadsheet downloads remain the existing web implementation. Session storage
is separate from a user's regular browser. Popups, cross-origin navigation and
device permissions are blocked; the renderer has no Node.js access or preload
bridge. Never put Supabase/database secrets in this project.
