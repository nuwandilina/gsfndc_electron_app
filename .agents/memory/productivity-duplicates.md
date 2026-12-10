---
name: Productivity duplicate identity
description: The chosen identity rule for avoiding duplicate productivity activity rows.
---

Productivity imports treat rows as duplicates only when the complete normalized source record matches. Do not use movement ID alone as the key: one movement can generate multiple legitimate actions or timestamps.

**Why:** The uploaded file records movement events, not only one row per movement.

**How to apply:** When changing productivity import or storage, keep all source fields in the fingerprint and preserve distinct events that differ in any meaningful activity field.
