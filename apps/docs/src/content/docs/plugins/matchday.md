---
title: MatchSheet Matchday
description: Pre-match reminders, full-time results, event reminders and news emails, sent only to fans who confirmed their address.
---

MatchSheet Matchday emails fans who asked for it: a reminder before kick-off, the full-time result, event reminders and club news. Fans confirm their address first (double opt-in), choose their own topics in a preference centre, and every consent change is logged.

- Capabilities: `content:read` and `email:send` only. No network access, no allowed hosts.
- Works on its own. It reads the same fixtures collection as [Sports](/plugins/sports/), so the two share data without sharing storage.
- Needs an email provider configured on the site. Without one, nobody can confirm a sign-up, and Matchday logs a warning. See [Connect email](/guides/email/).

Matchday is a separate plugin from Sports on purpose: sending email is a wider permission, and keeping it apart keeps the Sports consent prompt to one line.

## Settings

Every setting is in the plugin's settings form and is writable through the admin settings API. A site created from the club template needs no changes.

| Setting | Default | What it does |
|---|---|---|
| `fixturesCollection` | `fixtures_results` | Fixtures and results. Reminders and results come from here. |
| `eventsCollection` | `events` | Club events. Each gets a reminder before it starts. Optional. |
| `newsCollection` | `news` | Newly published entries are emailed to news subscribers. |
| `teamsCollection` | `clubs` | Turns team ids and slugs into names in emails. Optional. |
| `competitionsCollection` | `competitions` | Turns competition ids and slugs into names in emails. Optional. |
| `topics` | `squads, competitions, news, events, store_drops, membership_ticket_reminders` | Topic ids fans may subscribe to, separated by commas or new lines. |
| `fixtureTopic` | `competitions` | Topic whose subscribers get match reminders and results. |
| `eventTopic` | `events` | Topic whose subscribers get event reminders. |
| `newsTopic` | `news` | Topic whose subscribers get news emails. |
| `preMatchHours` | `24` | A reminder goes out once kick-off is this many hours away or less (1 to 168). |
| `resultWindowHours` | `48` | Results are only sent for matches that kicked off this recently (1 to 336), so new subscribers are not sent old results. |
| `publishedOnly` | on | Drafts never trigger an email. |
| `signupPages` | off | "Open email sign-up". For sites made from the club template: opens the form at `/reminders`, and emails link to the site's own confirm and unsubscribe pages. Turn it on once a test email has arrived. |
| `timeZone` | `UTC` | Time zone for kick-off and event times in emails, as an IANA name such as `Africa/Nairobi` or `Europe/London`. EmDash does not share the site's own time zone with plugins, so set it here. |
| `cronSecret` | none | Secret for the `cron-trigger` route, stored encrypted. Only needed if the site calls that route. At least 16 characters. |

Invalid values fall back to the default and are logged as warnings.

## Fields it reads

- **Fixtures** (same contract as Sports): `date` or `kickoff`, `match_status` or `status`, `home_team`, `away_team`, `home_score`, `away_score`, and optionally `competition` and `venue`.
- **Events:** `title`, `event_date` (or `date`), `venue`.
- **News:** `title` and `excerpt`.

## Routes

All routes are under `/_emdash/api/plugins/matchday/`. The public ones take JSON and validate every field.

| Route | Input | Notes |
|---|---|---|
| `signup` | none | Whether the sign-up pages are open, and the updates Matchday sends, each with a name to show. |
| `subscribe` | `email`, `topics[]`, `channels[]` | Channels: `email`, `web_push`. Answers `{ "sent": true }` for every address, or `false` when the email service refused the message. A new address gets a confirmation code and is **not mailed anything else until it confirms**. |
| `verify` | `token` | Confirms the address. Single use, valid 24 hours. |
| `unsubscribe` | `token`, or `email` with optional `topic` and `channel` | Without a topic, removes every email subscription. Answers the same whether or not the address is known. |
| `account/request-link` | `email` | Emails a preference-centre code valid for 2 hours. Same answer either way. |
| `account` | `token` | Current subscriptions and the site's topics. |
| `account/update` | `token`, `topics[]`, `channels[]` | Replaces the fan's subscriptions with this set. |
| `push/subscribe` | `token`, `endpoint`, `p256dh`, `auth` | Stores a browser push subscription. Sending push is not built yet. |
| `cron-trigger` | `secret` | Runs one reminder sweep. Public but secret-gated. |
| `admin/settings` | `cronSecret` | Admin session required. Saves the cron secret. |

How the sweep runs, and how to set up the Cron Trigger, is in [Running matchday](/guides/matchday/).

## Privacy and consent

- Fans are keyed by email address in the plugin's own storage. Nothing is shared with other plugins' storage.
- `consent_log` is append-only: subscribe, verify, unsubscribe and global unsubscribe, each with a timestamp, for data-protection records such as those the Kenya Data Protection Act 2019 expects.
- Addresses are kept out of the plugin's logs.

## What it does not do

- No SMS.
- Web push subscriptions are stored but no push is sent. Sending needs the `network:request` capability, which widens access and so needs a new major version.
- No newsletters: see [Connect email](/guides/email/#newsletters).
- No shop receipts or tickets.
