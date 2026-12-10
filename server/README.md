# WMS MIS Node backend

Express RPC backend porting the HTA service layer. Supabase PostgreSQL is the default record store; new incident photos use private Supabase Storage. Set `STORE=memory` for an isolated in-process store. The `.env` file is local configuration and is ignored by Git.

Sessions retain the HTA's 30-day expiration for both remember choices. Login always returns a token; the client should store it in localStorage when `remember` is true and sessionStorage otherwise. Password hashing is PBKDF2-HMAC-SHA256 (UTF-8 password, hex-decoded salt, 32-byte key) with per-account stored iterations.

Set `STORE=postgres` and `SUPABASE_DATABASE_URL` in `.env`, then run `npm install`, `npm test`, and `npm start` (port 3001 by default). `STORE=memory` is intended for isolated tests and demos; its data is not persisted. RPC requests use `POST /api/rpc/:name` and `{ "args": [...] }`; authenticated calls send `Authorization: Bearer <token>`.

## Incident photo storage

Before starting in PostgreSQL mode:

1. In your Supabase project's Storage dashboard, create a **private** bucket named `incident-images` (or set `SUPABASE_STORAGE_BUCKET` to your bucket name).
2. Allow files up to **8 MB (8388608 bytes)** and MIME types `image/png`, `image/jpeg`, `image/gif`, and `image/webp`. The application allows up to five photos per report.
3. Configure these server-only `.env` values:

   ```dotenv
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_SERVICE_ROLE_KEY
   SUPABASE_STORAGE_BUCKET=incident-images
   ```

Never put the service-role key in client code or a `VITE_` variable. The bucket is not created automatically and needs no public access policies: the backend uses its server key after checking the application's incident permissions.

Submission uploads the original image bytes under `incident_images/<incident-id>/<image-id>` and stores attachment metadata in PostgreSQL. Failed uploads fail submission; already-uploaded attachments are cleaned up if a later upload or metadata save fails. Viewing and deleting reports continue through the authenticated API. Images already stored in `incident_image_blobs` remain readable through a legacy lookup when an object is absent from Storage; they are not automatically migrated. `STORE=memory` requires no Supabase credentials.

RPC names and positional `args` (the authenticated account is injected by the server and is never sent by the client):

- Public: `svcLogin(user, pass, remember)`, `svcRegister(form)`, `svcAccountForToken(token)`, `svcEndSession(token)`.
- Auth/account: `requireAccount()`; `svcChangePassword(currentPassword, newPassword, currentToken)`.
- Employees: `svcListEmployees()`, `svcCreateEmployee(form)`, `svcImportEmployees(rows)`, `svcUpdateEmployee(username, updates)`, `svcDeleteEmployee(username)`, `svcTeamLeaders()`, `svcManagers()`, `svcEmployeeOverview()`, `svcEmployeeReport(employeeNumber)`.
- Dashboard/reports: `svcDashboardSummary()`, `svcAttendanceCoverage(dateFrom, dateTo)`, `svcWorkforceAttendance(days)`, `svcDailyAttendance(date)`, `svcExtendedAttendance(from, to)`, `svcFteReport(from, to)`.
- Attendance: `svcListAttendance(date, defaultTime, freshEntry, requestedLeaderNumber)`, `svcSaveAttendance(records, requestedLeaderNumber)`, `svcListAttendanceStatuses()`, `svcAddAttendanceStatus(code, description)`, `svcUpdateAttendanceStatus(id, code, description)`, `svcDeleteAttendanceStatus(id)`.
- Team leader budgets: `svcGetTeamLeaderBudget(leaderNumber)`, `svcSaveTeamLeaderBudget(leaderNumber, budget, revised)`, `svcListTeamLeaderBudgets()`.
- Master lists: `svcListAreas()`, `svcAddArea(name)`, `svcDeleteArea(id)`, `svcListEmploymentTypes()`, `svcAddEmploymentType(name)`, `svcDeleteEmploymentType(id)`, `svcListFinance()`, `svcAddFinance(name)`, `svcDeleteFinance(id)`, `svcListSkills()`, `svcAddSkill(name)`, `svcDeleteSkill(id)`, `svcListShifts()`, `svcAddShift(name, time)`, `svcDeleteShift(id)`.
- Incidents: `svcListIncidents()`, `svcSaveIncident(report, pendingImages)`, `svcReviewIncident(id, status, comment)`, `svcUpdateIncident(id, updates)`, `svcDeleteIncident(id)`, `svcImageDataUri(image)`.

The original `svcDeleteEmployee` had an undefined `admin` because it captured `requireRole`'s undefined return. The port fixes this by keeping the resolved Super Admin account and enforcing the intended self-delete and last-admin rules.
