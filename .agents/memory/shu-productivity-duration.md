---
name: SHU productivity duration
description: The duration calculation rule for SHU Consolidation in Operator Productivity.
---

For SHU Consolidation, movement duration is the time gap between consecutive `MovementCompleted` actions for the same employee. Do not require a matching movement ID or use `MovementStarted` to calculate this duration. Attribute each interval to the date of the earlier completion that starts it, even when the later completion falls on a different date. Count each completion event on its own date; calculate the average using only available consecutive-completion intervals, so the first event can count without contributing an interval.

**Why:** The user's SHU activity data records completion events with distinct movement IDs, so matching starts or repeated movement IDs leaves valid SHU durations out of the report. The user clarified that an interval starting on one day belongs to that day even if its next completion is on the following day, and that movement count must include the first event even though no duration interval exists for it.

**How to apply:** Preserve consecutive-completion duration calculation, start-date interval attribution, and separate movement/interval counts when changing Operator Productivity duration logic, date-range handling, or report descriptions. Location-type movement totals must use every counted completion, including the first SHU completion, rather than duration intervals alone.
