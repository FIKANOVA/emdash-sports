# Changelog

All notable changes to MatchSheet Roles (`@matchsheet/roles`, registry slug `roles`) are documented here.

## 0.1.2 (unreleased)

### Fixed

- On Cloudflare, the Roles admin page failed to open once about 28 people were in groups, because it looked them up one by one and EmDash stops a sandboxed plugin after 30 calls. It now reads accounts in pages. Saving and publishing rules were not affected.

## 0.1.1 (21 December 2026)

### Changed

- Released through EmDash automated releases from GitHub Actions, with build provenance. No change to code, permissions or settings.

## 0.1.0 (14 December 2026)

Rebuilt on EmDash 1.5 hooks (SPEC M5).

### Added

- Groups map to the collections members may save in and the collections they may publish in.
- Members are assigned to groups by EmDash user ID; the admin page also accepts an email address.
- `content:beforeSave` rejects saves outside the actor's groups with a readable `SAVE_REJECTED` reason, for the admin, REST API, MCP and visual editor.
- `content:beforePublish`, `beforeUnpublish` and `beforeSchedule` cancel publication changes outside the actor's groups.
- EmDash Admins (role 50 or above) are unrestricted. Saves and publication changes with no actor pass and are written to the audit log, as are rejections and cancellations.
- Block Kit admin page "Roles" for groups, members and recent audit entries, with a banner stating the plugin's limits.
- Private routes: `groups/list`, `groups/save`, `groups/delete`, `assignments/list`, `assignments/save`, `assignments/delete`, `audit/list`, `check`.
- Vitest unit tests for the policy and plugin-level tests through `@emdash-cms/plugin-test`.

### Changed

- Registry slug is now `roles`, display name "MatchSheet Roles".
- Taxonomy-term filters and the read/write/publish/delete action ceiling are gone: EmDash 1.5 cannot enforce reads or per-person deletes, so the plugin no longer models them.
- Capabilities: `content:read`, `content:write`, `hooks.content-policy:register`, `users:read`. EmDash 1.5 requires the two middle ones to run the enforcement hooks.

### Removed

- The `content:beforeDelete` hook. Its event has no actor, so it could never scope deletes per person.
