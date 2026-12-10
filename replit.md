# Running on Replit

This imported app keeps its existing React/Vite client and Express server layout.
It uses the existing `gsfwmsoperations` Firebase project, not demo storage.

## Run

Use the **Start application** workflow or the Run button. The workflow builds
`.cache/client`, then starts Express on port 5000. Express serves both the frontend
and `/api` routes, so browser requests stay same-origin.

After frontend changes, restart the workflow to rebuild the client.

The Replit workflow uses:
`npm run build --prefix client -- --outDir ../.cache/client --emptyOutDir && CLIENT_DIST_DIR=.cache/client npm start --prefix server`.
`CLIENT_DIST_DIR` is resolved relative to the repository root.
Other environments still default to the normal `client/dist` build.

## Configuration

- `STORE=firestore`
- `PORT=5000`
- `FIREBASE_PROJECT_ID=gsfwmsoperations`
- `FIREBASE_STORAGE_BUCKET=gsfwmsoperations.firebasestorage.app`
- Secret: `FIREBASE_SERVICE_ACCOUNT_JSON` contains the full service-account JSON.
  It is read only on the server and must never be logged or committed.
- Existing `GOOGLE_APPLICATION_CREDENTIALS` credential-file authentication is
  still supported when the JSON secret is absent.

Use existing warehouse account credentials to sign in. Do not create demo users
or run migration scripts against the live Firebase database during testing.
Startup retains the imported app's behavior of seeding default employment types
and attendance statuses only if those collections are empty.

## Dependencies and checks

Install the existing lockfiles with `npm ci`, `npm ci --prefix server` and
`npm ci --prefix client`. The root install includes the mockup preview workspace
and the PostgreSQL streaming dependencies.

- Backend tests: `npm test --prefix server` (isolated in-memory storage)
- Frontend build: `npm run build --prefix client`
