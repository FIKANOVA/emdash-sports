# MatchSheet: a sports club website for EmDash

Fixtures, results, league tables, a match centre, calendar feeds and news for
a rugby or football club, edited in EmDash CMS. By **Gridnara**, a brand by
Fikanova Limited. Kestrelmoor RFC, the club in the sample content, is
fictional.

**[Live demo](https://matchsheet.templates.fikanova.com)** · **[Documentation](https://matchsheet.fikanova.com)** · **[Template page](https://templates.fikanova.com/matchsheet-club)** · MIT licence

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/FIKANOVA/matchsheet-club-template)

![MatchSheet home page on a desktop screen and a match page on a phone](docs/screenshot.webp)

> **You need Cloudflare's Workers Paid plan** (US$5 a month per account)
> before you press the button. The three MatchSheet plugins run in EmDash's
> sandbox, which the free plan does not include, so a deploy on the free plan
> fails.

## Quick start

1. Select **Deploy to Cloudflare** above. Cloudflare copies this repository
   to your GitHub account and creates the Worker, D1 database, R2 bucket and
   KV namespace.
2. Straight away, open `https://<your-worker>/_emdash/admin` and finish the
   setup wizard. The first person to finish it becomes the admin. Choose
   whether to load the sample club. The first visit can take a minute, and
   loading the sample club can take about three: leave the page open.
3. Follow [Make it your club's](https://matchsheet.fikanova.com/guides/make-it-your-clubs/)
   to change the name, colours and crest.

This repository is made from `templates/club` in
[FIKANOVA/emdash-sports](https://github.com/FIKANOVA/emdash-sports), where
the plugins are developed. Please report problems there.

