---
name: Productivity username reconciliation
description: The narrow account-identity correction allowed during productivity spreadsheet uploads.
---

When a productivity spreadsheet username does not match an employee's current username, automatically change the employee username only if that spreadsheet value exactly matches the employee's existing employee number. Re-key any historical productivity rows stored under the old username for that employee; do not adjust unrelated employees or other username mismatches.

**Why:** The user approved this correction to resolve upload errors caused by accounts whose username differs from their employee number, while explicitly limiting it to that exact match.

**How to apply:** Keep the reconciliation scoped to productivity imports and preserve the employee number and all other account details.

Reconciliation must remain atomic and serialize competing attempts for the same employee, but historical changes must be sent in bounded batches rather than separate network queries per row.

**Why:** A first upload batch containing username mismatches required changes to substantial historical data. Per-row queries over shared PostgreSQL stalled the first batch, and overlapping attempts waited on its locks. Successful parsing and small in-memory import tests did not expose this bottleneck.

**How to apply:** Verify reconciliation with representative historical volumes and concurrent requests on isolated PostgreSQL, including rollback, duplicate-key timestamps, session continuity, and protection of unrelated employees. Do not treat a visible progress indicator as proof that the server batch is progressing.
