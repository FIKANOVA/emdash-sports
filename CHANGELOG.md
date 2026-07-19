# Changelog

All notable changes to `@fikanova/emdash-roles` are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

## 0.1.0 -- 2026-07-19

Initial release. BUILD_PLAN.md M4.

### Added

- `policy.ts`: pure, framework-free policy engine -- `RoleGroup` (collections
  + action ceiling + optional taxonomy-term filter), `Assignment`
  (`userId`/`groupId`), `evaluate()` (fail-closed allow/deny decision,
  union across a user's groups), `entryInScope()` (fail-closed taxonomy
  scoping), `actionAllowed()` (cumulative read < write < publish, with
  `delete` as an asymmetric top rung -- only a `delete` ceiling grants
  delete, but `delete` implies everything below it), `collectionsForUser()`,
  `lintGroup()` (flags configs that would silently always-deny, e.g. an
  empty taxonomy-term list).
- 23 unit tests (`node:test` via `tsx`, zero new test-runner dependency,
  matching `@fikanova/emdash-sports`'s convention) covering every deny path
  named in SPEC.md/BUILD_PLAN.md M4 item 3: out-of-scope collection,
  cross-scope taxonomy term, action above ceiling (including the delete
  asymmetry), a privilege-escalation attempt, and the multi-group union
  case.
- `emdash-plugin.jsonc` manifest: `content:read` + `users:read`
  capabilities, `groups`/`assignments`/`audit` storage collections.
- `src/plugin.ts`: `content:beforeSave`/`content:beforeDelete` best-effort
  enforcement hooks (fail-open when the acting user can't be resolved,
  fail-closed otherwise, audit-logged either way); `check`/`groups-list`/
  `groups-save`/`groups-delete`/`assignments-list`/`assignments-set`/
  `assignments-remove`/`audit` API routes; a Block Kit `admin` route
  (group table + create form, assignment table + assign form, an
  always-visible enforcement-boundary banner).
- Sandboxed-plugin format (manifest + `src/plugin.ts`, built via
  `@emdash-cms/plugin-cli`), registered in the site's `astro.config.mjs`
  under `sandboxed: []` alongside `emdash-sports`.
- README.md's "What this plugin cannot do" section: a deliberately blunt
  writeup of the real enforcement boundary (EmDash core's admin UI/REST
  API/MCP are gated only by the five built-in global roles, with no plugin
  extension point in that dispatch path) and the recommended operating
  model (pair narrow EmDash global roles with this plugin's finer scoping,
  rather than treating it as a full RBAC replacement).

### Known limitations

Documented in full in README.md and as code comments in `src/plugin.ts`.
Summary: in this project's local dev runtime (EmDash 0.16.1, Cloudflare
Workers dev-isolate via Miniflare), `content:beforeSave`/`beforeDelete` did
not fire on CLI-driven content mutations -- same family of gap already
logged against `emdash-sports`'s `content:afterSave` and this site's own
schema/menu-mutation blockers (a `require is not defined` Workers
dev-isolate incompatibility). All nine routes were hand-verified working
correctly end-to-end (authenticated POST + `X-EmDash-Request` header),
including the full deny/allow matrix, matching the unit-tested policy
engine exactly.
