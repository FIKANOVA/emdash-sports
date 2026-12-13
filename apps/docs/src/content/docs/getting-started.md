---
title: Getting started
description: Start a club site from the MatchSheet club template, run it locally and add your first fixtures.
status: draft
---

The quickest way to a club site is the **club template** (`templates/club`). It is an EmDash 1.7 site with the collections a club needs, a fictional sample club and the three MatchSheet plugins already set up. A fresh site needs no plugin settings.

## What you need

- Node.js 22 or later and pnpm.
- A Cloudflare account on the Workers Paid plan if you want sandboxed plugins in production. The sandbox runner uses Worker Loader, which needs Workers Paid. Local development works without it.
- Wrangler, signed in to your own Cloudflare account, when you are ready to deploy.

## 1. Create the site

Copy the template out of the MatchSheet repository into a new folder:

```sh
git clone --depth 1 https://github.com/FIKANOVA/emdash-sports.git
cp -r emdash-sports/templates/club my-club-site
cd my-club-site
git init
# edit package.json as described below, then:
pnpm install
```

Inside the repository the template links to the plugins with `workspace:*`. In a copy, change those three entries in `package.json` (`@matchsheet/sports`, `@matchsheet/matchday`, `@matchsheet/roles`) to the released versions before `pnpm install`. This step goes away once the template is published.

You can also start from the template through EmDash's own template flow once the template is listed there.

## 2. Run it locally

```sh
pnpm dev
```

Open the address the command prints, then `/_emdash/admin` to reach the admin. The first visit walks you through creating the admin account. The seed loads on first run, so you will see one fictional club, a six-team league, a season of fixtures and a table.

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

1. In the admin, open **Fixtures** and create an entry with the competition, season, home and away teams, date and venue. Set the status to `upcoming`.
2. After the match, set the status to `ft` and enter the final score, or add match events (tries, goals) and let the sport pack work the score out.
3. Open your table page, or call the `standings` route, and the table is up to date.

## 6. Give staff and volunteers access

Without MatchSheet Roles, what a staff member or volunteer can change depends only on their EmDash role. To let a fixtures secretary edit fixtures and nothing else, follow [Giving staff and volunteers access](/guides/roles/). Read [what roles cannot do](/plugins/roles/#what-roles-cannot-do) first.

## 7. Deploy

Deploy to your own Cloudflare account with the site's own scripts. Create the D1 database and R2 bucket the template's Wrangler configuration names, replace the placeholder ids, and run a preview deploy before production. Keep secrets in `wrangler secret`, never in the configuration file.
