---
name: Supabase shared storage
description: The selected database for both development and published app environments, plus connection requirements in Replit.
---

Use the connected Supabase PostgreSQL database as the shared store for development and published app environments. The user explicitly authorized moving off local SQLite and choosing the workspace SQLite data for this migration; published-only SQLite records were not available to copy.

**Why:** The user wants development and the published app to use the same durable database after losing records in the published local SQLite setup.

**How to apply:** Keep both environments on the shared Supabase store unless the user changes this decision. Supabase's direct endpoint is IPv6-only in this Replit network; use the IPv4 Session pooler URI on port 5432 and verify TLS with the project's Supabase Root 2021 CA certificate.
