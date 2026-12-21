# Changelog

All notable changes to MatchSheet Sports (`@matchsheet/sports`, registry
slug `sports`) are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/).

## 0.2.3 (unreleased)

### Security

- The public table and calendar routes no longer show the name, logo or sport of a **draft** team or competition. With `publishedOnly` on (the default), 0.2.0 to 0.2.2 left out draft fixtures but still read names from draft teams and competitions. Tables cached by those versions are recomputed.

### Upgrading

- Publish your teams and competitions. One that is still a draft now appears as the reference stored in the fixture, not its name.

## 0.2.2 (22 December 2026)

### Changed

- Registry listing only: removed the calendar feed screenshot, which showed raw feed addresses. No change to code, permissions or settings.

## 0.2.1 (21 December 2026)

### Changed

- Released through EmDash automated releases from GitHub Actions, with build provenance. No change to code, permissions or settings.
- The npm package no longer includes the registry bundle (`dist/*.tar.gz`).

## 0.2.0 (14 December 2026)

Rebuilt on `@matchsheet/core` as part of MatchSheet.

### Breaking

- The `./ics` subpath export is removed. It pointed at a TypeScript source file
  and nothing used it; calendar feeds are served by the plugin's `ics` route.

- Plugin slug is now `sports` (was `emdash-sports`); listing name
  "MatchSheet Sports"; npm package `@matchsheet/sports` (was
  `@fikanova/emdash-sports`). Route URLs move to
  `/_emdash/api/plugins/sports/…`.
- Plugin storage is namespaced by plugin id, so overrides stored by 0.1.x
  must be moved with the new `migrate` route (README, "Upgrading from
  emdash-sports 0.1").
- Override storage ids now include season and group
  (`competition::season::group::teamId`), so overrides for different
  seasons no longer overwrite each other. `migrate` re-keys old records.
- Draft fixtures are left out of the public `standings`, `ics`,
  `ics-single` and `calendar` routes by default (`publishedOnly` is on).
  0.1.x included drafts. Turn the setting off only if drafts may be public.

### Added

- Settings (SPEC M3): `fixturesCollection`, `teamsCollection`,
  `competitionsCollection`, `defaultPack`, `competitionPacks` (a sport pack
  and optional points scheme per competition), `publishedOnly`. Declared in
  `admin.settingsSchema`, so the admin's generated form and the settings API
  both work.
- Football and rugby sevens packs alongside rugby union 15s, from core.
- Match events (SPEC M4): an `events` field on a fixture gives the score
  when no score is entered.
- Team names in tables and calendars from the teams collection; competitions
  can be named by id, slug or name.
- `calendar` route: a real `text/calendar` response for `webcal://`
  subscriptions and single-fixture downloads.
- `migrate` route (admins): one-off upgrade from 0.1.x storage, with dry run.
- `config` route: settings as read, with warnings.
- `overrides-list` route; `overrides` with `row: null` deletes an override.
- Cache invalidation on fixture, team or competition save, delete, publish,
  unpublish and restore, and when settings change.
- Vitest tests: unit tests in Node, plugin tests in workerd with
  `@emdash-cms/plugin-test`, a plugin-side MS-7 parity test against 0.1.x,
  and build checks for MS-10, MS-12 and MS-22.
- `AGENTS.md`.

### Security

- `ics-single` and `calendar?id=` honour `publishedOnly`: a draft fixture's
  id gives "Fixture not found." (404 on `calendar`).
- The public `standings` route caches only tables with at least one row, so
  requests for made-up competitions, seasons or groups no longer add
  storage rows.

### Changed

- Scoring, tables and seeding come from `@matchsheet/core`, bundled at build
  time. The 0.1.x `scoring.ts` and `standings.ts` are no longer used by the
  plugin and stay only as the reference for parity tests.
- The standings `group` input is now honoured; tables can be sliced by pool.
- Overrides route requires the `content:edit_any` permission; `migrate`
  requires `plugins:manage`.
- Route input is validated by hand for every route (no Zod in the bundle).

### Fixed

- Tables and feeds silently stopped at 100 fixtures: `content.list` is capped
  at 100 per page and 0.1.x asked for 500 in one call. The plugin now follows
  cursors.
- Override queries were capped at 100 per page in the same way.
- Season-specific overrides applied to every season.

## 0.1.0 (2026-07-19)

Initial version, developed inside a club site repository: rugby union 15s and
sevens points schemes, standings with manual overrides, pool-to-knockout
seeding, ICS feeds, `content:afterSave` cache recompute.
