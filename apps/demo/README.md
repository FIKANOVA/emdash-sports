# MatchSheet demo

The public demo club (`matchsheet.templates.fikanova.com` once its custom domain is added): a
fictional rugby union club, Kestrelmoor RFC, with one senior team in the
fictional six-club Westmere Premiership, a season of fixtures and results,
and a table worked out by MatchSheet Sports. It is reset from its seed every
night.

Nothing here is real. Do not add real names, photos or contact details.

## How it is built from the template

The demo copies nothing from `templates/club`:

| Part | Where it comes from |
|---|---|
| Pages, layouts, styles | `templates/club/src`, used directly as Astro's `srcDir` (`astro.config.mjs`) |
| Astro, EmDash and plugin configuration | `clubSiteConfig()` from `templates/club/club-config.mjs`, with a demo banner |
| Collections and the fictional league | `templates/club/scripts/seed-model.mjs` and `template-seed.mjs` |
| Demo-only content | `scripts/demo-seed.mjs` adds demo settings, an "About this demo" page and a menu item |
| Demo-only sign-in | `demo-sign-in/`: the "Try the demo" auth provider, registered only in this app's `astro.config.mjs` |
| Worker | `worker/index.ts`: the template's entry plus the nightly reset |
| Cloudflare config | `wrangler.jsonc`: own Worker name, database, bucket, two crons, sign-in switch and rate limiter |

`seed/seed.json` is generated (`pnpm seed:write`) and committed, because
EmDash reads it at build time. `pnpm test` fails if it is out of date, and
also checks that the demo's collections equal the template's. A change to a
template page therefore shows up in the demo on the next build, and a change
to the template's collections needs `pnpm seed:write` here too.

## Nightly reset

**What runs:** Cloudflare calls the Worker's `scheduled` handler for each
entry in `triggers.crons`. `worker/index.ts` sends `0 3 * * *` (03:00 UTC) to
`resetDemo()` in `worker/reset.ts` and every other trigger (`* * * * *`) to
EmDash's normal maintenance. The two expressions live in `worker/schedule.ts`
and a test keeps them in step with `wrangler.jsonc`.

**What it does,** inside EmDash's runtime through `withEmDashRuntime()`:

1. Reads the seed that was built into the Worker (`loadSeed()`).
2. For every collection in the seed, lists all entries. Entries whose slug is
   not in the seed were made by visitors: each is trashed and then
   permanently deleted through EmDash's own content handlers, so revisions,
   search and media-usage records go with it. Seed entries a visitor trashed
   are restored.
3. Applies the seed with `onConflict: "update"` and sample content on: every
   seed entry gets its seed data back and is published again; site settings
   and the primary menu are reset.
4. Clears MatchSheet Sports' cached tables by calling its `migrate` route with
   no body, since seed writes do not run plugin hooks.
5. Removes the shared demo account (`demo-sign-in/cleanup.ts`): every media
   item it uploaded (R2 file and library row, through EmDash's media
   handler), its MatchSheet Roles assignments, then the user row. Deleting
   the row signs every visitor out, because EmDash treats a session whose
   user no longer exists as signed out, and removes any passkey or token on
   the account (`ON DELETE CASCADE`). An account at that address with a role
   above Contributor is reported and left alone. If an upload cannot be
   removed, the account is kept so the next reset can try again.
6. Logs one line: `[demo-reset] {"removed":{…},"restored":{…},"seed":{…},"sportsCacheCleared":true,"visitors":{"users":1,"media":0,"errors":[]},"errors":[]}`.

**What it does not reset:** other user accounts, plugin settings, the roles
plugin's groups (wanted: they define the demo login), and Matchday
subscribers. See "Gaps" below.

**Tests:** `tests/sign-in.test.ts` covers the account clean-up with fakes.
`tests/reset.test.ts` runs `resetDemo()` against a fake EmDash
runtime and checks exactly which rows are permanently deleted (visitor
slugs, empty and missing slugs), which are restored (trashed seed entries),
which are left alone (live seed entries, even when edited), and that every
failure is collected in `errors` instead of stopping the reset: a failed
restore, trash or permanent delete (EmDash's handlers report these in their
result, not by throwing), an unreadable table, a seed that fails to apply,
and the sports cache route. It also checks the safety nets: a seed
collection whose entries have no slugs deletes nothing, collection names
that are not safe table names are skipped, and every entry in the real demo
seed has a unique slug.

