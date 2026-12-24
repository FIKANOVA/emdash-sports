# Spec: MatchSheet
Status: Draft        Date: 2026-11-21 (amended 12 December 2026)
Client: internal (Fikanova product, independent of any one club)        Type: tool (open-source plugin suite, starter site, docs, demo)

## Problem

Clubs that want an EmDash site have nothing for sport. The EmDash plugin registry returns no results for "sports" (checked 21 November 2026). Fikanova first wrote three plugins inside one club's site (`emdash-sports`, `emdash-matchday`, `emdash-roles`), but they were rugby-only, read collections by that site's names, and none was published. MatchSheet turns them into one open-source suite that any club in any supported sport can install to set up and run its site.

**Amendment, 12 December 2026:** MatchSheet is fully independent of the Nondies site. Nondies takes its sports data from WTL (ADR 0001 in FIKANOVA/Nondies-site), so it is not a MatchSheet user and there is no Nondies migration (former scope item 12 and MS-23 are dropped).

## Users

- **Club admin**, often a volunteer secretary rather than a developer. Starts a site from the MatchSheet starter, picks a sport, adds teams and fixtures, enters results, and gives other staff and volunteers limited access.
- **Club staff member or volunteer** (club secretary, fixtures secretary, coach, scorer, academy lead, media officer). Edits only their own area.
- **Fan.** Reads fixtures, results and tables, subscribes to calendars, and opts in to match reminders.
- **Plugin developer.** Installs one plugin into an existing EmDash site, reads the docs, and contributes a sport pack.
- **Fikanova.** Maintains the suite, publishes releases and sells setup, hosting and support around it.

## Decisions this spec settles

Each decision has an ID so acceptance criteria and later work can refer to it. These are the parts most likely to change, so they come first.

### M1. One public repository, four packages

Repository `FIKANOVA/emdash-sports`, public, MIT. A pnpm workspace:

```
packages/core       shared types and pure logic: clubs, teams, competitions,
                    fixtures, match events, sport-pack contract. No EmDash imports.
packages/sports     sandboxed plugin: fixtures, results, tables, calendar feeds
packages/matchday   sandboxed plugin: reminders and fan notifications
packages/roles      sandboxed plugin: who can edit and publish which collections
templates/club      starter site: collections, seed, pages for a club
apps/docs           Starlight documentation (matchsheet.fikanova.com)
apps/demo           demo club site built from templates/club (matchsheet.templates.fikanova.com),
                    also the integration-test site in CI
```

- Each plugin is scaffolded to the official layout from `@emdash-cms/plugin-cli` (`emdash-plugin.jsonc`, `AGENTS.md`, agent skills, `tests/` with `@emdash-cms/plugin-test`).
- Each plugin has its own version, changelog and registry release. The CLI supports this: `emdash-plugin release setup --dir <plugin>`, and several plugins can release from one workflow.
- `packages/core` is bundled into each plugin at build time, not installed separately.

### M2. Sport packs

The sports plugin knows nothing about any one sport. A **sport pack** is data plus small pure functions in `packages/core`:

| Part | Example (rugby union 15s) |
|---|---|
| `id`, `label` | `rugby-union-15s`, "Rugby union (15s)" |
| Event types, each with points and a label | try 5, conversion 2, penalty 3, drop goal 3, penalty try 7 |
| Periods | 2 halves of 40 minutes |
| Points schemes for tables | 4/2/0 with try and losing bonus |
| Bonus rules as pure functions over a match | 4 or more tries: +1; lose by 7 or less: +1 |
| Tie-breakers, in order | points, points difference, tries, head to head |
| Table columns | P, W, D, L, PF, PA, PD, B, Pts |

- Version 1 ships three packs:
  - **rugby union 15s** and **rugby sevens**, which must match today's results;
  - **football**, built to prove the model is not rugby-shaped.
- The model covers sports where each side has one score built from events. Cricket and other innings-based sports are a non-goal for version 1.
- A site picks a pack per competition in plugin settings. Mixed sports in one site are allowed.

### M3. Collection names come from settings

