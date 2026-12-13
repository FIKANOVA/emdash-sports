# Plan: a clean implementation of the club starter

Date: 6 December 2026. Status: approved 12 December 2026 with the recommended answers (merge pull request 2 first, edge caching on the demo now). Revised 13 December 2026: presets come before the first registry release, not after (founder's decision). Steps 0 to 6 are built.
Scope: `templates/club` (and `apps/demo`, which reuses its pages), plus the CI fix the first pull request needs.
Spec: `SPEC.md` M9 says what the starter shows. This plan is about how it is built, so that it is clean enough to publish as MatchSheet's first template.

## Why

The starter now looks right (match cards, match centre, tables with form, club summaries, dark mode). It got there in three fast passes driven by screenshots, and the code shows it:

| Area | What I found (measured 6 Dec) | Why it matters |
|---|---|---|
| Styles | One global stylesheet of 2,239 lines; 8 media-query blocks; the same sizes set in three places (base, small phones, wide screens); hard-coded `#fff` inside dark panels. Only one unused class, so the size is real, not leftovers. | A club developer cannot find "the file to change". Every fix risks breaking another page. |
| Two heroes | The home page uses the older scoreboard (`.scoreboard`, `.sb-*`); the match page uses the new header (`.mh-*`). Two designs, two sets of rules. | Inconsistent look; double maintenance. |
| Repeated markup | Form icons written out twice (table and club page); inline SVG icons in four components; the "A \| B" separator style written four times. | Small, but exactly what a reviewer of a public template notices. |
| Data loading | Pages load whole collections (fixtures up to 2,000 rows) and filter in JavaScript; the layout reloads all clubs when a page forgets to pass ours; 22 load calls across pages. | Slow and costly as a season grows. EmDash can filter, order and limit in the database (`where`, ranges, `orderBy`, `limit`). |
| Caching | No page calls `Astro.cache.set(cacheHint)`; no cache provider. Every visit renders in the Worker and reads D1. | EmDash's own rule for templates. Without it, publishing cannot purge cached pages, so caching cannot safely be turned on. |
| Tests | The new helpers (club colours and contrast, zones, form, running score, top scorers, view logic) have no unit tests. No component render tests. No browser checks in CI. | The 360px and overflow bugs were caught by eye, not by tests. |
| CI | Build, typecheck and tests pass on pull request 1. The secret scan fails on two false positives in history: a test-only secret in `packages/matchday/tests/plugin/matchday.test.ts` and a comment in an old `src/push.ts`. | A red check blocks branch protection. Fix: a `.gitleaksignore` with the two fingerprints, no history rewrite. |
| Local dev | After a hot reload, the local plugin sandbox sometimes hangs and tables come back empty until the dev server restarts. Production is not affected. | Confusing for anyone trying the template. Document it, and report it to EmDash. |

## What good looks like (research)

- **EmDash themes** are plain Astro projects: `layouts/Base.astro`, `components/`, `pages/`, `styles/`, `seed/seed.json`. Current templates keep design values in `styles/tokens.css` inside a CSS layer and leave an unlayered `styles/theme.css` for the site's own overrides, so a rebrand touches one file with no specificity fights. Content pages call `if (Astro.cache?.enabled) Astro.cache.set(cacheHint)` with the hint every query returns, so publishing purges exactly the pages that show that content.
- **EmDash queries** filter and order in the database: `where` takes exact values, lists and `{ gte, lt }` ranges on content fields (since 0.16), plus `orderBy` and `limit`. The fixture fields we filter on (`date`, `competition`, `season`, `team`, `match_status`, `pool`) are already indexed in our seed.
- **Route caching on Cloudflare**: `cache: { provider: cacheCloudflare() }` with `routeRules` per public route (for example `maxAge: 300, swr: 86400`). A cache hit never runs the Worker. Caveats: give every public route a rule (a root `[...slug]` rule would also match the admin), keep the admin and API out, and use `toolbar: "client"` so signed-in editors still get the editing toolbar on cached pages.
- **Astro styling**: scoped `<style>` in each component is the default; global CSS only for tokens, reset and type. The container API (in Astro 7.4) renders a component to HTML in a unit test.
- **Reference UIs** the founder chose (SVNS match cards and match centre, Google's table, the football match feed): one card language, team colour as identity, numbers that line up, light weights, hairline rules.

## Target structure

```
templates/club/src/
  styles/
    tokens.css     @layer tokens: every colour, size, space, radius, light and dark
    base.css       @layer base: reset, type scale, links, focus, layout shell
    theme.css      unlayered, empty except commented examples: the one file a club edits
  components/
    ui/            Icon (one registry of SVG paths), Crest, Tag, FormGuide, MetaList, SectionHead
    match/         MatchCard, MatchGrid, MatchHero (home "next match" and match page), Timeline, MatchStats
    table/         StandingsTable, CompetitionTable, TopScorers, ZoneKey
    club/          ClubHero, StandingCard
  lib/
    queries.ts     every EmDash read: filtered, ordered, limited; returns entries and cache hints
    request.ts     per-request memo on Astro.locals (site context loaded once per request)
    view/          pure functions that turn content into what components show (card, table row,
                   timeline rows, club summary); no Astro, fully unit-tested
    kit.ts, zones.ts, form.ts, sport.ts, format.ts   (kept; tested)
  layouts/Base.astro   head, header, footer; takes the site context, never queries on its own
```

Rules for the code:
1. Components render; they do not query. Pages fetch through `queries.ts`, shape through `view/`, and pass plain data down.
2. Each component owns its styles in a scoped `<style>` wrapped in `@layer components`. Layer order is declared once: `@layer tokens, base, components;`. `theme.css` stays unlayered, so it always wins.
3. No literal colours in components: tokens only. Club colours keep arriving as `--club`, `--club-2`, `--on-club`, `--kit` on `<html>`.
4. One hero component with two uses: the home page's next or live match, and the match page.
5. Every content page passes its cache hints; live matches get a short lifetime.

## Steps (one pull request each)

**0. Unblock CI** (small, on pull request 1). Add `.gitleaksignore` with:
```
8739acd517a54e830f971f738f8762a36bab4a49:packages/matchday/tests/plugin/matchday.test.ts:generic-api-key:15
58b84e3f2eff63202bb9a696133f8d6845f0ba25:src/push.ts:generic-api-key:7
```
and rename the test constant to an obviously fake value. Merge pull request 1, so every later step runs through CI.

**1. Baseline.** Merge pull request 2 (current UI) after your review. It works and is deployed; the clean-up then keeps the same look, which is easy to check with before-and-after screenshots.

**2. Styles and components.** Split `global.css` into tokens, base and theme; move each component's rules into its own scoped style; build the `ui/` primitives (Icon, FormGuide, MetaList, Tag); replace the home scoreboard with `MatchHero`; remove hard-coded colours. Done when screenshots at 360, 900 and 1440px in light and dark match the baseline, and `global.css` is gone.

**3. Data layer.** `queries.ts` with database-side filters: upcoming matches (`match_status` not finished, `date` from three hours ago, ordered by date, limited), latest results (finished, newest first, limited), per competition, per club (two queries, home and away, merged). `request.ts` memoises the site context per request; the layout stops loading clubs itself. `view/` functions with unit tests. Done when no page loads a whole collection and all helpers have tests.

**4. Caching.** `cacheCloudflare()` and a rule for each public route (home, fixtures, results, table, matches, clubs, competitions, teams, players, news, events, calendar); every page passes its hints; a live match sets a short lifetime (about 15 seconds); `toolbar: "client"`. Verify on the demo preview with a production build: `Cache-Tag` headers present, publishing a result purges the home page and table. Optional later: EmDash's KV object cache (needs a KV namespace).

**5. Quality gates in CI.** Unit tests (lib and `view/`); component render tests with Astro's container API; after the preview deploy, a browser job (Cloudflare Browser Run) that loads the main pages at 360 and 1440px and fails on sideways scroll, missing tables or console errors, plus an accessibility scan; a Lighthouse budget for the spec's LCP under 2 seconds on a throttled connection.

As built (13 December 2026): the repository has no Cloudflare token, so the browser job uses Playwright and Chromium on GitHub's runner against the starter's production Worker served locally by `wrangler dev`, instead of Browser Run after a preview deploy. Pointing it at a preview is a `BASE_URL` change (see `templates/club/README.md`, "Quality checks").

**6. Theming and docs.** Document `theme.css` with every token; add two or three presets (for example the current dark scoreboard, an all-light one, and one where the club colour fills the header); a "Make it your club's" docs page (change four fields, upload a crest, done). Then the release work (publisher ID, registry).

As built (13 December 2026): three presets (`scoreboard`, the default and the existing look; `light`; `club`, with the match panel in a deepened club colour, since the header was already club-coloured), chosen by one `@import` line at the top of `theme.css`; every token documented in `templates/club/README.md` ("Every token"); and the docs guide `guides/make-it-your-clubs`. The release work follows separately.

## Spec changes this needs

Add M10 "Implementation standards" to `SPEC.md` with criteria:
- MS-25 Every public content page passes EmDash cache hints, and public routes have route rules.
- MS-26 No page loads a whole collection; fixture lists are filtered, ordered and limited in the database.
- MS-27 Component styles are scoped; global CSS is limited to tokens, base and theme; a rebrand needs only `theme.css` and the club's colour fields.
- MS-28 Helpers and view functions have unit tests; key components have render tests.
- MS-29 CI checks the deployed preview at 360 and 1440px (no sideways scroll, no console errors, accessibility scan).

## Decisions for the founder

1. Merge pull request 2 as the baseline before the clean-up (recommended), or hold it and fold it into the clean-up?
2. Turn on edge caching for the demo now (recommended), knowing editors may briefly see the cached public page?
3. Presets (step 6) before the first registry release, or after? Decided 13 December 2026: before. They were built in step 6, ahead of the release work.