**Try it locally:**

```sh
pnpm dev     # the first start seeds an empty local database by itself
# sign in as the local admin, change or add some content:
open "http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin"
# then fire the reset cron:
curl "http://localhost:4321/cdn-cgi/handler/scheduled?cron=0+3+*+*+*"
pnpm astro dev logs | grep demo-reset
pnpm astro dev stop
```

The dev server log shows the `[demo-reset]` line. This was run by hand on
22 November 2026, before the handler-result checks were added: a visitor
draft was removed, a published story whose title had been changed was
restored, the table was recomputed, and `errors` was empty.

**After deployment (MS-18 evidence):** run `pnpm wrangler tail matchsheet-demo-preview`
across 03:00 UTC, or open Workers Logs for the Worker, and record the
`[demo-reset]` line together with a before/after screenshot of an entry
edited through the demo login. Cloudflare can take up to 15 minutes to start
a new Cron Trigger after a deploy.

## Signing in ("Try the demo")

Goal (SPEC M7, MS-19): visitors can try the editor with one shared account
that can write drafts in a few collections and cannot publish, delete or
edit anything else, and whatever they do is wiped nightly. Founder decision
13 December 2026: visitors sign in at launch (this replaces "view-only at
launch").

**The account.** One EmDash user, `demo@fikanova.com`, with the
**Contributor** role (20). Contributors create entries and edit their own
drafts but cannot publish, and cannot delete other people's entries.

**The scope.** MatchSheet Roles group `demo-visitors`, defined in
`config/roles.json`: may save in `news`, `events` and `fixtures_results`;
may publish in nothing. Every other collection (pages, clubs, teams,
competitions, players) refuses the save with a reason. Admins are not
affected. The roles plugin cannot hide collections or scope deletes (EmDash
1.7 has no hooks for either), which is why the Contributor role matters.

**How it works.** EmDash has no password login and a passkey cannot be
shared, so the demo has its own small auth provider in `demo-sign-in/`:

1. `provider.mjs` returns an EmDash `AuthProviderDescriptor` (the
   `authProviders` option, EmDash 1.7): id `demo`, an `adminEntry` whose
   `LoginButton` adds **Try the demo** to `/_emdash/admin/login`, and two
   injected routes. `astro.config.mjs` passes it to `clubSiteConfig()`
   (whose new `authProviders` option is empty for a club site), together
   with an integration that adds `guard.ts` as Astro middleware.
2. The button links to `/try-the-demo` (`page.astro`): what a visitor can and
   cannot do, the nightly reset, and a Cloudflare Turnstile widget (action
   `demo-sign-in`). It is a public page because the admin's Content Security
   Policy does not allow Turnstile's script.
3. The page POSTs the token as JSON, with EmDash's `X-EmDash-Request: 1`
   header, to `/_emdash/api/auth/demo/sign-in` (`route.ts`, logic in
   `core.ts`), a provider `publicRoute`. In order, it checks: the switch
   (`DEMO_SIGN_IN` must be `on`, otherwise 404); the CSRF header (EmDash's
   middleware has already checked the Origin header); the Turnstile keys are
   set; the per-IP rate limit; then the token with Cloudflare's siteverify,
   server-side (`success`, hostname in `TURNSTILE_HOSTNAMES`, action
   `demo-sign-in`, issued in the last five minutes; tokens are single-use,
   so a replay fails as `timeout-or-duplicate`).
4. It finds the user with `demo@fikanova.com`, creating it as a Contributor
   on first use, and refuses unless that record is exactly an enabled
   Contributor. It only ever looks up that one address.
5. It puts the account in `demo-visitors` through MatchSheet Roles' own
   routes (`runtime.handlePluginApiRoute`), creating the group from
   `config/roles.json` if a fresh deploy lacks it. If that fails, no session.
6. It starts the session the way EmDash's `startUserSession` does
   (`session.regenerate()`, then the `user` session key EmDash reads), with
   a four-hour lifetime on that key, and answers with the fixed path
   `/_emdash/admin`. It accepts no return URL, so there is no open redirect.

While signed in as the demo account, `guard.ts` refuses passkey
registration, API tokens and OAuth or device authorisation, so nobody can
stay signed in past the four hours or the nightly reset.

**Setting it up** (founder; no secrets in the repository):

1. In the FIKANOVA LIMITED Cloudflare account, Turnstile, add a widget
   (Managed mode) with the hostnames
   `matchsheet-demo-preview.nya-onmoseti.workers.dev` and
   `matchsheet.templates.fikanova.com`.
2. From `apps/demo`, run `pnpm wrangler secret put TURNSTILE_SECRET_KEY` and
   paste the widget's secret key.
3. Put the widget's site key (public) in `TURNSTILE_SITE_KEY` in
   `wrangler.jsonc`. The value there now is Cloudflare's always-pass test
   key: with it, a deployed demo refuses every sign-in, because a real
   secret rejects test tokens and the code refuses test secrets on any host
   but localhost.
4. Redeploy. `DEMO_SIGN_IN` is already `on` and the rate limiter
   (`DEMO_SIGN_IN_LIMITER`, 5 a minute per IP) is in `wrangler.jsonc`.
5. Test MS-19 as a visitor: save a draft news story (allowed), publish it
   (refused), save a page (refused by MatchSheet Roles with its reason), try
   to delete a seed entry (not offered to a Contributor).

The account and the group are created by the first sign-in, so the manual
invite and `apply-roles.mjs` are no longer needed. The script still works to
load or check the group by hand: `pnpm roles:plan`, then
`MATCHSHEET_DEMO_URL=… EMDASH_TOKEN=… DEMO_USER_ID=… node scripts/apply-roles.mjs --apply`.

**Try it locally** with Cloudflare's test keys:

```sh
echo 'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA' >> .dev.vars   # git-ignored
pnpm dev            # seeds the local database on first start
open http://localhost:4321/_emdash/admin/login   # Try the demo
```

or against the built Worker: `pnpm build`, then
`pnpm wrangler dev --env-file .dev.vars --persist-to .wrangler/state` (the
same local database `pnpm dev` seeded).

**Tested.** `tests/sign-in.test.ts`: the switch, the CSRF header, the rate
limit (and that it fails closed), Turnstile verification against a mocked
siteverify (missing, oversized, invalid and replayed tokens, wrong
hostname or action, old tokens, siteverify down, test secret refused on a
public host), the account safeguards (created as Contributor, any other
role or a disabled account refused), the Roles group, the session lifetime,
the fixed redirect, the blocked paths, the nightly clean-up, and that the
club starter contains none of it. `tests/roles.test.ts` replays the Roles
requests against the built plugin.

Checked by hand on 13 December 2026 with `wrangler dev` and the test keys:
Try the demo on the login page led to the admin as "Demo visitor"
(Contributor); a news draft saved; publishing it was refused
(`403 Insufficient permissions`, EmDash's Contributor limit, before
MatchSheet Roles is asked); editing a seed page was refused by the same
limit; creating a page was refused by MatchSheet Roles (`SAVE_REJECTED`
with its reason); registering a passkey was refused by the guard. Under `pnpm dev`, the
sixth sign-in in a minute got `429`. Firing the 03:00 cron removed the draft, the
uploaded image and the account, and both open sessions then got `401`.

### Threat model

The route hands a session to anyone who passes the challenge, so the
account is designed to be worth little.

What a visitor **can** do: read everything in the admin (including drafts
and the media library), save drafts in news, events and match reports,
upload media, and see what other visitors made today.

What a visitor **cannot** do: publish, unpublish or schedule (EmDash's
Contributor role, then MatchSheet Roles); edit or delete entries they did
not create; save in pages, clubs, teams, competitions or players
(MatchSheet Roles); change settings, users, plugins or menus; create API
tokens, register passkeys or authorise OAuth clients (the guard); sign in
as anyone but the demo account; or stay signed in past four hours or
03:00 UTC.

Abuse cases and mitigations:

| Abuse | Mitigation |
|---|---|
| Bots signing in | Turnstile verified server-side every time, with hostname, action and age checks; 5 sign-ins a minute per IP |
| Spam or offensive drafts | Drafts are never public (nothing can be published); removed nightly. Other visitors can see them in the admin until then |
| Large or offensive uploads | EmDash's upload size limit; uploads stay in the admin unless published, which the account cannot do; removed nightly with their R2 files |
| Scraping | Nothing private is in the demo (fictional data only); drafts other visitors wrote are visible to the next visitor, which the page says |
| Keeping access | Four-hour session key, account deleted nightly, passkeys, tokens and OAuth blocked |
| Privilege escalation | The route refuses any account at the demo address that is not an enabled Contributor, never changes a role, and looks up no other user |
| Login CSRF, open redirects | `X-EmDash-Request` header plus EmDash's Origin check; fixed redirect, no return URL |
| Copying the code to a club site | Lives only in `apps/demo`, off unless `DEMO_SIGN_IN=on`, and a test checks the starter has none of it |
| Leaked or test keys | Secret only via `wrangler secret`; test secrets refused on any non-local host |

Checked against the OWASP authentication issues that apply: no passwords
or credentials are handled (the challenge is the only factor, by design);
session ids are regenerated at sign-in (no fixation), HttpOnly, SameSite=Lax
and Secure in production (Astro's defaults); failures give one generic
message and are logged server-side without the token or secret; brute force
is limited by Turnstile and the rate limit.

## Deploy (preview)

The preview runs at https://matchsheet-demo-preview.nya-onmoseti.workers.dev
in the Fikanova account (deployed 23 November 2026). Resources: D1
`matchsheet-demo-preview`, R2 `matchsheet-demo-preview-media`, and a session
KV namespace that Wrangler created on the first deploy. Secrets:
`EMDASH_SITE_URL` and `EMDASH_ENCRYPTION_KEY` (made with
`npx emdash secrets generate`, which gives the `emdash_enc_v1_` format EmDash
requires; a plain random string is rejected).

To redeploy the preview:

```sh
pnpm build && pnpm wrangler deploy   # account pinned in wrangler.jsonc
```

A new deployment starts empty until someone finishes the setup wizard at
`/_emdash/admin/setup`, which also applies the demo seed. Until then the
first visitor to that page can claim the admin account, so finish it straight
after deploying. Production deploys go through CI, not a laptop. Add
`matchsheet.templates.fikanova.com` as a Workers custom domain (a DNS record on the
fikanova.com zone, so the founder approves it first).

## Gaps

- "Try the demo" needs the founder's Turnstile widget and secret, and the
  real site key in `wrangler.jsonc`, before it works on the deployed demo.
  Until then every sign-in there is refused. Only the test keys have been
  exercised; the hostname and action checks against a real widget run for
  the first time on the deployed demo.
- The Workers rate limit is counted per Cloudflare location and is
  approximate; Turnstile is the main gate.
- Visitors share one account, so they can see and edit each other's drafts
  until the nightly reset.
- Taxonomy terms or comments a visitor creates, if the Contributor role
  allows them, are not removed by the reset. Not checked.
- Locally, the reset's final cache purge logs `cache.purge is not a
  function` under `wrangler dev` (no edge cache there); the reset itself
  completes first.
- The seed's fixture dates are fixed (season 2026-27, results up to
  14 November 2026). As the season passes, "upcoming" fixtures fall into the
  past. Regenerate the seed with new dates each season, or extend the reset
  to shift dates.
- Matchday subscribers who sign up on the demo are not cleared.

## Checks

```sh
pnpm test        # seed current and valid, crons in step, reset logic (fake runtime),
                 # roles config against the real plugin
pnpm typecheck   # wrangler types, then astro check (includes template pages)
pnpm build
```