Plugins never hard-code collection names.
- Each plugin's settings map roles to collections, for example `fixtures → fixtures_results`, `teams → clubs`.
- `templates/club` creates collections with the default names, so a fresh site needs no mapping.
- An existing site maps its own names.

### M4. Match events are the one format

A match is a list of events: `{ type, team, playerRef?, playerName?, minute?, period? }`. The score is derived from the events using the sport pack.
- A final score may also be entered directly when no events were recorded. The table then uses the score, and bonus rules that need events count as zero.
- The same event format is used for results entry, tables, the calendar feed, and later live scores.
- A future WTL data source must produce this format.

### M5. Roles enforce writes and publishes, not visibility

This is built on EmDash hooks, checked in the installed type definitions on 21 November 2026 (1.5.0) and again on 12 December 2026 (1.7.1, unchanged):
- **Writes:** `content:beforeSave` carries `actor` (`id`, `role`, `source`), and a sandboxed plugin can reject a save with a reason of up to 500 characters.
- **Publishing:** `content:beforePublish`, `beforeUnpublish` and `beforeSchedule` carry the actor and can cancel.
- **Deletes:** `content:beforeDelete` has **no actor**, so roles cannot scope deletes per person.
- **Reading:** there is no read hook, so roles cannot hide collections in the admin.

The roles plugin therefore:
- maps each user (by EmDash user ID, read with `users:read`) to one or more groups;
- maps each group to the collections it may write and the collections it may publish;
- rejects any save or publish outside the actor's groups, whatever the source (admin, REST API, MCP or visual editor);
- leaves EmDash Admins (role 50 or above) unrestricted;
- treats a save with no actor as internal and lets it through, recording it in the plugin's audit storage;
- declares `content:write` and `hooks.content-policy:register` only because EmDash (1.5.0 to 1.7.1) will not run these hooks without them (decided 22 November 2026), and never writes content;
- documents plainly that it does not hide content and does not scope deletes, and recommends that scoped users hold an EmDash role that cannot delete (Contributor or Author).

### M6. Matchday stays a separate plugin

Matchday needs `email:send`; sports needs only `content:read`. Keeping them apart keeps the sports plugin's consent prompt minimal. Matchday's reminder windows, topics and collection names come from settings.

Added 24 December 2026 (founder decision: one form for reminders, club news and events, in Lite; newsletters stay outside MatchSheet):

- **Sign-up pages.** The club starter has `/reminders` (address and a tick box per kind of update), `/reminders/confirm` and `/reminders/unsubscribe`. They are server-rendered, need no client JavaScript, and call Matchday's public routes in-process. Opening an emailed link changes nothing by itself, because mail scanners open links: the visitor presses a button. The pages are never cached.
- **Off until the club opens them.** The `signupPages` setting ("Open email sign-up") is off by default. EmDash 1.7.1 does not tell a sandboxed plugin whether email is connected, so the club turns it on after its test email arrives. Until then `/reminders` offers the calendar feeds. When on, emails link to these pages without any link settings.
- **Retries.** An email the provider refuses is tried up to 5 times, over about 41 hours, and never after it stops being useful (kick-off, the result window, or 48 hours for news). Five refusals in a row stop the run until the next sweep. An attempt whose outcome is unknown is not repeated.
- **Limit.** One address is emailed at most 3 confirmation codes and 3 preference links an hour.

### M7. Starter site, docs and demo

- **`templates/club`** is an EmDash 1.7 site with collections for clubs and teams, competitions, fixtures, players, news, events and pages. It also has a seed for one fictional club and the three plugins preconfigured. A club starts from it with the EmDash template flow, or by cloning it.
- **`apps/docs`** is Starlight, structured like EmDash's own docs (Starlight 0.42, custom stylesheet, overridden `Head` and `PageFrame`), with:
  - "Ask the docs" through `@cloudflare/ai-search-snippet` and a Cloudflare AI Search instance over the docs;
  - a docs MCP server for AI coding tools;
  - `llms.txt`;
  - "Edit page" links to GitHub.

  It has MatchSheet's own logo and colours, never EmDash's branding.
