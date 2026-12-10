---
name: Productivity autocomplete performance
description: Avoid per-keystroke full-history reads and blocking suggestion refreshes.
---

Keep autocomplete refreshes shared across overlapping requests and keep timed refreshes off the interactive typing path. A suggestion cache is advisory; it must not bypass authorization or change import behavior.

**Why:** The large movement history made per-keystroke scans slow enough to exhaust database connection capacity and make autocomplete appear broken. Larger stream batches alone did not make the cold build sufficiently fast.

**How to apply:** Prefer database-side distinct-value aggregation and background preparation for suggestions. Preserve case-insensitive prefix and substring matching, and show loading or errors instead of silently presenting failures as no matches.

Cache advisory activity identities separately from current employee metadata. Timed background refreshes may use the previous identity set, but access filtering must use current reporting-line data so performance work does not retain outdated employee permissions.
