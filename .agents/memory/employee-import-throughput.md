---
name: Employee import throughput
description: Performance and duplicate-safety lessons for large employee workbook imports against shared Supabase.
---

For large employee imports against shared Supabase, compare normalized employee numbers and emails first, then use conflict-safe batches rather than sequential per-row RPC inserts. Do not overwrite existing employee records when skipping duplicates.

**Why:** A 1,559-row import through sequential employee creation calls exceeded the execution time limit; a retry-safe batched insert completed the remaining rows quickly.

**How to apply:** Before importing a large workbook, count rows matching existing identifiers, preserve existing accounts, and re-check missing rows before retrying any interrupted write.
