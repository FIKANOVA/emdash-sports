---
title: Sports settings
description: Map your collection names and choose the sport for each competition in MatchSheet Sports.
---

Open **Plugins → MatchSheet Sports → Settings**, or write the settings through EmDash's plugin settings API so set-up stays scriptable. A site created from the club template needs no changes.

| Setting | Default | Meaning |
|---|---|---|
| `fixturesCollection` | `fixtures_results` | Collection holding fixtures and results. |
| `teamsCollection` | `clubs` | Collection holding clubs or teams, used for names in tables and calendars. Optional. |
| `competitionsCollection` | `competitions` | Collection holding competitions, when fixtures reference one. Optional. |
| `defaultPack` | `rugby-union-15s` | Sport for competitions not listed in `competitionPacks`: `rugby-union-15s`, `rugby-sevens` or `football`. |
| `competitionPacks` | empty | One line per competition; see below. |
| `publishedOnly` | on | Leave draft fixtures out of tables and calendars, and never show the names of draft teams or competitions. Those addresses are public, so turn this off only if anyone may see drafts. |

## Collection names come from settings

The plugin never hard-codes a collection name. If your site already keeps fixtures in a collection called `matches`, set `fixturesCollection` to `matches`. The same goes for teams and competitions.

## A sport per competition

`competitionPacks` takes one competition per line. The left side is the competition's id, slug or name (case does not matter). The right side is a sport-pack id and, optionally after a comma, a points-scheme id:

```
Fictional League = rugby-union-15s
Fictional Sevens = rugby-sevens, rugby-sevens-tournament
Five-a-side Cup = football
```

The plugin picks a competition's sport in this order:

1. its line in `competitionPacks`;
2. the competition entry's own `sport` field, when it holds a sport-pack id (the club starter's Competitions collection has this field, so editors can set it in the admin);
3. a legacy per-fixture `points_scheme` (0.1.x sites);
4. `defaultPack`, with that pack's default points scheme.

One site can mix sports.

## Mistakes in the settings

An unknown pack, an unknown scheme or a misspelt collection does not break the site. The plugin falls back to the defaults and lists each problem as a warning in the [`config` route](/sports/routes/#config), which also lists the available packs and schemes.

## Scripting the settings

Settings are plain values, so you can set them from a script or an AI tool through EmDash's MCP server or the admin settings API instead of clicking through the admin. That keeps a club's set-up repeatable across staging and production.
