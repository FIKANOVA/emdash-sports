---
title: Running matchday
description: Set up match reminders and full-time result emails, and what happens on a match day.
---

This guide walks a club through a match day with [MatchSheet Matchday](/plugins/matchday/) and [Sports](/plugins/sports/).

## Before the season

1. **[Connect email](/guides/email/).** Matchday sends through the site's email provider. Without one, nothing goes out.
2. **Add a Cron Trigger.** The reminder sweep is a plugin cron task. It looks for new messages about every 15 minutes, and sends a batch of up to about 20 emails every minute until everyone has theirs. On Cloudflare Workers, EmDash runs plugin cron tasks from the Worker's `scheduled()` handler. Add a Cron Trigger to the site's Wrangler configuration, and in `src/worker.ts` export `EmDashWorker` from `@emdash-cms/cloudflare/worker` as the default (EmDash 1.7), which also purges cached pages when scheduled entries go live:

   ```jsonc
   // wrangler.jsonc
   "triggers": { "crons": ["* * * * *"] }
   ```

   If your host cannot run cron, call the `cron-trigger` route on a schedule instead, with the secret saved in `cronSecret`.
3. **[Open sign-up](/guides/email/#open-sign-up-for-supporters).** The club template has the pages; turn on **Open email sign-up** in Matchday's settings. On any other site, add a form that posts to the `subscribe` route, and a confirmation page that posts the code to `verify`.
4. **Check the topics.** By default match emails go to subscribers of `competitions`. Change `fixtureTopic` if you use a different topic.
5. **Set the time zone.** Emails give kick-off times such as "Tuesday 15 December 2026 at 14:00" in the `timeZone` setting, which is UTC until you change it. Set it to your club's IANA time zone, for example `Africa/Nairobi` or `Europe/London`.

## The week of the match

- Enter the fixture with its date, teams, competition and venue, status `upcoming`, and publish it. Drafts never trigger an email while `publishedOnly` is on.
- Once kick-off is `preMatchHours` away (24 by default), the next sweep emails every **confirmed** subscriber of the fixture topic. A fan who has not confirmed their address gets nothing.
- Only your own club's matches are emailed, once a club entry is marked "This is our club". If none is marked, every match in the collection is.

## At full time

1. Set the fixture's status to `ft`.
2. Enter the final score, or the match events.
3. Publish.

The next sweep, within 15 minutes, emails the result to confirmed subscribers, as long as kick-off was within `resultWindowHours` (48 by default). The table updates at the same moment, because Sports reads the same fixture.

## No double sends, and retries

Each email is recorded in `reminder_sends` with a unique key per fan, fixture and kind of message. Running the sweep more often, or editing the fixture after the result went out, never sends the same message twice. News works the same way: republishing a news entry after an edit does not mail fans again.

An email is only repeated when the email service refused it. Matchday tries up to five times, after about 1, 4, 12 and 24 hours, and stops once the message is out of date: at kick-off for a reminder, after `resultWindowHours` for a result, and after 48 hours for news. If the service refuses five in a row, the sweep stops and carries on 15 minutes later.

## Long lists

On Cloudflare, EmDash limits how much a plugin may do in one run, so a long list goes out in batches: roughly 1,000 emails an hour. With 2,000 subscribers, set **Pre-match reminder** to several hours at least, so the last ones arrive in time. News starts going out as you publish, and continues the same way.

## When a match is called off

Set the status to `cancelled`, `postponed` or `abandoned`. No reminder or result is sent for it, and it does not count in the table.

## Checking it worked

- The plugin logs a warning when no email provider is configured.
- Calling `cron-trigger` with the saved secret runs one sweep straight away. Keep the secret out of client-side code.
