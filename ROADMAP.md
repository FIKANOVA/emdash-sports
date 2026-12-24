# MatchSheet roadmap

What we are building next, in order. Each stage lists what it delivers and the
spec criteria (`SPEC.md`, MS-1 to MS-31) it closes. The order is firm; the
months are targets, not promises.

Last updated: 13 December 2026.

## Lite and Pro

MatchSheet is open core.

- **MatchSheet Lite** is free and open source (MIT), for good. Everything on
  this roadmap up to v1.0 is Lite: the three plugins, the scoring core and
  its sport packs, the club starter and its themes, the docs and the demo.
  Anything that ships in Lite stays in Lite.
- **MatchSheet Pro** is a paid add-on that comes later, for clubs that want
  more. It is built on Lite and needs it. The features below are candidates,
  not commitments; each needs its own spec, and the price, licence and how
  it is delivered are decided before work starts.

## Where we are

- Three sandboxed plugins (Sports, Matchday, Roles) on EmDash 1.7, a shared
  scoring core with rugby union, rugby sevens and football packs, and a club
  starter with three themes, edge caching and dark mode.
- About 600 tests pass. CI checks the build, types, tests, plugin manifests,
  bundle limits, the full history for secrets, and the starter in a browser
  at 360 and 1440px (layout, console errors, accessibility, load time).
- The repository is public. The docs are live at
  [matchsheet.fikanova.com](https://matchsheet.fikanova.com) and the demo is
  running. The plugins are not on the registry yet.
- MatchSheet is independent of any one club.

## v0.1: MatchSheet Lite launch (December 2026)

Get the plugins and the starter into clubs' hands, ready for the launch
posts. The step-by-step checklist is [`LAUNCH.md`](LAUNCH.md).

- The three plugins on the EmDash registry under Gridnara, and
  `@matchsheet/*` on npm, published by hand by the founder.
- The club starter as Gridnara's second template: its own public repository
  with a Deploy to Cloudflare button, a page on templates.fikanova.com and a
  demo at `matchsheet.templates.fikanova.com`. The catalogue entry is live
  at launch, not "Coming soon", so the plugins are published first.
- "Try the demo": visitors sign in to the demo at launch (founder decision
  13 December 2026, brought forward from v0.2). One shared Contributor
  account scoped by MatchSheet Roles, behind a Cloudflare Turnstile
  challenge, with four-hour sessions and a nightly reset that removes the
  account and what it made. Built; needs the founder's Turnstile widget and
  secret before launch.
- Theme presets (`scoreboard`, `light`, `club`) and a "Make it your club's"
  guide. Done.
- A clean starter: a shadcn-style design system in plain CSS, scoped
  component styles, filtered database reads, edge caching and CI checks in a
  browser. Done.
- Email sign-up for supporters: a form, confirm and unsubscribe pages in the
  starter, and automatic retries for failed email.
- Getting started out of draft, tested word for word on a clean machine.
- `main` protected, the security address tested, two-factor sign-in on for
  the GitHub organisation.

Closes: MS-1, MS-2, MS-4, MS-11, MS-12, MS-16, MS-17, MS-18, MS-19, MS-20,
MS-22, MS-24 to MS-31.

## v0.2: more for demo visitors (January 2027)

- An email provider for Matchday on the demo, so a reminder and a full-time
  result reach an opted-in test address.
- The Gridnara plugins page (plugins.fikanova.com). Screenshots on the
  registry listings moved into v0.1 (merged 14 December 2026).
- "Ask the docs" through Cloudflare AI Search.

Closes: MS-13 on a live site, MS-15.

## v1.0: stable Lite (March 2027)

- Sports, Matchday and Roles at 1.0, with an upgrade guide and no breaking
  setting changes after it.
- Releases built by GitHub Actions with provenance, so anyone can trace a
  plugin back to this repository. Hand publishing stops.
- Every spec criterion passes. A review against the standing web criteria:
  360px first, LCP under 2 seconds, semantic HTML with meta, Open Graph and
  JSON-LD, keyboard navigation and no secrets.

Closes: MS-21 and anything left open.

## Lite, after 1.0: ideas, not commitments

Each needs its own spec before work starts.

- **More sport packs** where each side has one score built from events:
  rugby league, hockey and netball. Community packs through "Writing a sport
  pack".
- **Season tools:** importing fixtures from a spreadsheet, and moving to the
  next season.

## MatchSheet Pro (paid, later)

Candidates, in no fixed order. Pro starts after Lite reaches 1.0.

- **Live in-match scoring:** a scorer at the ground records events and fans
  see the score change within seconds (one Durable Object per match, reusing
  the match-event format, SPEC M4).
- **More ways to reach members:** WhatsApp, SMS and push alongside
  Matchday's email reminders.
- **Player and season statistics:** appearances, scorers, cards and
  leaderboards across seasons.
- **Sponsors:** sponsor slots on match pages, tables and emails, managed in
  the admin.
- **Multi-team and league admin:** running several sections or a whole
  league from one site.
- **Set-up help and priority support** from Fikanova.

Open questions for Pro: the licence (a commercial licence for Pro packages,
with Lite staying MIT), how it is sold (Payhip, in line with Fikanova's
other products) and how a site receives Pro plugins.

## Not planned

These stay out unless the spec changes:

- Innings-based sports (cricket, baseball) and timed or ranked sports.
- Tickets, memberships and shops. Commerce stays in each club's own site.
- Taking a feature out of Lite to sell it in Pro.
- Hiding content in the admin or limiting deletes per person: EmDash 1.7 has
  no hook for either.
- Real club or player data anywhere in this repository, the docs or the demo.

## How to suggest something

Open an issue on GitHub. Say what your club needs and why; we will add it to
the roadmap or explain why it does not fit.
