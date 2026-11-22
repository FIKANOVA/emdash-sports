---
title: Sports routes
description: The standings, calendar, override, config and migrate routes of MatchSheet Sports.
---

All routes are under `/_emdash/api/plugins/sports/`. Public routes can be called from your site's pages or from a fan's calendar app.

| Route | Access | Purpose |
|---|---|---|
| `standings?competition=&season=&group=` | Public | The table as JSON |
| `calendar?competition=&season=&group=` | Public | A `text/calendar` feed, for a `webcal://` subscription link |
| `calendar?id=` | Public | One fixture as an `.ics` download ("Add to calendar") |
| `ics?competition=&season=&group=` | Public | The feed as JSON `{ ics, filename }`, for site code that sets its own headers |
| `ics-single?id=` | Public | One fixture as JSON `{ ics, filename }` |
| `overrides` | Editors (`content:edit_any`) | Save or remove a manual table row |
| `overrides-list` | Contributors and above (`content:read_drafts`) | Every stored override |
| `config` | `plugins:read` | Settings as the plugin reads them, with warnings |
| `migrate` | Admins (`plugins:manage`) | One-off upgrade from 0.1.x storage |

## standings

Returns:

```json
{
	"competition": "fictional-league",
	"competitionName": "Fictional League",
	"season": "2026",
	"group": null,
	"pack": "rugby-union-15s",
	"scheme": "rugby-union-15s-league",
	"columns": [{ "field": "played", "abbr": "P", "label": "Played" }],
	"rows": [],
	"computedAt": "2026-11-21T10:00:00.000Z",
	"truncated": false
}
```

`columns` comes from the sport pack, so a page can render any sport's table without knowing the sport. The result is cached until a fixture, team or competition changes, or the settings change.

## calendar

Use the feed URL as a subscription link so fans' calendars stay up to date:

```html
<a href="webcal://club.example/_emdash/api/plugins/sports/calendar?competition=fictional-league">
	Subscribe to fixtures
</a>
```

Each match gets a two-hour slot.

## overrides

For a result you cannot enter as a fixture (for example a match awarded by the league), save a row that replaces the computed one:

```http
POST /_emdash/api/plugins/sports/overrides
{ "competition": "fictional-league", "teamId": "riverside-rfc", "season": "2026",
  "row": { "played": 10, "won": 7, "drawn": 0, "lost": 3, "pointsFor": 250, "pointsAgainst": 180, "bonus": 3, "points": 31 } }
```

`row: null` removes the override. `pointsDiff` is worked out when left out, `bonus` is 0 when left out, and `points` includes the bonus. An override without a season applies to every season of its competition.

## config

Shows the settings as the plugin read them, the available packs and schemes, and a warning for each problem in the settings. Check it after changing settings.

## migrate

Moves manual overrides from version 0.1.x. See [Upgrading](/guides/upgrading/).
