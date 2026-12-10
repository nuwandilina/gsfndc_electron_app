---
name: Inbound receiving planning assumptions
description: User-approved interpretation of missing revised-target and reverse-calculation spreadsheet formulas.
---

For New Planning Model's Inbound Receiving section, revised-target head count is a manual staffing input. The Reverse Calculation card is currently removed; if it is restored, scale volumes in budgeted proportions rather than proportions of entered Actual workload.

**Why:** The source workbook supplied the forward HC formulas but no formula for reverse volumes. A head count alone does not uniquely determine three workload volumes. The user selected budgeted proportions for a reverse calculator, then explicitly asked to remove that card.

**How to apply:** Do not re-add the Reverse Calculation card unless requested. If restored, use budgeted proportions; keep revised-target head count manual.

Daily inbound planning is a sequential carry-forward: the initial request is copied exactly to Shift 1, then each shift's requested cells minus completed cells become the next shift's request. Preserve the difference for Head Count too, rather than recalculating and rounding the remaining volumes into a different count.

**Why:** The user explicitly requested exact cell copies and requested-minus-completed balances for each shift, with all saves attached to the selected date.

**How to apply:** Keep the original request on record even after clearing the entry row. Do not clamp negative balances or silently replace carry-forward Head Count with a newly rounded estimate.

When a saved shift's Actual requested row is manually corrected, save that row only; preserve all later shift requests as they are.

**Why:** The user chose to keep later shifts unchanged when editing a previous shift's requested values.

**How to apply:** Do not automatically propagate edits to later shift rows. Keep the existing sequential carry-forward for normal completion saves.
