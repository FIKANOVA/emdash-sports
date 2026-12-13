# MatchSheet club starter

An EmDash 1.7 and Astro 7 website for a sports club, on Cloudflare Workers
with D1, R2 and the Worker Loader plugin sandbox. It comes with the three
MatchSheet plugins (Sports, Matchday, Roles) registered as sandboxed
plugins, collections for everything a club publishes, and sample content for
one fictional rugby union club in a fictional six-club league.

Everything in the sample content is invented. Replace it with your own club.

## What you get

| Page | Address | Notes |
|---|---|---|
| Home | `/` | Next matches, latest results, a compact table, news |
| Fixtures | `/fixtures` | Our upcoming matches by month; `?all=1` shows every club's |
| Results | `/results` | Newest first, with won/lost/drawn for our club |
| Table | `/table` | From MatchSheet Sports' `standings` route, for our main team's competition |
| Competition | `/competitions/<slug>` | The table for any competition |
| Team | `/teams/<slug>` | Squad, next matches, recent results |
| Match | `/matches/<slug>` | Score, match events, report, "Add to calendar" |
| News | `/news`, `/news/<slug>` | Paged list and stories |
| Events | `/events`, `/events/<slug>` | Socials, open days, meetings |
| Calendar feeds | `/calendar` | `webcal://` subscriptions from MatchSheet Sports |
| Clubs, players | `/clubs/<slug>`, `/players/<slug>` | |
| Pages | `/<slug>` | About, Join us, anything in the Pages collection |

EmDash adds `/sitemap.xml`, `/robots.txt` and the admin at `/_emdash/admin`.

All pages are rendered on the server. The only client JavaScript is
EmDash's small editing-toolbar script (see [Caching](#caching)). They are
built for a 360px phone first, use the system font, and include meta, Open
Graph and JSON-LD (`SportsOrganization` on the home page, `SportsTeam` on team
pages, `SportsEvent` on fixtures, results and match pages).

## Collections

The collection names are the MatchSheet plugins' settings defaults, so a new
site needs no plugin settings.

| Collection | Used by | Holds |
|---|---|---|
| `clubs` | Sports and Matchday (`teamsCollection`) | Your club (tick "This is our club") and every opponent |
| `teams` | Site pages | Your club's own sides: senior, women, academy |
| `competitions` | Sports (`competitionsCollection`) | Leagues and cups |
| `fixtures_results` | Sports and Matchday (`fixturesCollection`) | One entry per match |
| `players` | Site pages | Squad members |
| `news` | Matchday (`newsCollection`) | News stories |
| `events` | Matchday (`eventsCollection`) | Non-match events |
| `pages` | Site pages | Standing pages |

Fixtures name clubs and the competition by **slug** in plain text fields
(`home_team: "millhaven"`), which the plugins look up by id, slug or name.

### Entering a result

Open the match in **Fixtures & results** and either:

- type the final score in **Home score** and **Away score**, or
- add **Match events** as JSON, one object per event:
  `{ "type": "try", "team": "home", "minute": 12, "playerName": "A. Player" }`.
  Event types come from the sport pack (`try`, `conversion`, `penalty`,
  `drop_goal`, `penalty_try` for rugby union; see the MatchSheet docs for
  football and sevens).

Set **Status** to `ft` (full time). The table updates on the next page view.
When you enter both, the score is used as typed and the events give bonus
points (tries). The sample results have both.

### Choosing the sport

MatchSheet Sports uses rugby union (15s) unless told otherwise. For another
sport, open **Plugins, MatchSheet Sports, Settings** and set **Default sport**,
or add a line per competition to **Sport per competition**, for example
`five-a-side-cup = football`. The competition's own **Sport** field is for
display only.

## Run it locally

You need Node.js 22 or later and pnpm.

```sh
pnpm install
pnpm dev
```

That is all. On the first start against an empty local database, the dev
server applies `seed/seed.json` (collections and the sample club) by itself:
the log shows `matchsheet:dev-seed … Seed applied`. Open
http://localhost:4321/ for the site. To sign in to the admin as the local
admin `dev@emdash.local`, open
`http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`.

