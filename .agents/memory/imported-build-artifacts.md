---
name: Imported build artifacts
description: Why Preview must not rely on partly tracked frontend build output.
---

Do not serve Preview from a build folder containing committed HTML but ignored hashed assets.

**Why:** The imported repository included tracked build HTML but not its hashed JavaScript and CSS. After successful rebuilds, the HTML repeatedly reverted to an older build while newer assets remained. The SPA fallback returned HTML for those missing scripts, leaving Preview blank. A restart alone did not prevent recurrence.

**How to apply:** Use a fully generated, ignored output folder for Preview. Verify the HTML's asset URLs against both the filesystem and HTTP content types. Keep missing asset URLs out of the SPA fallback.
