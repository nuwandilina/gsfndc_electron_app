---
name: Nested client dependency installs
description: Keep dependencies for the nested client package in its own manifest and lockfile.
---

When adding a dependency used only by the client, make sure it is recorded in `client/package.json` and `client/package-lock.json`. The package-management installer targets the workspace root rather than the nested client directory.

**Why:** A root-only dependency may be available in the current shared `node_modules` but missing when the client is installed independently.

**How to apply:** Check both manifests after installing a client package. If the installer added it at the root, install it with the client prefix, remove the accidental root dependency, and rerun the client build and tests.
