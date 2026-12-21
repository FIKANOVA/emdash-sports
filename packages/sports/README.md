# MatchSheet Sports

Fixtures, results, league tables and calendar feeds for
[EmDash](https://emdashcms.com) sites, for any club and any supported sport.
Part of [MatchSheet](https://github.com/FIKANOVA/emdash-sports), an
open-source sports suite for EmDash.

- **Sport packs:** rugby union (15s), rugby sevens and football are built
  in. Each competition can use a different pack.
- **Tables** computed from your fixtures, with bonus points and
  tie-breakers from the sport pack, and manual override rows for results
  you cannot enter.
- **Calendar feeds** that fans can subscribe to.
- **One permission:** the plugin only reads content (`content:read`). It
  makes no network requests.

## Install

From the EmDash admin: **Plugins → Registry**, search for "sports", install
**MatchSheet Sports**. The consent dialog lists one capability: reading
content.

Or from npm, as a sandboxed plugin in `astro.config.mjs`:

```js
import { d1, sandbox } from "@emdash-cms/cloudflare";
import sports from "@matchsheet/sports";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

export default defineConfig({
	integrations: [
		emdash({
			database: d1({ binding: "DB" }),
			sandboxed: [sports],
			sandboxRunner: sandbox(),
		}),
	],
});
```

`sandbox()` needs a `worker_loaders` binding in your Wrangler configuration;
see EmDash's [plugin sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/)
page.

## Settings

Open **Plugins → MatchSheet Sports → Settings**, or write them through
EmDash's plugin settings API. A site created from the MatchSheet club
starter needs no changes.

| Setting | Default | Meaning |
|---|---|---|
| `fixturesCollection` | `fixtures_results` | Collection holding fixtures and results. |
| `teamsCollection` | `clubs` | Collection holding clubs or teams, used for names in tables and calendars. Optional. |
| `competitionsCollection` | `competitions` | Collection holding competitions, when fixtures reference one. Optional. |
| `defaultPack` | `rugby-union-15s` | Sport for competitions not listed in `competitionPacks`: `rugby-union-15s`, `rugby-sevens` or `football`. |
| `competitionPacks` | empty | One line per competition, see below. |
| `publishedOnly` | on | Leave draft fixtures out of tables and calendars, including single-fixture calendar links, and never show the names of draft teams or competitions. The table and calendar routes are public, so turn this off only if drafts may be seen by anyone. |

`competitionPacks` takes one competition per line. The left side is the
competition's id, slug or name (case does not matter); the right side is a
sport-pack id and, optionally after a comma, a points-scheme id:

```
Fictional League = rugby-union-15s
Fictional Sevens = rugby-sevens, rugby-sevens-tournament
Five-a-side Cup = football
```

Problems in the settings (an unknown pack, a misspelt collection) are
listed by the `config` route, and the plugin falls back to the defaults.

## Fixture fields

The plugin reads these fields from each entry in the fixtures collection:

| Field | Notes |
|---|---|
| `competition` | Text, or a reference to a competitions entry. Required; entries without it are ignored. |
| `season`, `group` (or `pool`) | Text. Used to slice tables and feeds. |
| `match_status` (or `status`) | `ft`, `completed`, `full-time` or `result` count in tables. `live`, `cancelled`, `postponed`, `abandoned` and anything else do not. |
| `home_team`, `away_team` | A reference to a teams entry, its slug or name, or plain text. |
| `home_score`, `away_score` | The final score. When both are set they are used as entered. |
| `events` | Optional list of match events, `{ type, team: "home" \| "away", playerRef?, playerName?, minute?, period? }`, as an array or JSON text. When there is no score, the score is worked out from these with the sport pack's points. |
| `home_tries`, `away_tries` | Optional try counts for rugby bonus points when no events are recorded. |
| `date` (or `kickoff`) | ISO 8601 start time, for calendars. |
| `venue` | Text, for calendars. |
| `points_scheme` | Legacy (0.1.x). Used only when `competitionPacks` has no line for the competition. |

## Routes

All routes are under `/_emdash/api/plugins/sports/`.

| Route | Access | Purpose |
|---|---|---|
| `standings?competition=&season=&group=` | Public | The table as JSON: `{ competition, competitionName, season, group, pack, scheme, columns, rows, computedAt, truncated }`. Cached until a fixture, team or competition changes, or the settings change. Only tables with at least one row are cached. |
| `calendar?competition=&season=&group=` | Public | A `text/calendar` feed. Use it as a `webcal://` subscription link. |
| `calendar?id=` | Public | One fixture as a `.ics` download ("Add to calendar"). |
| `ics?competition=&season=&group=` | Public | The same feed as JSON `{ ics, filename }`, for site code that sets its own headers (0.1.x contract). |
| `ics-single?id=` | Public | One fixture as JSON `{ ics, filename }`. |
| `overrides` | Editors (`content:edit_any`) | `POST { competition, teamId, season?, group?, teamName?, row }` saves a row that replaces the computed one. `row: null` removes it. |
| `overrides-list` | Contributors and above (`content:read_drafts`) | Every stored override. |
| `config` | `plugins:read` | Settings as the plugin reads them, with warnings. |
| `migrate` | Admins (`plugins:manage`) | One-off upgrade from 0.1.x storage. See below. |

An override `row` has `played`, `won`, `drawn`, `lost`, `pointsFor`,
`pointsAgainst`, `pointsDiff` (worked out when left out), `bonus` (0 when
left out) and `points` (including bonus). An override without a season
applies to every season of its competition.

## Upgrading from emdash-sports 0.1

0.2.0 changes the plugin slug from `emdash-sports` to `sports`, so:

1. Route URLs move from `/_emdash/api/plugins/emdash-sports/…` to
   `/_emdash/api/plugins/sports/…`. Update site code that calls them.
2. If your fixtures collection is not called `fixtures_results`, set
   `fixturesCollection` (and `teamsCollection`) in the settings.
3. EmDash keeps plugin storage per plugin id, so the new plugin cannot see
   the old plugin's manual overrides. Export them from the old install's
   database, for example on Cloudflare D1:

   ```sh
   wrangler d1 execute <database> --remote --json \
     --command "SELECT id, data FROM _plugin_storage WHERE plugin_id = 'emdash-sports' AND collection = 'overrides'"
   ```

   Then send the rows to the new plugin as an admin, first as a dry run:

   ```http
   POST /_emdash/api/plugins/sports/migrate
   { "dryRun": true, "overrides": [ { "id": "…", "data": "{…}" } ] }
   ```

   Check the report (`imported`, `skippedExisting`, `invalid`), then send it
   again without `dryRun`. Running it twice changes nothing.
4. If the plugin id did not change (for example a local copy you renamed),
   call `migrate` with no body: it re-keys existing overrides to the 0.2.0
   ids and clears the standings cache.

Cached tables are never migrated; they are recomputed on the next read.

## Limits

- `content.list` returns at most 100 entries a page; the plugin follows
  pages up to 5,000 fixtures and sets `truncated: true` beyond that.
- Calendar feeds give each match a two-hour slot.
- Cricket and other innings-based sports are not supported.

## Development

See `AGENTS.md`. Checks: `pnpm test`, `pnpm typecheck`, `pnpm validate`,
`pnpm build`, `pnpm bundle:check`.

## Licence

MIT
