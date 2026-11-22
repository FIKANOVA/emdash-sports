---
title: MatchSheet Sports
description: Fixtures, results, league tables and calendar feeds for any club and any supported sport, with one permission.
---

MatchSheet Sports turns the fixtures in your site into league tables and calendar feeds. It knows nothing about any one sport: the rules come from a [sport pack](/sports/sport-packs/) chosen per competition.

- **Sport packs:** rugby union (15s), rugby sevens and football built in.
- **Tables** computed from your fixtures, with bonus points and tie-breakers from the sport pack, plus manual override rows for results you cannot enter.
- **Calendar feeds** fans can subscribe to, and a single-fixture "Add to calendar" download.
- **One permission:** `content:read`. No network requests, no allowed hosts.

## How a result becomes a table

1. An editor enters a fixture in the fixtures collection with a competition, teams and a date.
2. After the match the status is set to `ft` (full time) and either the final score or the match events are entered.
3. The plugin reads every completed fixture in the competition, works out each score with the sport pack, awards table points and bonuses, and ranks the teams with the pack's tie-breakers.
4. The table is cached until a fixture, team or competition changes, or the settings change.

Only matches with a full-time status count: `ft`, `completed`, `full-time` or `result`. `live`, `cancelled`, `postponed`, `abandoned` and anything else do not.

## Scores and events

A match is a list of events, `{ type, team, playerRef?, playerName?, minute?, period? }`, where `team` is `home` or `away` and `type` is one of the sport pack's event types. This one format is used for results, tables, calendars and, later, live scores.

- When both `home_score` and `away_score` are set, they are used as entered.
- When there is no score, it is worked out from the events with the pack's points.
- A score entered with no events gives the same table position as the equivalent events. Bonuses that need events (such as the rugby try bonus) count as zero, unless you record try counts in `home_tries` and `away_tries`.

## Fields the plugin reads

| Field | Notes |
|---|---|
| `competition` | Text, or a reference to a competitions entry. Required; entries without it are ignored. |
| `season`, `group` (or `pool`) | Text. Used to slice tables and feeds. |
| `match_status` (or `status`) | See above. |
| `home_team`, `away_team` | A reference to a teams entry, its slug or name, or plain text. |
| `home_score`, `away_score` | The final score. |
| `events` | Optional list of match events, as an array or JSON text. |
| `home_tries`, `away_tries` | Optional try counts for rugby bonus points when no events are recorded. |
| `date` (or `kickoff`) | ISO 8601 start time, for calendars. |
| `venue` | Text, for calendars. |
| `points_scheme` | Legacy (0.1.x). Used only when the competition has no line in `competitionPacks`. |

## Next

- [Settings](/sports/settings/): collection names and the sport for each competition.
- [Routes](/sports/routes/): the standings, calendar and override endpoints.
- [Sport packs](/sports/sport-packs/): what each built-in pack does.

## Limits

- The plugin follows content pages up to 5,000 fixtures per table and sets `truncated: true` beyond that.
- Calendar feeds give each match a two-hour slot.
- Cricket and other innings-based sports are not supported.
