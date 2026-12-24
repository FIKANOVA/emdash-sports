# MatchSheet Matchday

Fan emails for club sites on [EmDash](https://emdashcms.com): a pre-match
reminder, the full-time result, event reminders and news, sent only to fans
who confirmed their address. Fans manage their own topics through a
preference centre, and every consent change is logged.

Part of [MatchSheet](https://github.com/FIKANOVA/emdash-sports), with
MatchSheet Sports (fixtures, results, tables) and MatchSheet Roles. Matchday
works on its own; it reads the same fixtures collection as Sports, so the
two share data without sharing storage.

- Registry slug: `matchday`. Package: `@matchsheet/matchday`.
- Capabilities: `content:read` and `email:send` only. No network access, no
  allowed hosts.
- Sandboxed plugin, EmDash 1.7 or later.

## Install

From the admin: **Plugins → Registry**, search "MatchSheet", install
**MatchSheet Matchday**. The consent dialog lists two capabilities: read
content and send email.

An email provider must be configured on the site (for example the Cloudflare
email service or another `email:deliver` plugin). Without one, no
confirmation email can go out, so nobody can subscribe, and Matchday logs a
warning instead of sending.

## Settings

All settings are in the plugin's settings form in the admin, and are
writable through the admin settings API, so set-up can be scripted. A site
created from the MatchSheet club template needs no changes.

| Setting | Default | What it does |
|---|---|---|
| `fixturesCollection` | `fixtures_results` | Fixtures and results. Pre-match reminders and full-time results come from here. |
| `eventsCollection` | `events` | Club events. Each gets a reminder before it starts. Save it empty if the site has no events, and the sweep will not read it. |
| `newsCollection` | `news` | Newly published entries are emailed to news subscribers. |
| `teamsCollection` | `clubs` | Turns team ids and slugs into names in emails. Save it empty if the site has none. |
| `competitionsCollection` | `competitions` | Turns competition ids and slugs into names in emails. Save it empty if fixtures name their competition directly. |
| `topics` | `squads, competitions, news, events, store_drops, membership_ticket_reminders` | Topic ids fans may subscribe to. Commas or new lines. |
| `fixtureTopic` | `competitions` | Topic whose subscribers get match reminders and results. |
| `eventTopic` | `events` | Topic whose subscribers get event reminders. |
| `newsTopic` | `news` | Topic whose subscribers get news emails. |
| `preMatchHours` | `24` | A reminder goes out once kick-off is this many hours away or less. |
| `resultWindowHours` | `48` | Results are only sent for matches that kicked off this recently, so a new subscriber is not sent last season. |
| `publishedOnly` | `true` | Drafts never trigger an email. |
| `signupPages` | off | "Open email sign-up". For sites made from the MatchSheet club template: opens the form at `/reminders`, and emails link to the site's own confirm and unsubscribe pages. Turn it on once a test email has arrived. |
| `confirmUrl` | (empty) | Your confirmation page, with `{token}` where the code goes, e.g. `https://club.example.test/confirm?token={token}`. Empty: the email carries the code and the fan enters it on your site. |
| `unsubscribeUrl` | (empty) | Your one-click unsubscribe page, with `{token}`. Every reminder, result and news email links to it. Empty: the email carries the code. |
| `preferencesUrl` | (empty) | Your preference-centre page, with `{token}`. Empty: the email carries the code. |
| `timeZone` | `UTC` | Time zone for kick-off and event times in emails, as an IANA name such as `Africa/Nairobi` or `Europe/London`. EmDash 1.7 does not share the site's own time zone with plugins, so set it here. An unknown name falls back to UTC with a warning. |
| `cronSecret` | (none) | Secret for the `cron-trigger` route. Stored encrypted. Only needed if the site calls that route. |

An existing site maps its own names. For example, a site whose news lives in
`posts` sets `newsCollection` to `posts`. Invalid values fall back to the
default and are logged as warnings. Link templates must be `https://`
(plain `http://` only for `localhost`) and contain `{token}`; anything else
is ignored with a warning and the bare code is sent instead.

Each page in a link template reads `token` from its URL and calls the
matching route below (`verify`, `unsubscribe` or `account`).

## Fields the plugin reads

Fixtures, the same contract as MatchSheet Sports:

- `date` (or `kickoff`): kick-off as an ISO date and time.
- `match_status` (or `status`): `upcoming`, `live`, `ft` (also `completed`,
  `full-time`, `result`), or `cancelled` (also `postponed`, `abandoned`).
- `home_team`, `away_team`: a team entry id or slug, a name, or an object
  with `id`, `slug` or `name`.
- `home_score`, `away_score`: the final score.
- The teams collection's `is_home_club`: optional; marks the site's own club.
- `competition`: optional; a competition entry id or slug (shown by its name
  from `competitionsCollection`), a name, or an object with `id`, `slug` or
  `name`.
- `venue`: optional text for the email.

Competitions: `name` (or `title`).
Events: `title`, `event_date` (or `date`), `venue`.

Kick-off and event times appear in emails as, for example, "on Tuesday 15
December 2026 at 14:00" in the `timeZone` setting. A date with no time
("2026-12-15") is shown as the date alone.
News: `title` and `excerpt`.

## How fans subscribe

All routes are under `/_emdash/api/plugins/matchday/`. The public ones take
JSON and validate every field.

| Route | Input | Notes |
|---|---|---|
| `signup` | none | `{ open, topics: [{ id, label }] }`: whether `signupPages` is on, and the updates Matchday sends. |
| `subscribe` | `email`, `topics[]`, `channels[]` | Channels: `email`, `web_push`. Emails the address a confirmation code (or a `confirmUrl` link) and adds nothing yet. Answers `{ "sent": true }` whether the address is new, pending or already confirmed, and never returns the code. `sent` is `false` only when the email provider refused the message, which does not show whether the address is subscribed. |
| `verify` | `token` | The code from the confirmation email. Confirms the address and adds the topics it was sent for. Single use, 24 hours. A confirmed fan adding topics confirms them the same way. |
| `unsubscribe` | `token`, or `email` with optional `topic` and `channel` | With the `token` from the end of any email: unsubscribes at once from that topic (or from everything, for a code sent without a topic). With an `email`: mails that address a one-click code and changes nothing, answering `{ "sent": true }` whether or not the address is known. |
| `account/request-link` | `email` | Emails a 2-hour preference-centre code to a known address. Same answer either way. |
| `account` | `token` | Current subscriptions and the site's topics. |
| `account/update` | `token`, `topics[]`, `channels[]` | Replaces the fan's subscriptions with this set. |
| `push/subscribe` | `token`, `endpoint`, `p256dh`, `auth` | Stores a browser push subscription (sending is not built yet). |
| `cron-trigger` | `secret` | Runs one reminder sweep. Public but secret-gated. |
| `admin/settings` | `cronSecret` | Admin session required. Saves the cron secret. |

## When emails go out

The reminder sweep runs every minute as a plugin cron task, scheduled
when the plugin is activated. Each run:

1. reads fixtures and events from the collections in settings;
2. finds what is due: matches and events starting within `preMatchHours`,
   and matches marked full time that kicked off within `resultWindowHours`.
   Once a team entry has `is_home_club` set, only that club's matches count;
3. emails each **confirmed** subscriber of the matching topic once per
   message. A `reminder_sends` row with a unique key records each send, so
   running the sweep more often never sends twice;
4. finishes news emails that could not all be sent when the story was
   published, for up to 48 hours.

When the provider refuses an email, it is tried again after about 1, 4, 12
and 24 hours, five times in all, while the message is still due. Five
refusals in a row stop the run until the next sweep. If the Worker stops
halfway through a send, that email is not repeated, because it may have left.

News emails go out when an entry in `newsCollection` is published, once per
fan per entry, so republishing after an edit does not mail fans again.

### Cron on Cloudflare Workers

EmDash runs plugin cron tasks from its Worker `scheduled()` handler. The
site needs a Cron Trigger in its Wrangler configuration and must export
`EmDashWorker` from `@emdash-cms/cloudflare/worker` as its default
(EmDash 1.7).
If a host cannot do that, call `cron-trigger` on a schedule instead, with
the secret saved in `cronSecret`.

## Privacy and consent

- Fans are keyed by email address in the plugin's own storage. A shop or
  membership system joins on the same address; nothing is shared between
  plugins' storage.
- `consent_log` is append-only: subscribe, verify, unsubscribe and global
  unsubscribe, with a timestamp. It is written for data-protection records
  such as those the Kenya Data Protection Act 2019 expects.
- Double opt-in proves control of the address: the code only travels in the
  email, and no public route returns it or says whether an address is known.
- Every reminder, result and news email ends with a signed unsubscribe code
  for that fan and topic. Codes are not stored, never expire and can only
  remove subscriptions. The signing secret is generated on first use and
  kept in the plugin's KV.
- Addresses and codes are kept out of the plugin's logs.

## What this plugin does not do

- No SMS.
- Web push subscriptions are stored but no push is sent. Sending needs VAPID
  signing, payload encryption and the `network:request` capability, which
  would widen access and so needs a new major version.
- No `List-Unsubscribe` header: EmDash 1.7's `ctx.email.send` takes no
  custom headers. The one-click code or link is in the body instead.
- No overall rate limit. One address gets at most three confirmation codes,
  three preference links and three unsubscribe codes an hour, but a site that sees many addresses
  being abused should put the routes, and the `/reminders` page, behind
  Turnstile or a WAF rate rule.
- Shop receipts and tickets are not sent from here.

## Development

```sh
pnpm --filter @matchsheet/matchday typecheck
pnpm --filter @matchsheet/matchday test          # unit tests in Node, plugin tests in workerd
pnpm --filter @matchsheet/matchday validate
pnpm --filter @matchsheet/matchday build
pnpm --filter @matchsheet/matchday bundle:check
```

See `AGENTS.md` before changing the plugin.

## Licence

MIT. See `LICENSE`.
