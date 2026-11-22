---
title: Live scores (planned)
description: The design for live in-match scoring in MatchSheet. Not built yet.
status: planned
---

Live in-match scoring is **not part of MatchSheet 1.0**. This page explains the design so clubs and developers can plan for it.

## The idea

A scorer at the ground records events as they happen (a try in the 23rd minute, a conversion straight after). Fans following the match see the score change within seconds, without reloading the page.

## How it will work

- **One Durable Object per match** holds the live event list and pushes updates to connected fans.
- **The same event format** as results: `{ type, team, playerRef?, playerName?, minute?, period? }`. Nothing about the format changes when live scoring arrives.
- **The same sport packs** work the score out, so live scores follow the same rules as the final table.
- At full time, the event list is written to the fixture, the status becomes `ft`, and Sports and Matchday carry on exactly as they do today.

## What you can do now

- Record results as **events** rather than only a final score when you can. Events give you scorer lists now and will move straight into live scoring later.
- Keep using the `ft` status and the standard fixture fields described in [MatchSheet Sports](/plugins/sports/#fields-the-plugin-reads).

## Not decided yet

- Whether live scoring is a fourth plugin or a separate service, and which capabilities it needs. Any new capability is consented to separately.
- How scorers sign in at the ground on a phone with a weak signal.
