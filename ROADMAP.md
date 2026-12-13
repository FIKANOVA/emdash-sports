# MatchSheet roadmap

What we are building next, in order. Each stage lists what it delivers and the
spec criteria (`SPEC.md`, MS-1 to MS-29) it closes. The order is firm; the
months are targets, not promises.

Last updated: 13 December 2026.

## Where we are

- Three sandboxed plugins (Sports, Matchday, Roles) on EmDash 1.7, a shared
  scoring core with rugby union, rugby sevens and football packs, a club
  starter, docs and a demo, all in one repository.
- About 350 tests pass. CI checks the build, types, tests, plugin manifests,
  bundle limits and the full history for secrets.
- Docs and demo run as previews on workers.dev. Nothing is published yet.
- MatchSheet is independent of any one club. Nondies takes its sports data
  from WTL and is not a MatchSheet user.

## v0.1: first publish (December 2026)

Get the plugins and the starter into clubs' hands.

- The publishing guide in `RELEASING.md`, with packages that are ready for npm
  and plugin icons for the registry listing.
- The founder signs in to the Gridnara publisher account
  (`gridnara.bsky.social`); its DID is already pinned in the manifests.
- The three plugins on the EmDash registry and `@matchsheet/*` on npm,
  published by hand by the founder.
- Theme presets in the starter (`scoreboard`, `light`, `club`) and a "Make
  it your club's" docs page: change four fields, upload a crest, done.
  Brought forward to before the first registry release (decided 13 December
  2026).
- The club starter as Gridnara's second template: its own public repository
  with a Deploy to Cloudflare button, a demo at
  `matchsheet.templates.fikanova.com` and a page on templates.fikanova.com.
- A Gridnara plugins page (plugins.fikanova.com) that sends visitors to the
  registry listings.
- The repository goes public, with `main` and release tags protected and
  two-factor sign-in on for the GitHub organisation.
- The security address tested.

Closes: MS-1, MS-2, MS-4, MS-11, MS-12, MS-20, MS-22.

## v0.2: a clean starter clubs can make their own (January 2027)

The starter is the template every club copies, so it has to be easy to read
and change.

- A design system on shadcn's model (background, card, muted, border, ring,
  radius) in plain CSS, with no React or Tailwind, so pages stay light. Cards,
  badges, buttons and tables in one consistent style.
- A header with the club's crest and an icon and label for every section,
  all reachable on a 360px phone and by keyboard.
- Styles split into tokens, base and one `theme.css` a club edits; each
  component owns its styles. One match hero for the home and match pages.
- Pages read from the database with filters and limits, never whole
  collections, and every helper has tests.
- Edge caching with EmDash cache hints, so publishing a result refreshes
  exactly the pages that show it.
- CI checks the preview at 360 and 1440px for sideways scroll, console errors
  and accessibility, and holds the home pages to an LCP under 2 seconds.
- Screenshots on each registry listing.

Closes: MS-24 to MS-29.

## v0.3: live docs and demo (February 2027)

- The demo at `matchsheet.templates.fikanova.com` (decided 12 December 2026)
  and the docs at `matchsheet.fikanova.com`, so the preview addresses stop
  showing a personal name.
- "Ask the docs" through Cloudflare AI Search, a docs MCP endpoint and
  `llms.txt`.
- A demo sign-in (Contributor role, scoped by Roles) and a nightly reset of
  the demo from its seed.
- An email provider for Matchday on the demo, so a reminder and a full-time
  result reach an opted-in test address.

Closes: MS-13 and MS-19 on a live site, MS-15, MS-16, MS-17, MS-18.

## v1.0: stable (March 2027)

- Sports, Matchday and Roles at 1.0, with an upgrade guide and no breaking
  setting changes after it.
- Releases built by GitHub Actions with provenance, so anyone can trace a
  plugin back to this repository. Hand publishing stops.
- Every spec criterion passes. A review against the standing web criteria:
  360px first, LCP under 2 seconds, semantic HTML with meta, Open Graph and
  JSON-LD, keyboard navigation and no secrets.

Closes: MS-21 and anything left open.

## Later: ideas, not commitments

Each needs its own spec before work starts.

- **Live in-match scoring**, with one Durable Object per match, reusing the
  match-event format (SPEC M4).
- **More sport packs** where each side has one score built from events:
  rugby league, hockey and netball. Community packs through "Writing a sport
  pack".
- **Season tools:** importing fixtures from a spreadsheet, and moving to the
  next season.
- **A product page** at `matchsheet.fikanova.com`, with setup, hosting and support
  offered by Fikanova.

## Not planned

These stay out unless the spec changes:

- Innings-based sports (cricket, baseball) and timed or ranked sports.
- Tickets, memberships and shops. Commerce stays in each club's own site.
- A hosted multi-club service with billing or sign-up.
- Hiding content in the admin or limiting deletes per person: EmDash 1.7 has
  no hook for either.
- Real club or player data anywhere in this repository, the docs or the demo.

## How to suggest something

Open an issue on GitHub. Say what your club needs and why; we will add it
under "Later" or explain why it does not fit.
