# Changelog

All notable changes to MatchSheet Matchday (`@matchsheet/matchday`, registry slug `matchday`) are documented here.

## 0.3.1 (unreleased)

### Fixed

- One address is emailed at most three unsubscribe codes an hour. Before, anyone who knew a subscriber's address could have the site email it without limit. The code in every reminder and news email still unsubscribes at once.

## 0.3.0 (24 December 2026)

### Added

- **Sign-up pages.** The `signupPages` setting ("Open email sign-up", off by default) and a public `signup` route, for the club template's `/reminders` pages. When it is on, emails link to those pages without any link settings.
- **Failed emails are tried again**, up to five times over about 41 hours, while the message is still useful. News emails that could not all go out at publish are finished by the sweep.

### Changed

- Once a team entry is marked `is_home_club`, only that club's matches are emailed. Before, subscribers got every match in the fixtures collection. Sites with no marked club see no change.
- `subscribe` answers `{ "sent": false }` when the email provider refused the confirmation email. It used to say `true`.
- One address is emailed at most three confirmation codes and three preference links an hour.
- Emails name updates in plain words ("match reminders and results") instead of topic ids.

### Fixed

- **Long lists on Cloudflare.** EmDash stops a sandboxed plugin after 30 operations per run, so a sweep or news story with more than a few subscribers failed, and so could a sign-up for several topics. Matchday now works in batches, saves where it got to, and carries on every minute.
- Reminders due before an email provider was connected were marked as sent and never went out.
- Email addresses that a provider repeats in an error no longer reach the log.

## 0.2.2 (22 December 2026)

### Changed

- Registry listing only: removed the email screenshots and the link settings, which showed links with codes. The registry's image check had held 0.2.1 for review. No change to code, permissions or settings.

## 0.2.1 (21 December 2026)

### Changed

- Released through EmDash automated releases from GitHub Actions, with build provenance. No change to code, permissions or settings.

## 0.2.0 (14 December 2026)

Moved into the MatchSheet suite (SPEC M1, M3, M6).

### Fixed

- **Unconfirmed addresses no longer receive reminders or news.** 0.1.0 mailed every subscriber of a topic whether or not they had completed double opt-in. Only fans with a confirmed address are mailed now (SPEC MS-15).
- **Double opt-in can no longer be bypassed.** 0.1.0's public `subscribe` route returned the confirmation code, so anyone could confirm someone else's address. The code now only travels in the email, and subscriptions are only added when it is used on `verify`.
- `subscribe` gives the same answer for every address, so it no longer reveals whether an address is known or confirmed. A confirmed fan adding topics now confirms them from the email.
- `unsubscribe` with only an email address no longer acts directly, so nobody can unsubscribe someone else. It mails that address a one-click code instead.
- Full-time results are only sent for matches that kicked off within `resultWindowHours` (default 48). 0.1.0 would have sent every finished match in the collection to each new subscriber.
- The sweep never ran on its own: 0.1.0 had a `cron` hook but never scheduled a task. The plugin now schedules `reminder-sweep` every 15 minutes when activated.
- Republishing a news entry no longer emails fans a second time.
- Draft fixtures and events no longer trigger emails (`publishedOnly`, on by default).
- Large collections and subscriber lists are read page by page instead of stopping at the first page.
- Team ids and slugs in fixtures are shown as team names, looked up in the teams collection.
- Emails name the competition, looked up in the competitions collection (`competitionsCollection`), instead of its slug, and give kick-off and event times as a readable local date and time ("Tuesday 15 December 2026 at 14:00") in the `timeZone` setting (default UTC), instead of the stored ISO timestamp. The full-time result reads as a sentence with the venue and competition.

### Changed

- Registry slug is now `matchday`, display name "MatchSheet Matchday", package `@matchsheet/matchday`.
- Collection names come from settings: `fixturesCollection`, `eventsCollection`, `newsCollection` and `teamsCollection`. The news collection default is `news` (0.1.0 read `posts`; set `newsCollection` to `posts` to keep that).
- Topics come from the `topics` setting instead of a fixed list, and `fixtureTopic`, `eventTopic` and `newsTopic` choose which topic each kind of email goes to. The defaults keep 0.1.0's six topics.
- Reminder windows come from settings: `preMatchHours` (default 24) and `resultWindowHours` (default 48).
- The cron secret is a `secret` setting (`cronSecret`), stored encrypted. A secret saved by 0.1.0 in KV is still accepted. `admin/settings` accepts `cronSecret` (and the old `matchdayCronSecret` field name) and saves it to the setting.
- Route input is validated by the plugin itself; the `astro/zod` import is gone, which also removes an undeclared dependency.
- Fixture fields follow MatchSheet Sports, using the `@matchsheet/core` match types: `kickoff` and `status` are accepted alongside `date` and `match_status`, and `postponed` and `abandoned` count as cancelled.
- Email copy is plainer and names the site. Addresses and codes are left out of log messages.
- An empty `eventsCollection` or `teamsCollection` setting switches that collection off, so a site without events no longer logs a read error every sweep.
- Capabilities unchanged: `content:read` and `email:send`, no allowed hosts.

### Added

- Every reminder, result and news email ends with a signed one-click unsubscribe code for that fan and topic, used through the `unsubscribe` route.
- `confirmUrl`, `unsubscribeUrl` and `preferencesUrl` settings: link templates with `{token}`, so emails carry links to the site's own pages instead of bare codes.

- Vitest unit tests (Node) and plugin tests through `@emdash-cms/plugin-test` (workerd, production sandbox runner), including the MS-10 collection-name check on the built bundle.
- `AGENTS.md` and the plugin CLI's agent skill.

## 0.1.0 - 2026-07-20

- Initial release as `emdash-matchday`: fan identity, preference centre, double opt-in, reminders, news fan-out.
