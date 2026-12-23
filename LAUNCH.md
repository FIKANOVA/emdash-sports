# Launching MatchSheet Lite v0.1

The goal: a product that is ready when the social posts go out. Every link in
a post must work, every page it lands on must be finished (no "Draft"
banners), and a club must be able to go from the post to a running site
without help.

This is the checklist. Work top to bottom; each step says who does it. The
detail of each publishing step is in [`RELEASING.md`](RELEASING.md).

Last updated: 22 December 2026.

## Who does what

- **Founder:** anything that signs in to an account, spends money, publishes
  under Gridnara or makes something public. Agents never publish (decided
  12 December 2026).
- **Agent:** code, docs, checks and pull requests, and changes on
  Cloudflare or GitHub the founder has approved at the time.

## Done

- [x] Repository public, `main` protected (PRs, three CI checks, no
  force-push). Full-history secret scan clean; no club data, WTL material,
  shop or GM code in the history.
- [x] `demo@fikanova.com` and `security@fikanova.com` forward to the Fikanova
  inbox (Cloudflare Email Routing).
- [x] Docs live at <https://matchsheet.fikanova.com>.
- [x] Demo redeployed from `main` to FIKANOVA LIMITED; pages are cached at
  the edge (checked: `MISS` then `HIT`).
- [x] Club starter: themes, data layer, caching and quality checks merged
  (steps 1 to 6 of the clean-starter plan).
- [x] Read-only release checks pass: manifests valid, bundles 24 to 39 KB,
  `npm pack --dry-run` clean.
- [x] Decisions settled (see "Decisions" below).

## 1. Make the demo launch-ready

- [x] **Founder:** finish the demo's setup wizard (claimed 14 December 2026).
- [x] **Agent:** attach `matchsheet.templates.fikanova.com` to the demo
  Worker (14 December 2026). The workers.dev address is turned off, so the
  demo has one address.
- [ ] **Agent:** check publishing clears cached pages: edit a result in the
  admin, reload the table, see the change straight away (MS-25 on the
  network).
- [ ] **Agent:** check the nightly reset restores the seed after an edit
  made through "Try the demo", removes the demo account and signs the
  visitor out (MS-18).
- [ ] Visitors can sign in at launch (founder decision 13 December 2026,
  replacing "view-only at launch"). "Try the demo" is built
  (`apps/demo/README.md`, "Signing in"); before launch:
  - [x] **Founder:** in the FIKANOVA LIMITED Cloudflare account, create a
    Turnstile widget (Managed mode) for `matchsheet.templates.fikanova.com`.
    It was created with the old workers.dev hostname too: remove that
    hostname from the widget.
  - [x] **Founder:** from `apps/demo`, run
    `pnpm wrangler secret put TURNSTILE_SECRET_KEY` and paste the widget's
    secret key. It never goes in the repository or a chat.
  - [x] **Agent:** put the widget's site key (public) in `TURNSTILE_SITE_KEY`
    in `apps/demo/wrangler.jsonc` (branch `feat/FIK-69-demo-sign-in`).
  - [x] **Founder:** switch sign-in on deliberately (done 14 December 2026,
    founder confirmed sign-in works), only after the secret
    is set: `pnpm build && pnpm wrangler deploy --var DEMO_SIGN_IN:on` from
    `apps/demo`. `wrangler.jsonc` commits it `off`, so any deploy without
    the flag turns sign-in off again.
  - [ ] **Agent:** check MS-19 on the deployed demo as a visitor: save a news
    draft (allowed), publish it (refused), save a page (refused by
    MatchSheet Roles), register a passkey, request a handover link or open
    a comment thread (all refused), upload a PDF (refused).
- [ ] At launch the catalogue entry on templates.fikanova.com is live, not
  "Coming soon", and links to the demo. A live entry points people at the
  plugins, so the plugins must be published and approved first (section 2,
  steps 1 and 2, before step 5).

## 2. Publish to the stores (founder)

In this order: each step depends on the one before.

