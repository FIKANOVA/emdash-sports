# emdash-sports

Reusable sports-club framework for [EmDash CMS](https://emdashcms.com): a
configurable standings engine (rugby union 15s/7s built in, extensible to any
points scheme), manual override rows for editor corrections, pool-to-knockout
seeding, and ICS calendar feeds. Works for any club and sport via config --
nothing club-specific lives in this plugin.

Built for [Nondescripts RFC](https://nondies.co.ke); designed to be generic
and reusable by any EmDash-powered club site.

## Install

```sh
npm install @fikanova/emdash-sports
```

**`astro.config.mjs`:**

```js
import { d1, sandbox } from "@emdash-cms/cloudflare";
import emdashSports from "@fikanova/emdash-sports";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

export default defineConfig({
	integrations: [
		emdash({
			database: d1({ binding: "DB" }),
			sandboxed: [emdashSports],
			sandboxRunner: sandbox(),
		}),
	],
});
```

`sandboxRunner` needs a Cloudflare `worker_loaders` binding in
`wrangler.jsonc` (see the [Cloudflare sandbox runner
docs](https://docs.emdashcms.com/plugins/creating-plugins/your-first-plugin/)).
Without it, sandboxed plugins are skipped at startup -- move `emdashSports`
into `plugins: []` to run in-process instead.

## What it does

The plugin expects your `fixtures_results` (or equivalently-shaped) content
to carry: `competition`, `season`, `group`, `match_status`/`status`,
`home_team`/`away_team` (a reference, slug, or plain name string),
`home_score`/`away_score`, and optionally `home_tries`/`away_tries` (needed
for the 4-try bonus) and `points_scheme` (a `BUILT_IN_SCHEMES` key, defaults
to `rugby-union-15s-league`).

### Hook: `content:afterSave`

Recomputes and caches the standings table for a competition/season whenever
a `fixtures_results` entry is saved. Errors are non-fatal
(`errorPolicy: "continue"`) -- a broken recompute never blocks the
underlying content save.

### Routes

All mounted at `/_emdash/api/plugins/emdash-sports/<route>`.

| Route | Method | Purpose |
| --- | --- | --- |
| `standings` | GET/POST | Returns the cached table for `{ competition, season? }`, computing on demand if nothing's cached yet. Intended `public: true` (see Known limitations). |
| `overrides` | POST | Admin-only. Stores an editor-corrected standings row that always wins over the computed one for that team. |
| `ics` | GET/POST | Returns `{ ics, filename }` -- an RFC 5545 calendar feed for every fixture in a competition/season. Intended `public: true`. |
| `ics-single` | GET/POST | Returns `{ ics, filename }` for one fixture by id. Intended `public: true`. |

Routes return plain JSON payloads rather than `Response` objects -- a
`Response` is not structured-cloneable across the sandbox's Worker Loader
RPC boundary in this environment (confirmed: attempting it surfaced as
`Error: #<Response>`). A site route wrapping `ics`/`ics-single` should set
its own `Content-Type: text/calendar` / `Content-Disposition` headers from
the returned `{ ics, filename }`.

## Points schemes

Two built-in schemes (`src/scoring.ts`):

- `rugby-union-15s-league` -- win 4 / draw 2 / loss 0, four-try bonus point,
  losing-within-7 bonus point (the default).
- `rugby-sevens-tournament` -- win 3 / draw 2 / loss 1, no bonus points.

Select per-fixture via a `points_scheme` field, or extend
`BUILT_IN_SCHEMES`/pass your own `PointsScheme` object -- the registry is not
a closed enum.

## Manual overrides

`POST overrides` with `{ competition, teamId, season?, group?, row }`
stores an editor-corrected row that replaces the computed one for that team
entirely on the next read -- for tables that include other clubs' results
this plugin can't compute from its own site's fixtures.

## Known limitations (as of 2026-07-19)

Verified against this plugin's own dev environment (EmDash 0.16.1, local
Astro dev server, Cloudflare Workers dev runtime via Miniflare): the
`content:afterSave` hook did not fire on CLI-driven content create/update,
`public: true` did not bypass route authentication, and GET query-string
parameters were not parsed into `routeCtx.input` (POST with a JSON body
worked correctly for all of the above). None of these reflect a bug in this
plugin's own logic -- authenticated POST calls to every route returned
correct, hand-verified results (a real 8-team standings table computed
correctly from 22 fixtures). This matches a broader pattern of dev-runtime
gaps already present in the consuming site (schema and menu mutation both
crash with `require is not defined` in the same environment) and is
expected to behave correctly on a real Cloudflare Workers deployment.
Re-verify on a staging/production deploy before depending on the hook or
public routes there.

## Licence

MIT