How it works: `scripts/dev-seed.mjs` is a small Astro integration that runs
only under `astro dev`. Once the server listens, it asks EmDash's
`/_emdash/api/setup/status` route whether setup is needed and, only if so,
calls EmDash's own dev setup route, which applies the seed with
`onConflict: "skip"`, creates the local admin and marks setup complete. On
later starts it does nothing, so content you delete locally stays deleted.
Checked from a deleted `.wrangler` state on 22 November 2026: the home,
fixtures, results, table and news pages all showed the sample club on the
first start.

To try EmDash's setup wizard yourself instead, start with
`MATCHSHEET_DEV_SEED=0 pnpm dev` and open `/_emdash/admin`. To start again
from nothing, stop the server and delete `.wrangler/state`.

Astro 7 runs the dev server in the background: `pnpm astro dev logs` shows
its log and `pnpm astro dev stop` stops it.

The three plugins load as sandboxed plugins in local development too; the
log shows `Loaded sandboxed plugin sports:… matchday:… roles:…`.

## Using the template outside this repository

Inside the MatchSheet monorepo the plugins are `workspace:*` dependencies,
so this directory installs only as part of the workspace. To make a
standalone copy:

```sh
node scripts/export-template.mjs ../my-club-site
cd ../my-club-site && pnpm install && pnpm build
```

The export copies the starter without build output, local state or
`node_modules`, and replaces each `workspace:*` range with `^<version>` of
the plugin. **It installs only once `@matchsheet/sports`, `@matchsheet/matchday`,
`@matchsheet/roles` (and their dependency `@matchsheet/core`) are published
to npm at those versions.** Until then, a copy outside the repository, and
EmDash's "create from template" flow, fail at install. Release checklist:

1. Publish the four packages to npm.
2. Run the export into an empty directory, then `pnpm install`, `pnpm build`
   and a smoke request (`pnpm dev`, then `curl -sf http://localhost:4321/fixtures`).
   This belongs in CI as a release job; `pnpm test` here already checks that
   the export leaves no `workspace:` range and no path back into the
   monorepo.
3. Point EmDash's template flow at the exported copy (or a repository made
   from it), not at `templates/club` in the monorepo.

## Deploy to Cloudflare

You need the Workers Paid plan for the Worker Loader binding that runs the
sandboxed plugins.

1. In `wrangler.jsonc`, rename the Worker (`name`), the D1 database and the
   R2 bucket for your club. The `database_id` is a placeholder: create the
   database with `pnpm wrangler d1 create <name>` and paste the id, or delete
   the line and let `wrangler deploy` create it.
2. Set the site address before the first visit, so passkeys are created for
   it: `pnpm wrangler secret put EMDASH_SITE_URL` (or a `vars` entry).