1. [x] **EmDash plugin registry** (21 December 2026, by the
   `emdash-release.yml` workflow: Sports 0.2.1, Matchday 0.2.1, Roles 0.1.1). `emdash-plugin login gridnara.bsky.social`,
   check `whoami` shows `did:plc:ekkmne66msf7uy7pwxu2i5e3`, then publish
   `sports`, `matchday` and `roles` (RELEASING.md section 1).
2. [x] **Registry approval** (22 December 2026): Sports 0.2.3, Matchday 0.2.2
   and Roles 0.1.1 are listed. **Installing them from the Registry page fails**
   on EmDash 1.7.1 and 1.8.0 (`PROVENANCE_UNVERIFIABLE`): the package profile
   holds `github.com/fikanova/…` and the attestation `github.com/FIKANOVA/…`.
   EmDash merged the fix on 21 December (emdash-cms/emdash#5395); it is in
   the open 1.9.0 release PR (emdash-cms/emdash#5565). No new plugin releases
   are needed: retest on 1.9.0. Founder decision, 24 December: launch the template first, send
   existing sites to npm, and hold posts about the store until it works.
3. [x] **npm** (done 21 December 2026). Create the free `matchsheet` organisation, `npm login`, then
   publish `@matchsheet/core` first and the three plugins after it with
   `pnpm publish` (RELEASING.md section 2).
4. [x] **Template repository** (22 December 2026):
   `FIKANOVA/matchsheet-club-template`, tag `v0.1.0`. The Deploy to Cloudflare
   button was clicked through on Workers Paid and setup finished.
5. [x] **Gridnara templates** (22 December 2026): MatchSheet is live on
   templates.fikanova.com with its deploy button.
6. [ ] **Gridnara plugins page** (`plugins.fikanova.com`): optional for the
   first posts. The registry listings are the install path either way.

## 3. Take Getting started out of Draft (agent, after section 2)

- [x] Rewritten to start from the template: the button, the setup wizard, then
  local development (22 December 2026).
- [x] The template deployed to an empty set of resources on Workers Paid from
  the command line, and its setup finished with the sample club.
- [x] The Deploy to Cloudflare button clicked through: GitHub copy, Cloudflare
  build and setup all worked (MS-16, 22 December 2026).
- [x] Docs and demo redeployed (22 December 2026).

## 4. Check before posting (agent)

- [ ] Registry search for "sports" returns MatchSheet Sports (MS-22).
- [ ] **After EmDash releases the fix, not needed for the template launch:** all
  three plugins install from the Registry page on a clean EmDash 1.7
  site, and the consent dialog lists exactly the MS-12 permissions (MS-20).
- [ ] Every link the posts will use opens a finished page: docs home,
  Getting started, demo, templates.fikanova.com/matchsheet-club, the
  registry listings, the GitHub repository.
- [ ] Docs and demo home: LCP under 2 s on a throttled phone, no console
  errors, no sideways scroll at 360 px.
- [ ] A test email to `security@fikanova.com` arrives (MS-4).
- [ ] Two-factor sign-in is on for the FIKANOVA GitHub organisation
  (founder checks; MS-4).

## 5. Post

- [ ] Social posts link to the docs home or templates.fikanova.com, never to
  a workers.dev address.
- [ ] Say "MatchSheet Lite, free and open source"; mention that Pro (paid)
  is planned, linking the public roadmap. Do not promise Pro dates.

## Decisions (13 December 2026)

- Demo sport: rugby union.
- Code stays under the FIKANOVA GitHub organisation.
- Registry slugs `sports`, `matchday`, `roles` under the Gridnara handle,
  titled MatchSheet Sports, Matchday and Roles.
- MIT for everything open source, contributions under the same licence, no
  CLA.
- One Linear project, MatchSheet, in team FIK.
- Open core: the free, MIT-licensed **Lite** launches now; a paid **Pro**
  with extra features comes later (ROADMAP.md, "Lite and Pro").
- Visitors can sign in to the demo at launch with "Try the demo" (13 December
  2026, replacing "view-only at launch").