- **`apps/demo`** is a fictional rugby union club with one senior team, a league of six fictional clubs, a season of fixtures and results, and a table. It is reset from its seed nightly by cron. Visitors browse it, and a "Try the demo" button signs them in to one shared account with the Contributor role, scoped by the roles plugin, after a Cloudflare Turnstile challenge. The sign-in exists only in the demo (never in the club starter), sessions last four hours, and the nightly reset removes the account and what it made, signing everyone out.
- **Domains:** the demo is `matchsheet.templates.fikanova.com` (founder, 12 December 2026), following the Gridnara catalogue's `<slug>.templates.fikanova.com` scheme, with the starter listed on templates.fikanova.com. It is a Workers custom domain on the fikanova.com zone, so adding it needs founder approval. The docs go on `matchsheet.fikanova.com`, also a free Workers custom domain on the fikanova.com zone (founder, 13 December 2026: no budget for a separate domain, so `matchsheet.dev` is not bought).

### M8. Publishing and supply-chain safety

- **Publisher:** Gridnara, Fikanova's templates and plugins brand, on the Atmosphere account `gridnara.bsky.social` (DID `did:plc:ekkmne66msf7uy7pwxu2i5e3`; FD-9, done 12 December 2026). It publishes MatchSheet's plugins and templates; its DID is pinned in every manifest's `publisher`. Templates are listed on Gridnara's catalogue (templates.fikanova.com) and plugins on its planned plugins page (plugins.fikanova.com). Fikanova Limited stays the author and security contact.
- **Releases are published by hand by the founder** from a clean, up-to-date `main` (decided 12 December 2026; steps in `RELEASING.md`). Automated releases from GitHub Actions with provenance remain the aim for later versions (MS-21).
- **Repository protection:** `main` is protected with required reviews and CI, release tags are protected, and 2FA is on for the GitHub organisation and the Atmosphere account.
- **Versioning:** any change to a plugin's capabilities, allowed hosts or storage is a new version, and a major one when access widens.
- **Size limits:** every plugin bundle passes `emdash-plugin bundle --validate-only` (256 KB total, 128 KB per file, 20 files, no Node built-ins).

### M9. Club starter look (decided 22 November 2026)

The starter is MatchSheet's first template, so it sets the pattern for every sport. References the founder supplied: a pro rugby club's fixtures and results list, a rugby league table with bonus column, a sevens series' day-by-day match cards and pool tables, and a football table with recent form.

- **Identity comes from the club.** Each club has a main colour, a second colour and a kit pattern (plain, hoops, stripes or halves). The home club's kit is drawn as a band across the header; any club without a crest gets a monogram in its own colours. Nothing in the template is tied to one club's branding.
- **Type:** one condensed display face for headings, team names and scores (self-hosted, latin subset), system fonts for body text.
- **Next match first.** The home page opens with a scoreboard for the next match (or the live one, or the latest result when the season is over).
- **Fixtures and results** are grouped by competition: round, date and time, the match with both crests, venue, then the score or kick-off and a link to the match. On phones each match stacks into a compact block. Tournament competitions (sevens) show matches by day as cards with the pool.
- **Tables** take their columns from the sport pack, plus recent form (last five) on wider screens, crests, our club's row highlighted, and optional zones per competition ("1-4: Semi-finals; 6: Relegation play-off") drawn as coloured bars with a key. Pool competitions show one table per pool.
- **Competition sport field** picks the sport pack when the plugin settings have no line for that competition.

