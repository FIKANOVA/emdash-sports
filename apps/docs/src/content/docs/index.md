---
title: MatchSheet
description: Open-source sports plugins for EmDash. Fixtures, results, league tables, calendar feeds, match reminders and access roles for staff and volunteers, for any club.
template: splash
hero:
  title: Run your club's site on EmDash
  tagline: Fixtures, results, league tables, match reminders and access roles for staff and volunteers. Open source, MIT licensed, built for clubs of every size.
  actions:
    - text: Get started
      link: /getting-started/
      icon: right-arrow
    - text: Try the live demo
      link: https://matchsheet.templates.fikanova.com
      icon: external
      variant: secondary
    - text: View on GitHub
      link: https://github.com/FIKANOVA/emdash-sports
      icon: external
      variant: minimal
---

MatchSheet is a set of three sandboxed plugins and a starter site for [EmDash CMS](https://emdashcms.com). A club secretary can start a site, pick a sport, add teams and fixtures, enter results and give staff and volunteers limited access, without writing code.

## What is in the suite

| Part | What it does | Permissions it asks for |
|---|---|---|
| [MatchSheet Sports](/plugins/sports/) | Fixtures, results, league tables and calendar feeds | Read content |
| [MatchSheet Matchday](/plugins/matchday/) | Pre-match reminders, full-time results and news emails to fans who opted in | Read content, send email |
| [MatchSheet Roles](/plugins/roles/) | Which collections each group of staff or volunteers can save and publish in | Read content, read users (see the Roles page) |
| Club starter (`templates/club`) | A ready EmDash site with collections, a fictional seed and the three plugins set up | None of its own |

## Sports

Version 1 ships three **sport packs**: rugby union (15s), rugby sevens and football. A sport pack is data plus small pure functions: how events score, how tables award points, bonus rules and tie-breakers. Each competition on a site can use a different pack. See [Sport packs](/sports/sport-packs/).

Cricket and other innings-based sports are not supported in version 1.

## For developers

- Install one plugin into an existing EmDash site: [Installing from the registry](/plugins/installing/).
- Add a sport: [Writing a sport pack](/sports/writing-a-sport-pack/).
- Use these docs from an AI coding tool: [Docs MCP](/docs-mcp/) and [`/llms.txt`](/llms.txt).

## Status

MatchSheet is before its 1.0 release. Pages marked **Draft** describe behaviour that the spec has settled but whose code is still being finished.
