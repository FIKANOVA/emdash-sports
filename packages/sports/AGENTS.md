# AGENTS.md: packages/sports (MatchSheet Sports)

Sandboxed EmDash 1.5 plugin: fixtures, results, league tables and calendar
feeds for any club and sport. Read the repository `SPEC.md` (decisions M1 to
M8) before changing behaviour.

## Layout

| Path | Purpose |
|---|---|
| `emdash-plugin.jsonc` | Manifest: slug `sports`, capabilities, storage, settings schema. |
| `src/plugin.ts` | Runtime entry: hooks and routes only. |
| `src/settings.ts` | Settings and defaults. **The only file allowed to name a collection.** |
| `src/content.ts` | Paginated `ctx.content.list` (host cap: 100 per page). |
| `src/fixtures.ts` | Fixture entry to `@matchsheet/core` `Match` mapping; team and competition lookups. |
| `src/tables.ts` | Standings via core `computeTable`, plus the standings cache. |
| `src/overrides.ts` | Editor override rows: validation, storage ids, scope. |
| `src/migrate.ts` | One-off 0.1.x storage migration (`migrate` route). |
| `src/calendar.ts`, `src/ics.ts` | ICS feeds. `ics.ts` is pure and exported as `./ics`. |
| `src/input.ts` | Route input validation. Public routes are internet-facing. |
| `src/storage.ts` | Typed access to the declared storage collections. |
| `src/scoring.ts`, `src/standings.ts` | **Frozen 0.1.x code.** Not imported by the plugin. Kept only for the MS-7 parity tests in core and here. Do not edit or import from plugin code. |
| `tests/unit/` | Node tests: pure modules, MS-7 parity, MS-10/12/22 build checks. |
| `tests/plugin/` | workerd tests through `@emdash-cms/plugin-test`. |

## Rules

- Capabilities stay exactly `["content:read"]`, `allowedHosts` stays `[]`
  (MS-12). Any change to capabilities, hosts or storage needs a new version
  (SPEC M8) and a CHANGELOG entry.
- Never hard-code a collection name outside `DEFAULT_SETTINGS` in
  `src/settings.ts` (MS-10). `tests/unit/build.test.ts` checks the sources
  and the built bundle.
- No scoring or table logic in this package. Use `@matchsheet/core`
  (`packages/core/API.md`). Core is a devDependency and is bundled at build
  time; never move it to `dependencies` (the build would leave it external
  and the probe fails).
- Do not import the main `emdash` package at runtime. Only `emdash/plugin`
  (types and `pluginResponse`) is bundled.
- Use Web APIs only. No Node built-ins in `src/`.
- Validate every route input in `src/input.ts` or `src/overrides.ts`.
- Keep the bundle within the M8 limits: `pnpm bundle:check`.
- Fictional data only in tests and docs. British English.

## Commands

```sh
pnpm --filter @matchsheet/sports test         # unit (Node) + plugin (workerd) projects
pnpm --filter @matchsheet/sports typecheck    # strict, plus the parity tsconfig
pnpm --filter @matchsheet/sports validate     # manifest
pnpm --filter @matchsheet/sports build        # dist/
pnpm --filter @matchsheet/sports bundle:check # registry size and format limits
```

Run only this package's checks; the workerd tests are memory-heavy.