**Revision, 24 November 2026** (founder: the first pass truncated team names and looked dated; references: a sevens series' match cards, a football match centre timeline, a football table with form icons):
- **Match cards everywhere.** Fixtures, results and the home page show each match as a card: competition and round at the top, each team on its own line with its crest and score, kick-off time or result on the right, venue and date below, and a full-width "Match centre" link. Matches are grouped by day. Team names are never cut off.
- **Match centre.** The match page lists events as cards with an icon per event type, the minute, the player and the running score, split by period ("First half", "Half time", "Full time"). Event labels and points come from the competition's sport pack, so any sport works.
- **Tables.** Form shows as round icons (tick, cross, dash) with text for screen readers; zones are a full-height bar at the row's left edge. The table page adds a "Top scorers" panel for the sport's main scoring event (tries, goals).
- **Dark mode** follows the visitor's device setting.

### M10. Implementation standards for the starter (decided 12 December 2026)

From the clean-implementation plan (`docs/plans/2026-12-06-starter-clean-implementation.md`). The look stays as M9; this is how it is built, so the starter is clean enough to publish.

- **Styles:** `styles/tokens.css` (`@layer tokens`), `styles/base.css` (`@layer base`) and an unlayered `styles/theme.css`, the one file a club edits. Layer order is declared once: `@layer tokens, base, components;`. Each component owns a scoped `<style>` in `@layer components`. No literal colours in components.
- **Components render; they do not query.** Pages read through `lib/queries.ts` (filtered, ordered and limited in the database), shape through pure `lib/view/` functions, and pass plain data down. The site context is loaded once per request (`lib/request.ts`); the layout never queries.
- **One match hero** for the home page's next or live match and the match page.
- **Caching:** every public content page passes EmDash cache hints; public routes have route rules on Cloudflare; the admin and API are never cached; a live match has a short lifetime.

## Scope

1. Create the repository structure in M1, with a workspace, CI (typecheck, unit tests, plugin validation, bundle validation, demo build) and the repository files: README, LICENSE (MIT), `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, CHANGELOGs.
2. Extract `emdash-sports`, `emdash-matchday` and `emdash-roles` from FIKANOVA/Nondies-site with their history (`git subtree split`). Scan the full history for secrets and personal data before the first push, and check that no club data, WTL material, shop or GM code came across.
3. `packages/core`: the sport-pack contract, the match-event model, score derivation, table computation with tie-breakers, and pools-to-knockout seeding, all as pure functions with unit tests.
4. Sport packs: rugby union 15s, rugby sevens and football.
5. `packages/sports` 1.0: fixtures, results, tables and calendar feeds, built on core, with collection names from settings (M3).
6. `packages/matchday` 1.0: today's features, with collection names and topics from settings.
7. `packages/roles` 1.0: the enforcement in M5, with group and assignment management through Block Kit admin pages.
8. `templates/club`: an EmDash 1.7 starter with collections, seed and pages.
9. `apps/docs`: Starlight docs with the features in M7, and content covering getting started, each plugin, sport packs, writing a sport pack, roles and their limits, and upgrading.
10. `apps/demo`: the demo club in M7, with a nightly reset.
11. Registry releases of the three plugins through automated releases (M8), with listings carrying an icon, screenshots and the keywords "sports, rugby, football, fixtures, results, league table, club".
12. Implementation standards for the starter and demo (M10).

## Non-goals

- Live in-match scoring. It is designed separately (Durable Object per match). It reuses the M4 event format, but it is not part of this spec.
- Innings-based sports (cricket, baseball) and timed or ranked sports (athletics, swimming, golf).
- Commerce, tickets and memberships. The shop stays site code in each club's site. DashCommerce is a separate project.
- Hiding collections from users in the admin, and per-person delete rules. EmDash 1.7 offers no hook for either (M5).
- Native (npm) plugins, React admin pages and Portable Text match blocks. Everything here is sandboxed.
- A hosted multi-club service, billing or club sign-up. Each club runs its own site.
- WTL integration. Only the M4 format is kept compatible.
- Real club or player data in the repository, docs or demo. Everything is fictional.
- Translating the docs. English only in version 1.

## Constraints

- **Stack:** EmDash 1.7.1 (upgraded from 1.5.0 on 12 December 2026) and Astro 7, on Cloudflare Workers with D1, R2 and the Worker Loader sandbox runner (Workers Paid, active per FD-7). Docs on Starlight 0.42. pnpm and TypeScript strict.
- **Registry:** sandboxed plugins only, within the bundle limits in M8. Publishing needs the Gridnara Atmosphere account, which only the founder can sign in to.
- **Licence:** MIT. EmDash is MIT too, so its docs structure may be reused with attribution, but not its branding.
- **Privacy:** fictional data only. History is scanned before the repository goes public, and anything personal or secret found is removed from history before the first push.
- **House style:** British English in code, docs and copy. The demo and docs are mobile-first at 360px.
- **Production:** no deploys to any club's production resources. Docs and demo deploy to their own Workers in the Fikanova account (`2e98a4f98d5c9c9c2013953df149748b`), after confirming the account.
- **Plugin code has one home:** this repository. Sites install released versions only.

## Acceptance criteria

### Repository and safety
- [ ] **MS-1** The repository has the M1 layout. `pnpm install && pnpm -r test && pnpm -r build` passes on a clean clone.
- [ ] **MS-2** A full-history secret scan (`betterleaks` in git mode, or `gitleaks detect` over all commits) is clean before the first push. The scan output is recorded in the first PR.
- [ ] **MS-3** No real person's name, photo, phone number or email appears in the repository, its history, the docs or the demo (checked by review and a search for the source club's player names).
- [ ] **MS-4** `main` and release tags are protected. 2FA is on for the GitHub organisation. `SECURITY.md` gives a contact address that receives mail (tested).

### Core and sport packs
- [ ] **MS-5** `packages/core` has no imports from `emdash`, `astro` or `cloudflare:*`.
- [ ] **MS-6** For every built-in pack, unit tests cover score derivation from events, every points scheme, every bonus rule and every tie-breaker.
- [ ] **MS-7** The rugby union 15s pack reproduces today's `emdash-sports` results: a recorded set of fictional fixtures in the original plugin's shape gives an identical table before and after.
- [ ] **MS-8** The football pack computes a 3/1/0 table with goal difference and goals scored as tie-breakers, with no rugby concepts (tries, bonus points) in its definition.
- [ ] **MS-9** A match entered as a final score with no events produces the same table position as the equivalent events, with event-dependent bonuses counted as zero.

### Plugins
- [ ] **MS-10** No plugin source contains a hard-coded collection name outside its settings defaults (checked by a test that greps the built bundle for the default names only in the settings module).
- [ ] **MS-11** Each plugin passes `emdash-plugin validate` and `emdash-plugin bundle --validate-only`.
- [ ] **MS-12** Sports declares only `content:read`. Matchday declares only `content:read` and `email:send`. Roles declares only `content:read`, `content:write`, `hooks.content-policy:register` and `users:read`: EmDash (1.5.0 to 1.7.1) skips `content:beforeSave` without `content:write` and the publish hooks without `hooks.content-policy:register` (founder decision, 22 November 2026: enforce). Roles never writes content itself. None declares `allowedHosts`.
- [ ] **MS-13** Roles, in a test site: a user in group "academy" saving a `news` entry is rejected with a readable reason, through the admin API and through MCP. The same user saving an `academy` entry succeeds. An Admin saving anything succeeds. Publishing outside the group is cancelled.
- [ ] **MS-14** Roles documentation states, on the plugin's first docs page, that it does not hide content and does not scope deletes.
- [ ] **MS-15** Matchday sends a pre-match reminder and a full-time result to an opted-in test address in the demo, and none to an address that has not confirmed.

- [ ] **MS-30** An email the provider refuses is sent by a later sweep, once, and the other subscribers still get theirs. When the provider refuses everything, the run stops and nobody is mailed twice once it recovers. A list too long for one run on Cloudflare (30 calls out of the sandbox) goes out over several, once per subscriber.

### Starter, docs and demo
- [ ] **MS-31** In the starter, with email sign-up open, a visitor signs up at `/reminders`, confirms from the email, gets a reminder and unsubscribes from its link, all without client JavaScript. Opening either link without pressing the button changes nothing. With sign-up closed, no form is shown.
- [ ] **MS-16** A new site created from `templates/club` runs locally with the three plugins active and the fictional seed visible, with no manual admin steps.
- [ ] **MS-17** `matchsheet.fikanova.com` serves the Starlight docs with working search, "Ask the docs", `llms.txt`, a docs MCP endpoint and "Edit page" links.
- [ ] **MS-18** `matchsheet.templates.fikanova.com` serves the fictional club. After an edit made through the demo login, the nightly reset restores the seed (shown by one recorded reset).
- [ ] **MS-19** The demo login cannot publish, delete or edit outside its group (MS-13 rules applied to the demo).

### Registry
- [ ] **MS-20** All three plugins install from the registry on a clean EmDash 1.7 site through the admin's Registry page, with the consent dialog listing exactly the MS-12 capabilities.
- [ ] **MS-21** Deferred (12 December 2026): first releases are published by hand without provenance. Once automated releases are set up, each release is produced by the GitHub Actions workflow with provenance (shown in the registry's release record).
- [ ] **MS-22** A registry search for "sports" returns MatchSheet Sports.

### Nondies migration
- **MS-23** Dropped 12 December 2026: Nondies uses WTL, not MatchSheet. The ID is not reused.

### Standing criteria for the web builds (docs and demo)
- [ ] Works at 360px width first, and at 1440px.
- [ ] LCP under 2 s on a throttled connection for the docs home and the demo home.
- [ ] Semantic HTML, meta and OG tags; JSON-LD `SportsTeam`, `SportsEvent` and `SportsOrganization` on the demo; labelled inputs; keyboard-navigable.
- [ ] No secrets in the repository.

- [ ] **MS-24** The starter's home, fixtures, results, table, match and team pages follow M9 at 360px and 1440px: no sideways page scroll, kit band and crests in club colours, form and zones shown, pool tables for the sevens sample.

### Implementation standards (M10)
- [x] **MS-25** Every public content page passes EmDash cache hints, and every public route has a route rule.
- [x] **MS-26** No page loads a whole collection: fixture lists are filtered, ordered and limited in the database.
- [x] **MS-27** Component styles are scoped; global CSS is limited to tokens, base and theme; a rebrand needs only `theme.css` and the club's colour fields.
- [x] **MS-28** Helpers and view functions have unit tests; key components have render tests.
- [x] **MS-29** CI checks a production build of the starter at 360 and 1440px, in light and dark: no sideways scroll, no console errors, and an accessibility scan (plus the LCP budget). It runs the built Worker locally with `wrangler dev`; switching it to the deployed preview needs a Cloudflare token secret and a `BASE_URL` (revised 13 December 2026).

## Open questions

All settled by the founder; each line records the decision and its date.

1. **Demo sport.** Settled 13 December 2026: rugby union.
2. **Package names on the registry.** Settled 13 December 2026: slugs `sports`, `matchday` and `roles` under the Gridnara handle, with listing titles "MatchSheet Sports", "MatchSheet Matchday" and "MatchSheet Roles".
3. **Organisation.** Settled 13 December 2026: the repository stays under FIKANOVA.
4. **Domain.** Settled 13 December 2026: no separate domain. The docs use `matchsheet.fikanova.com` and the demo `matchsheet.templates.fikanova.com`.
5. **Licence for sport packs contributed by others.** Settled 13 December 2026: MIT for everything open source, with contributions under the same licence (no CLA).
6. **Linear.** Settled 13 December 2026: one Linear project "MatchSheet" in team FIK.
7. **Lite and Pro.** Settled 13 December 2026: open core. Everything in this spec is MatchSheet Lite (free, MIT). A paid MatchSheet Pro comes after Lite 1.0, with its own spec; its licence, price and delivery are open. Demo sign-in at launch: decided 13 December 2026, superseding "view-only at launch". Visitors sign in at launch with "Try the demo" (a Cloudflare Turnstile challenge, then the shared Contributor account; `apps/demo/README.md`, "Signing in"), so MS-18 and MS-19 are part of v0.1.

## What the founder must do (not automatable)

1. ~~Create the Atmosphere account (FD-9).~~ Done: Gridnara, `gridnara.bsky.social` (`did:plc:ekkmne66msf7uy7pwxu2i5e3`). Still to do: sign in once with `emdash-plugin login gridnara.bsky.social`.
2. ~~Register `matchsheet.dev`.~~ Not needed (13 December 2026). Approve the two Workers custom domains on fikanova.com instead: `matchsheet.fikanova.com` (docs) and `matchsheet.templates.fikanova.com` (demo). Each adds a DNS record.
3. Approve making the repository public, after reviewing the MS-2 scan.
4. Approve the first registry release of each plugin.
