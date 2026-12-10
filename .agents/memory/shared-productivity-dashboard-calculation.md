---
name: Shared productivity dashboard calculation
description: Reuse the expensive operator productivity calculation shared by login dashboard reports without changing report data.
---

The Productivity dashboard and Movement Productivity report both derive Ideal Time from the same all-employee Operator Productivity calculation for the same date. Reuse that in-flight/result calculation briefly when both load together, but keep the full event-history logic so legacy rows whose stored activity date differs from their timestamp are still included. Invalidate the cache when productivity or employee shift data changes. Dashboard-only optimizations must preserve Movement Productivity's gap-start date/hour attribution when aggregating shared Ideal Time, not just the dashboard's gap totals.

**Why:** The user reported a 24-second login and requires the Productivity dashboard to remain loaded. The two report endpoints duplicate an expensive read and sort; filtering by stored activity date would omit legacy rows with mismatched dates. The user confirmed that narrowing historical context made the first-load speed acceptable after repeat-load caching alone was insufficient.

**How to apply:** Preserve the shared cache around dashboard-only calls, authorization on each endpoint, and invalidation on source-data changes. Do not apply the dashboard cache/window to the full Operator Productivity report.

Keep the dashboard cache freshness limit at 60 seconds unless a cross-instance invalidation mechanism is introduced. Authorized managers can share identical summaries, but every request must still recheck its current permissions.

**Why:** Development and published instances share a database; local invalidation cannot detect writes made by another instance. Longer cache lifetimes would silently lengthen the existing stale-data window.

**How to apply:** Optimize summary computation and avoid unused detail work before extending cache lifetimes. Narrowing history requires proof that earlier movement state, legacy timestamp/date mismatches, and overnight gaps remain unchanged; a plain date cutoff is not safe.

Historical context is not limited to events for the same movement: preserve whole timestamp groups when narrowing a dashboard history read.

**Why:** The legacy equal-time ordering depends on whether start/end events belong to the same movement. Removing tied events from other movements can change that ordering. Earlier terminal events also suppress repeated completions until a new start, and older starts can determine whether an in-window ending contributes to gaps.

**How to apply:** Compare complete report responses against the original full-history path, including prior completions without new starts, tied historical events, overnight endings, and mismatched stored dates. Keep unfamiliar timestamp formats conservative rather than excluding them based on stored activity dates.

Dependent report caches must expire no later than the source calculation they reuse. Do not start a fresh full cache lifetime around an older Ideal Time result.

**Why:** Otherwise two individually short-lived caches can compound their stale-data windows, despite each appearing to honor the shared-database freshness limit.

**How to apply:** Carry the earliest dependency expiry into composed report caches, recheck authorization even on cache hits, and prevent invalidated in-flight work from repopulating newer caches.

For large histories, reduce peak memory through bounded processing rather than dropping historical context or merely increasing the heap limit.

**Why:** Background report calculations exhausted the server heap while the user was on Upload Productivity, making the failure look like an inactivity/network problem.

**How to apply:** Treat post-idle connectivity errors as possible server failures; inspect crash logs before adding retries. Keep the historical calculation semantics above when optimizing memory.

The Overall Productivity dashboard defaults to a warehouse-day window from the prior date at 06:00 through the current date at 06:00. The user chose this 24-hour interval rather than same-date 06:00 endpoints, which would cover only one minute.

**How to apply:** Keep date/time filtering scoped to the Overall Productivity dashboard. Preserve date-only arguments for internal report calls that still depend on the existing full-calendar-day calculation.
