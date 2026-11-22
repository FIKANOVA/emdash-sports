---
title: Sport packs
description: What a sport pack is, and the rugby union, rugby sevens and football packs built into MatchSheet.
---

The sports plugin knows nothing about any one sport. A **sport pack** is data plus small pure functions that say:

- which **event types** exist and how many points each adds to the score;
- how the match is divided into **periods**;
- which **points schemes** a table can use (win, draw and loss points, plus bonus rules);
- the **tie-breakers**, in order;
- the **table columns**.

A competition picks a pack in [settings](/sports/settings/). The built-in packs live in `packages/core`, which is bundled into the plugin at build time.

## Rugby union (15s)

Pack id `rugby-union-15s`.

| Event type | id | Points |
|---|---|---|
| Try | `try` | 5 |
| Conversion | `conversion` | 2 |
| Penalty goal | `penalty` | 3 |
| Drop goal | `drop_goal` | 3 |
| Penalty try | `penalty_try` | 7 |
| Yellow card | `yellow_card` | 0 |
| Red card | `red_card` | 0 |

- **Periods:** 2 halves of 40 minutes.
- **Points scheme** `rugby-union-15s-league`: win 4, draw 2, loss 0, with two bonus rules:
  - **Try bonus:** 4 or more tries in a match, +1, win or lose. Needs events or try counts.
  - **Losing bonus:** lose by 7 points or fewer, +1. Needs only the score.
- **Tie-breakers:** table points, points difference, points scored, then team name.
- **Columns:** P, W, D, L, PF, PA, PD, B, Pts.

The tie-breakers match the tables the original plugin produced, so existing tables do not move. A competition that wants tries or head to head as tie-breakers can be given its own list in code (`computeTable` accepts one).

## Rugby sevens

Pack id `rugby-sevens`. Same event types and columns as 15s.

- **Periods:** 2 halves of 7 minutes.
- **Points scheme** `rugby-sevens-tournament`: win 3, draw 2, loss 1, no bonus points.
- **Tie-breakers:** as 15s.

## Football

Pack id `football`. Built to prove the model is not shaped around rugby: no tries, no bonus points.

| Event type | id | Goals |
|---|---|---|
| Goal | `goal` | 1 |
| Penalty goal | `penalty_goal` | 1 |
| Own goal | `own_goal` | 1 (recorded against the side that benefits) |
| Yellow card | `yellow_card` | 0 |
| Red card | `red_card` | 0 |

- **Periods:** 2 halves of 45 minutes.
- **Points scheme** `football-league`: win 3, draw 1, loss 0.
- **Tie-breakers:** points, goal difference, goals scored, then team name.
- **Columns:** P, W, D, L, GF, GA, GD, Pts.

## What packs cannot model

A pack fits any sport where each side has one score built from events. Innings-based sports (cricket, baseball) and timed or ranked sports (athletics, swimming, golf) are out of scope for version 1.

## Adding a sport

See [Writing a sport pack](/sports/writing-a-sport-pack/).
