---
title: Getting started
description: Put a club site online with the Deploy to Cloudflare button, claim the admin and add your first fixtures.
---

The quickest way to a club site is the **[club template](https://templates.fikanova.com/matchsheet-club)**. It is an EmDash 1.7 site with the collections a club needs, a fictional sample club and the three MatchSheet plugins already set up. A new site needs no plugin settings.

To look around first, open the [live demo](https://matchsheet.templates.fikanova.com).

## What you need

- A Cloudflare account on the **Workers Paid** plan, from US$5 a month. The plugins run in EmDash's sandbox, which the free plan does not include, so a deploy on the free plan fails.
- A GitHub account. The button copies the template's code there, and it is yours to change.

## 1. Deploy the site

1. Open **[Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/FIKANOVA/matchsheet-club-template)** and sign in to Cloudflare and GitHub when asked.
2. Choose the account on Workers Paid and name the site after your club.
3. Start the deploy and wait for it to finish. Cloudflare creates the site, its database, file storage and session store.

## 2. Claim the admin straight away

Open `/_emdash/admin` on your new address as soon as the deploy finishes. The first person to complete this setup becomes the admin.

1. Enter your club's name. Keep **Sample content** to start with the fictional club, or choose **Empty site**.
2. Select **Continue** and leave the page open. The very first visit can take a minute while the site builds its database. Loading the sample club can take about three minutes, depending on how far you are from the database.
3. Create your account with a passkey.

If the page shows "Setting up" for more than five minutes, reload it and select **Continue** again. Content that has already loaded is kept.

## 3. What the template contains

| Collection | Holds |
|---|---|
| `clubs` | Clubs in your competitions, including your own |
| `teams` | Your own club's teams (senior, women's, academy) |
| `competitions` | Leagues and cups |
| `fixtures_results` | Fixtures and, after the match, results |
| `players` | Squad members |
| `news` | Club news |
| `events` | Dinners, open days and other club events |
| `pages` | About, contact and other fixed pages |

The names match the plugins' default settings, so Sports and Matchday find your data straight away. An existing site with other names can map its own in each plugin's settings; see [Sports settings](/sports/settings/).

To swap the sample club for your own (name, colours, kit and crest), see [Make it your club's](/guides/make-it-your-clubs/).

## 4. Pick your sport

The template uses rugby union (15s). To switch, open **Plugins → MatchSheet Sports → Settings** and change **Default sport**, or set a sport per competition. See [Sports settings](/sports/settings/).

## 5. Add a fixture and a result

1. In the admin, open **Fixtures & results** and create an entry with the competition, season, home and away teams, date and venue. Set the status to `upcoming`.
2. After the match, set the status to `ft` and enter the final score, or add match events (tries, goals) and let the sport pack work the score out.
3. Open your table page, or call the `standings` route, and the table is up to date.

## 6. Give staff and volunteers access

Without MatchSheet Roles, what a staff member or volunteer can change depends only on their EmDash role. To let a fixtures secretary edit fixtures and nothing else, follow [Giving staff and volunteers access](/guides/roles/). Read [what roles cannot do](/plugins/roles/#what-roles-cannot-do) first.

## 7. Run it on your computer (optional)

You need Node.js 22 or later and pnpm. You do not need this to run the site, only to change its code. Use your own copy's address if you deployed with the button:

```sh
git clone https://github.com/FIKANOVA/matchsheet-club-template.git my-club-site
cd my-club-site
pnpm install
pnpm dev
```

Open `http://localhost:4321`. The sample club loads by itself the first time, which can take half a minute. To sign in to the local admin, open:

```text
http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin
```

That link works only on your computer. The server keeps running in the background; `pnpm astro dev stop` stops it. Local sites have their own database and do not need Workers Paid.

To deploy from the command line instead of the button, follow [Deploy to Cloudflare](https://github.com/FIKANOVA/matchsheet-club-template#deploy-to-cloudflare) in the template's README. Keep secrets in `wrangler secret`, never in the configuration file.

## Next

- [Make it your club's](/guides/make-it-your-clubs/): name, colours, kit and crest.
- [Connect email](/guides/email/): use your own Resend or Cloudflare account.
- [Matchday](/guides/matchday/): email reminders and results, once email is connected.
