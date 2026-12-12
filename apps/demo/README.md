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
| Worker | `worker/index.ts`: the template's entry plus the nightly reset |
| Cloudflare config | `wrangler.jsonc`: own Worker name, database, bucket, two crons |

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
5. Logs one line: `[demo-reset] {"removed":{…},"restored":{…},"seed":{…},"sportsCacheCleared":true,"errors":[]}`.

**What it does not reset:** user accounts and sessions, plugin settings, the
roles plugin's groups (wanted: they define the demo login), Matchday
subscribers, and media files visitors uploaded (the files stay in R2 and the
library rows stay). See "Gaps" below.

**Tests:** `tests/reset.test.ts` runs `resetDemo()` against a fake EmDash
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

## Shared demo login (plan)

Goal (SPEC M7, MS-19): visitors can try the editor with one shared account
that can write drafts in a few collections and cannot publish, delete or
edit anything else, and whatever they do is wiped nightly.

**The account.** One EmDash user, `demo@matchsheet.dev`, with the
**Contributor** role (20). Contributors create entries and edit their own
drafts but cannot publish, and cannot delete other people's entries.

**The scope.** MatchSheet Roles group `demo-visitors`, defined in
`config/roles.json`: may save in `news`, `events` and `fixtures_results`;
may publish in nothing. Every other collection (pages, clubs, teams,
competitions, players) refuses the save with a reason. Admins are not
affected. The roles plugin cannot hide collections or scope deletes (EmDash
1.5 has no hooks for either), which is why the Contributor role matters.

**Signing in.** EmDash has no password login, and a passkey cannot be
shared. Options, in order of preference:

1. **A small demo sign-in provider** (recommended): an EmDash auth provider
   (`AuthProviderDescriptor`, see EmDash's authentication guide) that adds a
   "Try the demo" button to the login page. Its route checks a Cloudflare
   Turnstile token, then starts a session for the one demo user. It would
   live in this app only and be registered only in the demo's
   `astro.config.mjs`. Not built yet.
2. **Cloudflare Access with one-time PIN**, `autoProvision` and
   `defaultRole: 20`: every visitor gets their own Contributor account by
   email code. Each new account would need adding to the `demo-visitors`
   group, because the roles plugin denies users in no group, so this needs
   either a "default group" setting in MatchSheet Roles or an admin step per
   visitor. It also puts Access in front of the real admins.
3. **Magic link to a shared inbox**: unsuitable, since visitors cannot read
   the inbox.

**Setting it up** (founder or admin, after the demo is deployed; no accounts
have been created):

1. In the demo admin, Users, invite `demo@matchsheet.dev` as Contributor and
   complete the invite (or let the provider in option 1 create it).
2. Note the user's EmDash id, and create an Admin API token.
3. Preview the requests, then apply them:

   ```sh
   pnpm roles:plan
   MATCHSHEET_DEMO_URL=https://<demo host> EMDASH_TOKEN=<token> DEMO_USER_ID=<id> \
     node scripts/apply-roles.mjs --apply
   ```

   The script saves the group, assigns the demo user, and runs the plugin's
   `check` route three times: `pages` save must be denied, `news` save
   allowed, `news` publish denied. The requests come from
   `scripts/roles-plan.mjs`.
4. Test MS-19 by hand as the demo user: save a draft news story (allowed),
   try to publish it (cancelled with a MatchSheet Roles reason), try to save
   a page (refused), try to delete a seed entry (not offered to a
   Contributor).

**Tested before deployment.** `tests/roles.test.ts` replays the same
requests from `scripts/roles-plan.mjs` against the built MatchSheet Roles
plugin (`@matchsheet/roles/sandbox`, the code EmDash loads), with in-memory
plugin storage. The group goes through the plugin's own validation, and the
plugin's hooks then refuse a Contributor's save in pages, clubs, teams,
competitions and players, allow saves in news, events and match reports,
cancel publishing everywhere, log both kinds of refusal, and leave admins
alone. The `check` route gives the three answers `apply-roles.mjs` expects.
What still needs a deployed demo: EmDash's own Contributor limits (no
publishing, no deleting other people's entries) and the sign-in itself.

**Decision on signing in:** option 1, the demo sign-in provider. It is the
only option that gives every visitor the one pre-scoped account with no
admin step and without putting Access in front of real admins. Until it is
built, the demo shows the site and the "About this demo" page, and MS-19 is
checked by an admin signing in as the demo account after inviting it.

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
CLOUDFLARE_ACCOUNT_ID=<Fikanova account> pnpm build && pnpm wrangler deploy
```

A new deployment starts empty until someone finishes the setup wizard at
`/_emdash/admin/setup`, which also applies the demo seed. Until then the
first visitor to that page can claim the admin account, so finish it straight
after deploying. Production deploys go through CI, not a laptop. Add
`matchsheet.templates.fikanova.com` as a Workers custom domain (a DNS record on the
fikanova.com zone, so the founder approves it first).

## Gaps

- The shared demo sign-in (option 1 above, the chosen path) is not built,
  so no visitor can sign in yet. It needs a Turnstile site key and secret,
  and a security review before it is deployed, because it hands a session
  to anyone who passes the challenge.
- Media uploaded by visitors is not removed by the reset.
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
