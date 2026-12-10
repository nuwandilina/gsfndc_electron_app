---
name: Import batch retry safety
description: Idempotency behavior for large client uploads whose database save may succeed even when the response is lost.
---

For batched imports, row-level duplicate prevention is not enough to make response retries accurate: replaying an already committed batch can turn originally created rows into reported duplicates. Store the final per-batch result under a stable request ID, and bind that ID to a hash of the batch payload so it cannot be reused for different rows. Keep the client’s pending batch and request ID until it has received a confirmed response.

**Why:** A request can commit on the server while its response is lost; retrying only with row deduplication avoids duplicate data but changes created/duplicate totals.

**How to apply:** Use this pattern for any large upload processed over multiple requests. Keep result recording atomic with the batch’s data writes where the store supports transactions, and preserve pending client state after network errors.

Keep the per-batch upload progress visible rather than covering it with the global loading mask used for single-request actions.

**Why:** The user could not distinguish a progressing productivity upload from a stalled upload when the full-page spinner covered its reading, checking, and upload progress.

**How to apply:** Show the import's own phase, row counts, and completion percentage throughout the upload. Disable duplicate submissions and preserve the pending batch on errors; do not replace these indicators with a generic blocking spinner.
