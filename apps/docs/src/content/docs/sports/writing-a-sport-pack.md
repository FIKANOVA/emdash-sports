---
title: Writing a sport pack
description: Add a new sport to MatchSheet as a pack in packages/core, with tests, and contribute it.
---

A sport pack is a TypeScript object that satisfies the `SportPack` type in `packages/core/src/pack.ts`. It has no EmDash, Astro or Cloudflare imports, so you can write and test it with nothing but Node.js.

Sport packs are contributed to the MatchSheet repository and ship inside the Sports plugin. A site cannot load its own pack at run time in version 1: a sandboxed plugin bundles its code at build time.

## Does your sport fit?

A pack fits when **each side has one score built from events**: football, rugby league, hockey, netball, basketball, handball and similar. It does not fit innings-based sports (cricket, baseball) or timed and ranked sports (athletics, swimming, golf).

## The parts of a pack

| Field | What it is |
|---|---|
| `id` | Stable id, lower-case letters, digits, `-` or `_`, e.g. `netball` |
| `label` | Human name, e.g. "Netball" |
| `eventTypes` | `{ id, label, points }` for each event, including non-scoring ones such as cards (points 0) |
| `periods` | `{ count, minutes, label }`, e.g. 4 quarters of 15 minutes |
| `pointsSchemes` | One or more `{ id, label, win, draw, loss, bonusRules }` |
| `defaultSchemeId` | The scheme used when a competition does not pick one |
| `tieBreakers` | Ordered list; see below |
| `columns` | Table columns in display order |

### Tie-breakers

Each is one of: `points`, `difference`, `scored`, `wins`, `eventCount` (with an `eventType`), `headToHead`, or `name`. Rows equal on every earlier tie-breaker are compared with the next one. End with `name` so the order is always the same.

### Bonus rules

A bonus rule is a pure function that gives one side of one completed match extra table points. Two helpers cover the common cases:

- `eventCountBonus({ id, label, eventType, threshold, points })`: for example, 4 or more tries earns 1.
- `losingMarginBonus({ id, label, margin, points })`: for example, losing by 7 or fewer earns 1.

A rule that reads event counts sets `needsEvents: true`. When a match was entered as a score with no events, such rules award 0, so a score-only result and the same result entered as events land in the same table position.

## Example: a fictional netball pack

```ts
// packages/core/src/packs/netball.ts
import type { PointsScheme, SportPack } from "../pack";

export const NETBALL_LEAGUE: PointsScheme = {
	id: "netball-league",
	label: "League (3/1/0)",
	win: 3,
	draw: 1,
	loss: 0,
	bonusRules: [],
};

export const netball: SportPack = {
	id: "netball",
	label: "Netball",
	eventTypes: [{ id: "goal", label: "Goal", points: 1 }],
	periods: { count: 4, minutes: 15, label: "Quarter" },
	pointsSchemes: [NETBALL_LEAGUE],
	defaultSchemeId: NETBALL_LEAGUE.id,
	tieBreakers: [{ kind: "points" }, { kind: "difference" }, { kind: "scored" }, { kind: "name" }],
	columns: [
		{ field: "played", abbr: "P", label: "Played" },
		{ field: "won", abbr: "W", label: "Won" },
		{ field: "drawn", abbr: "D", label: "Drawn" },
		{ field: "lost", abbr: "L", label: "Lost" },
		{ field: "pointsFor", abbr: "GF", label: "Goals for" },
		{ field: "pointsAgainst", abbr: "GA", label: "Goals against" },
		{ field: "pointsDiff", abbr: "GD", label: "Goal difference" },
		{ field: "points", abbr: "Pts", label: "Points" },
	],
};
```

Then register it in `packages/core/src/packs/index.ts` (export it and add it to `BUILT_IN_PACKS`), and add it to the `defaultPack` options in `packages/sports/emdash-plugin.jsonc`.

## Test it

Every built-in pack needs unit tests that cover:

- score derivation from events;
- every points scheme;
- every bonus rule;
- every tie-breaker.

Start with `validatePack`, which returns readable problems (duplicate ids, a default scheme that does not exist, a tie-breaker counting an unknown event type):

```ts
import { describe, expect, it } from "vitest";
import { computeTable, deriveScore, validatePack } from "../src/index";
import { netball } from "../src/packs/netball";

describe("netball", () => {
	it("is a valid pack", () => {
		expect(validatePack(netball)).toEqual([]);
	});

	it("scores one per goal", () => {
		const score = deriveScore(netball, [
			{ type: "goal", team: "home" },
			{ type: "goal", team: "home" },
			{ type: "goal", team: "away" },
		]);
		expect(score).toEqual({ home: 2, away: 1 });
	});
});
```

Use fictional teams and players only. Then run the core checks:

```sh
pnpm --filter @matchsheet/core test
pnpm --filter @matchsheet/core typecheck
```

## Contribute it

Open a pull request with the pack, its tests and a line in the Sports changelog. A new pack is a new minor version of the Sports plugin; it does not change the plugin's capabilities. See [Contributing](/project/contributing/).