3. Set `EMDASH_ENCRYPTION_KEY` with `pnpm wrangler secret put` before saving
   any plugin secret (Matchday's cron secret is one).
4. `pnpm build && pnpm wrangler deploy`, then open `/_emdash/admin` and finish
   the setup wizard straight away (the first person to finish it becomes the
   admin).

The Cron Trigger (`* * * * *`) runs scheduled publishing and plugin tasks.
For email (Matchday reminders, magic links) add an email provider; see
EmDash's email guide.

## Caching

Public pages are cached in Cloudflare's Workers cache, so most visits never
run the Worker or touch the database.

- **What and for how long.** Every public page (home, fixtures, results,
  table, calendar, matches, clubs, competitions, teams, players, news,
  events and `/<slug>` pages) is fresh for 5 minutes, then served stale for
  up to a day while one request renders it again in the background. A page
  showing a live match (the match page, and any list or home scoreboard with
  a live match in it) is fresh for 15 seconds instead. The settings are in
  `src/lib/cache.ts`: `PAGE_LIFETIME`, `LIVE_LIFETIME` and one route rule per
  public page.
- **Never cached:** the admin and everything under `/_emdash` (including the
  calendar feeds and the API), `?_edit` and preview links, and anything
  rendered for a signed-in user.
- **Publishing purges.** Each page is tagged with what it read: the
  collections it listed and the entries it showed. When you publish,
  unpublish, schedule or delete an entry, EmDash purges that entry's id and
  its collection, so the pages showing it are rendered fresh on the next
  visit. Scheduled entries purge when the Cron Trigger publishes them, which
  is why `src/worker.ts` exports `EmDashWorker` as the default. Settings and
  menu changes purge every page. Tables come from the Sports plugin, which
  works them out from fixtures, so publishing a result purges the table
  pages too. A table override in the plugin's settings shows within 5
  minutes.
- **Editing.** The editing toolbar is delivered on the client
  (`toolbar: "client"`), so every visitor gets the same cached page. If your
  browser is signed in to the admin, an "Edit" button appears; it reloads
  the page with `?_edit`, which is never cached and shows the full toolbar.
  Signed-out visitors opening an `?_edit` address are sent to the normal
  page.
- **Turning it off.** In `astro.config.mjs`, call
  `clubSiteConfig({ cache: false })`. Pages are then rendered on every
  visit.

Caching only happens in the built Worker: `astro dev` never caches.

## Change the look

Step by step, with pictures of each preset: the docs page
[Make it your club's](https://matchsheet.fikanova.com/guides/make-it-your-clubs/).
In short:

1. **Your club's fields.** In the admin, open **Clubs**, open your club and
   tick **This is our club**. Set **Name**, **Main colour**, **Second colour**
   and **Kit pattern**, and upload a **Crest**. The header, kit band, crests,
   buttons and your row in tables follow these fields. The site name in the
   header comes from **Settings**, **Site title**.
2. **A preset (optional).** Change the name in the `@import` line at the top
   of `src/styles/theme.css`:

   | Preset | Looks like |
   |---|---|
   | `scoreboard` (default) | Header in the club's main colour, match panel as a dark scoreboard |
   | `light` | No dark blocks in light mode: header and match panel on the light card colour; the club's colours stay in the kit band, crests and buttons |
   | `club` | Header and match panel both in the club's colour; the panel is a deepened shade so your kit block still stands out |

   Every preset works in light and dark mode (dark mode follows the
   visitor's device), and each keeps text at 4.5:1 or more for any club
   colour: `pnpm test` checks every preset in both modes against 4,096
   colours. A preset only sets tokens; it changes no component.
3. **Your own changes (optional).** Below the `@import` line in
   `src/styles/theme.css`, set any token in the table below. The file is not
   in a CSS layer, so it beats the preset and the starter's own styles
   without `!important`. Keep text at least 4.5:1 against its background.

A rebrand needs only those two things: the club's fields and `theme.css`.

How the styles are organised:

- `src/styles/tokens.css` (`@layer tokens`): every design value.
- `src/styles/presets/*.css` (`@layer tokens`, after `tokens.css`): the
  presets, imported by `theme.css`.
- `src/styles/base.css` (`@layer base`): reset, type, links, focus and the
  page shell.
- `src/styles/theme.css` (no layer): your changes.
- Each component owns its styles in a scoped `<style>` block, in
  `@layer components`. Scoping adds no specificity.
- Components live in `src/components/ui/` (icons, crests, badges, buttons,
  cards, form guide), `match/`, `table/` and `club/`. Icons come from one
  registry, `src/lib/icons.ts`.

### Every token

Names follow shadcn/ui: a surface and the text on it come in pairs (`--card`
and `--card-foreground`). Where dark is blank, the light value is used in
both modes. `pnpm test` fails if a token is missing from this list.

**From your club's fields.** Worked out on every page from the club marked
"This is our club"; do not set these in `theme.css`. The values shown are
the starter's defaults (main colour `#17603F`).

| Token | What it controls | Default |
|---|---|---|
| `--club` | Main colour: header (in `scoreboard` and `club`), buttons, your row in tables, link hover on match cards | `#17603f` |
| `--club-2` | Second colour; the starter's components do not use it, so it is there for `theme.css` | `#ffffff` |
| `--on-club` | Text on the main colour: white, near-black or black, whichever keeps 4.5:1 | `#ffffff` |
| `--kit` | The kit pattern (plain, hoops, stripes, halves) as a background: the band under the header | `var(--club)` |
| `--club-panel` | The main colour deepened, for the match panel in the `club` preset | `#12402e` |
| `--on-club-panel` | Text on `--club-panel` | `#ffffff` |
| `--on-club-panel-muted` | Quieter text on `--club-panel` | `#acbcb6` |
| `--club-panel-accent` | Countdown boxes and borders inside the `club` panel | `#254f3f` |

**Surfaces and text.**

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--background` | The page | `#f6f7f7` | `#0b1114` |
| `--foreground` | Text on the page | `#101a1f` | `#e8eef0` |
| `--card` | Cards, tables, footer | `#ffffff` | `#111b20` |
| `--card-foreground` | Text on cards | `#101a1f` | `#e8eef0` |
| `--muted` | Quiet fills: card footers, table headers, tabs | `#eff2f3` | `#172429` |
| `--muted-foreground` | Secondary text: dates, venues, labels | `#56646c` | `#9aabb2` |
| `--accent` | Hover fill on plain buttons | `#e9edee` | `#1c2b31` |
| `--accent-foreground` | Text on `--accent` | `#101a1f` | `#e8eef0` |
| `--border` | Hairlines and card borders | `#e1e6e8` | `#24343b` |
| `--input` | Outlined buttons and form fields | `#cfd7da` | `#304249` |
| `--ring` | Keyboard focus outline | `#101a1f` | `#d5e0e4` |

**The header.**

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--header` | Header background | `var(--club)` | |
| `--header-foreground` | Header text, menu and focus ring | `var(--on-club)` | |

**The match panel** (the next or live match on the home page, and the top
of a match page).

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--hero` | Panel background | `#18262d` | `#142026` |
| `--hero-foreground` | Panel text and score | `#f3f6f7` | |
| `--hero-muted` | Quieter panel text: kick-off, labels | `#a9b8be` | |
| `--hero-border` | Panel border and dividers | `#2c3f48` | `#2a3d45` |
| `--hero-accent` | Countdown boxes and tabs inside the panel | `#22343c` | `#1f3038` |
| `--hero-live` | "Live" heading and status inside the panel | `#ff9a93` | |
| `--hero-button-edge` | Edge of the main button inside the panel, for panels close to the club colour | `transparent` | |

**Results and states.**

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--win` | Won badge, form guide, timeline | `#157347` | |
| `--draw` | Drawn badge, form guide | `#5d6a72` | `#5b6870` |
| `--loss` | Lost badge, form guide, timeline | `#b42a22` | |
| `--live` | Live badge and live match cards | `#c8281f` | |
| `--on-status` | Text on `--win`, `--draw`, `--loss` and `--live` | `#ffffff` | |
| `--warning` | Postponed and similar badges | `#f8e7a6` | `#4a3d10` |
| `--warning-foreground` | Text on `--warning` | `#4a3b06` | `#f8e7a6` |
| `--card-yellow` | Yellow card in the match timeline | `#f2c230` | |

**Table zones** (the coloured edge on promotion, play-off and relegation
places, and the key under the table).

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--zone-first` | First zone, usually the title or promotion | `#1f6fd1` | |
| `--zone-second` | Second zone | `#d98a14` | |
| `--zone-third` | Third zone | `#7b52c9` | |
| `--zone-danger` | Relegation | `#c23a30` | |

**Demo banner.**

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--notice` | Banner background (only on the demo) | `#fff3c4` | `#3b3315` |
| `--notice-foreground` | Banner text | `#3d3205` | `#f6e7b0` |

**Shape, layout and type.**

| Token | What it controls | Light | Dark |
|---|---|---|---|
| `--radius` | Corner radius of cards and panels; the others follow it | `0.625rem` | |
| `--radius-sm` | Small corners: badges | `calc(var(--radius) - 4px)` | |
| `--radius-md` | Medium corners: buttons, inputs | `calc(var(--radius) - 2px)` | |
| `--radius-lg` | Large corners | `var(--radius)` | |
| `--radius-full` | Pills and round markers | `999px` | |
| `--shadow-sm` | Light shadow on cards and buttons | `0 1px 2px 0 rgb(16 26 31 / 0.06)` | `0 1px 2px 0 rgb(0 0 0 / 0.4)` |
| `--shadow` | Shadow on panels and club headers | two soft layers | darker layers |
| `--gutter` | Space at the page edges | `1rem` (`1.5rem` from 48rem wide) | |
| `--max` | Widest the content gets | `76rem` | |
| `--font-sans` | The text font: Geist, then the system font | `var(--font-display, system-ui), …` | |
| `--weight-light` | Light weight: big numbers | `300` | |
| `--weight-normal` | Body text | `400` | |
| `--weight-medium` | Headings and emphasis; nothing is heavier | `500` | |
| `--text-xs` to `--text-4xl` | The type scale: `--text-xs`, `--text-sm`, `--text-base`, `--text-lg`, `--text-xl`, `--text-2xl`, `--text-3xl`, `--text-4xl` | `0.75rem` to `2.25rem` | |

## Change the sample content

The seed is generated, so collections are defined once for this template and
the demo:

- `scripts/seed-model.mjs`: collections and the fictional league.
- `scripts/template-seed.mjs`: this starter's settings, news, events, pages.
- `pnpm seed:write` regenerates `seed/seed.json`; `pnpm test` fails when the
  two differ.

## Quality checks

```sh
pnpm test        # unit and render tests (no browser): seed validity, plugin
                 # collection defaults, fictional data, first-start seeding,
                 # the standalone export, helpers, view functions, data
                 # boundaries, design tokens, and the key components
pnpm typecheck   # wrangler types, then astro check
pnpm build

# Browser checks: build first. Both start the local production build
# themselves (node e2e/serve.mjs) unless something already answers.
pnpm exec playwright install chromium   # once
pnpm test:e2e    # every main page at 360 and 1440px, light and dark
pnpm test:lh     # Lighthouse: LCP at most 2 s on a throttled phone
```

- **Render tests** (`tests/components/`) render the match hero, match card,
  standings and pool tables, form guide, layout header and empty states with
  Astro's container API, and check their structure: table captions and
  `scope` on headers, spoken labels for scores and form, the current page in
  the nav, the page `<title>`, and no literal colours in the markup. They run
  under `pnpm test` with the rest (`vitest.config.ts` has two projects:
  `unit` and `components`).
- **Browser checks** (`e2e/pages.spec.ts`, Playwright and Chromium) load
  home, fixtures, results, table, calendar, a match, a club, a league and a
  pool competition, a team, a player, news, a story, events and an event, at
  360 and 1440px wide in light and dark. A page fails on any status but 200,
  a console error or page error, sideways scrolling, a missing `<table>` on
  a table page, or a serious or critical accessibility violation found by
  axe-core (WCAG 2.2 A and AA rules). The pages and their sample slugs are
  in `e2e/pages.mjs`.
- **Lighthouse budget** (`e2e/lighthouse.mjs`): the home page, the table and
  a match page, three runs each on Lighthouse's mobile settings (4x CPU
  slowdown, simulated slow 4G); the median LCP must be at most 2000 ms.
  The throttling is simulated from a local load, so it measures what the
  page asks for (HTML, CSS, fonts, images), not Cloudflare's response time.
- **The local production build** (`pnpm serve:build`, `e2e/serve.mjs`) is
  the Worker `wrangler deploy` would upload, run by `wrangler dev` on
  http://127.0.0.1:8788 with local D1, R2 and KV. On its first run it seeds
  the local database by starting `astro dev` once on port 4399. Delete
  `.wrangler/state` to start again from the seed.
- **Against a deployed preview:** set `BASE_URL`, for example
  `BASE_URL=https://preview.example.workers.dev pnpm test:e2e`. Nothing is
  started locally then.

CI runs all of this on every pull request (`starter-browser` in
`.github/workflows/ci.yml`) against the local production build, because the
repository has no Cloudflare token to deploy a preview. Reports are kept as
a build artifact when a check fails.

## Known stopgap

`@astrojs/react`, `react` and `react-dom` (needed by the EmDash admin) are
peer dependencies of `emdash` but are not yet listed in `package.json`.
`club-config.mjs` loads the copies emdash resolves and adds a small Vite
resolver for them. Once the three packages are added to `package.json`,
replace that block with `import react from "@astrojs/react"`.

## Licence

MIT
