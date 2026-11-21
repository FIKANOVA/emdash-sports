# Changelog

All notable changes to `@fikanova/emdash-sports` are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

## Unreleased

### Added

- `./ics` subpath export (`package.json`) pointing directly at
  `src/ics.ts`'s source -- lets site code (or any consumer) import
  `buildIcsFeed`/`buildIcsSingleEvent` with zero plugin-runtime dependency,
  sidestepping the dev-runtime gap logged below where the plugin's own
  `ics`/`ics-single` routes don't behave as documented locally. This is the
  concrete next step the M3 build log recommended: "the
  `buildIcsFeed`/`buildIcsSingleEvent` functions are already pure and
  importable straight into an Astro route." Used by the site's
  `/calendar/[id].ics.ts` route (BUILD_PLAN.md M3 item 6's "Add to
  calendar" UI, wired up after M4).

## 0.1.0 -- 2026-07-19

Initial release. BUILD_PLAN.md M3.

### Added

- `scoring.ts`: scoring-event point values (try 5 / conversion 2 / penalty 3
  / drop goal 3 / penalty try 7); `PointsScheme` registry with two built-in
  schemes (`rugby-union-15s-league`: 4/2/0 + four-try and losing bonus
  points; `rugby-sevens-tournament`: 3/2/1, no bonus).
- `standings.ts`: `computeStandingsWithScheme` -- league/pool table
  computation from completed matches under a configurable scheme, with
  manual-override support (editor-corrected rows always win) and
  pool-to-knockout seeding/bracket pairing for tournament formats.
- `ics.ts`: RFC 5545 calendar feed generation (`buildIcsFeed`,
  `buildIcsSingleEvent`).
- `emdash-plugin.jsonc` manifest: `content:read` capability, `standings`
  and `overrides` storage collections.
- `src/plugin.ts`: `content:afterSave` hook (recomputes and caches
  standings for the saved fixture's competition/season); `standings`,
  `overrides`, `ics`, `ics-single` API routes.
- Sandboxed-plugin format (current EmDash authoring shape: manifest +
  `src/plugin.ts` built via `@emdash-cms/plugin-cli`), registered in the
  site's `astro.config.mjs` under `sandboxed: []`.
