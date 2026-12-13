# MatchSheet

Open-source sports plugins and a club starter site for [EmDash CMS](https://emdashcms.com).
Fixtures, results, league tables, calendar feeds, match reminders and access
roles for any club, in rugby union, rugby sevens or football.

MIT licensed. Fictional data only: no real clubs, players or people anywhere in
this repository.

## What is here

| Folder | What it is |
|---|---|
| `packages/core` | Shared types and pure logic: match events, sport packs, scores, tables, seeding |
| `packages/sports` | MatchSheet Sports plugin: fixtures, results, tables, calendar feeds (`content:read`) |
| `packages/matchday` | MatchSheet Matchday plugin: reminders and fan emails (`content:read`, `email:send`) |
| `packages/roles` | MatchSheet Roles plugin: which collections each group of staff or volunteers may save and publish |
| `templates/club` | The club starter site |
| `apps/docs` | Documentation (Starlight) |
| `apps/demo` | The demo club, also the integration-test site |

## Getting started

```sh
pnpm install
pnpm build      # plugins first, then the sites that use them
pnpm test
```

The documentation in `apps/docs` covers installing the plugins, sport packs,
writing your own pack, roles and their limits, and upgrading.

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md): how to work on MatchSheet.
- [SECURITY.md](SECURITY.md): how to report a vulnerability.
- [RELEASING.md](RELEASING.md): how the plugins, packages and template are published.
- [ROADMAP.md](ROADMAP.md): what comes next. MatchSheet Lite is free and open source; a paid Pro comes later.
- [LAUNCH.md](LAUNCH.md): the checklist for the Lite v0.1 launch.

Maintained by [Fikanova Limited](https://fikanova.com).
