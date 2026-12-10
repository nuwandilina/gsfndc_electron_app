---
name: Team leader productivity access
description: Access boundary for team leaders using operator productivity reports.
---

Team leaders may open the Operator Productivity and Operator Productivity - GR Activity reports, but can only search and view employees whose reporting line is their own employee number. Enforce this on the server for suggestions and report requests, not only in navigation.

**Why:** The user explicitly requires these report menus for team leaders while limiting their data to employees assigned to the signed-in leader.

**How to apply:** When extending team leader access to productivity reports, preserve per-request employee assignment checks and do not grant access to all-employee report queries.
