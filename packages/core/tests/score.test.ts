import { describe, expect, it } from "vitest";
import {
	deriveScore,
	eventPoints,
	football,
	resolveScore,
	rugbySevens,
	rugbyUnion15s,
	summariseMatch,
	tallyEvents,
	unknownEvents,
	type MatchEvent,
} from "../src/index";
import { match, team, times } from "./helpers";

const A = team("riverside", "Riverside");
const B = team("hillcrest", "Hillcrest");

describe("score derivation from events", () => {
	it("rugby union 15s: try 5, conversion 2, penalty 3, drop goal 3, penalty try 7, cards 0", () => {
		const events: MatchEvent[] = [
			...times(3, "try", "home"),
			...times(2, "conversion", "home"),
			{ type: "penalty", team: "home", playerName: "A. Example", minute: 12, period: 1 },
			{ type: "drop_goal", team: "away" },
			{ type: "penalty_try", team: "away" },
			{ type: "yellow_card", team: "away" },
		];
		expect(deriveScore(rugbyUnion15s, events)).toEqual({ home: 15 + 4 + 3, away: 3 + 7 });
	});

	it("rugby sevens uses the same values as 15s", () => {
		for (const t of rugbyUnion15s.eventTypes) expect(eventPoints(rugbySevens, t.id)).toBe(t.points);
		expect(deriveScore(rugbySevens, [...times(2, "try", "home"), ...times(1, "conversion", "home")])).toEqual({ home: 12, away: 0 });
	});

	it("football: goal, penalty goal and own goal each 1, cards 0", () => {
		const events: MatchEvent[] = [
			{ type: "goal", team: "home" },
			{ type: "penalty_goal", team: "home" },
			{ type: "own_goal", team: "away" },
			{ type: "red_card", team: "home" },
		];
		expect(deriveScore(football, events)).toEqual({ home: 2, away: 1 });
	});

	it("unknown event types score 0 and are reported", () => {
		const events: MatchEvent[] = [{ type: "goal", team: "home" }, { type: "try", team: "home" }];
		expect(deriveScore(football, events)).toEqual({ home: 1, away: 0 });
		expect(unknownEvents(football, events)).toEqual([{ type: "try", team: "home" }]);
	});

	it("an empty or missing event list is 0-0", () => {
		expect(deriveScore(football, [])).toEqual({ home: 0, away: 0 });
		expect(deriveScore(football, null)).toEqual({ home: 0, away: 0 });
	});

	it("tallies events by side and type", () => {
		expect(tallyEvents([...times(2, "try", "home"), { type: "try", team: "away" }, { type: "red_card", team: "away" }])).toEqual({
			home: { try: 2 },
			away: { try: 1, red_card: 1 },
		});
	});
});

describe("resolveScore and summariseMatch", () => {
	it("a direct score wins over events; events used when no score", () => {
		const events = times(2, "try", "home");
		expect(resolveScore(rugbyUnion15s, { events, score: { home: 14, away: 3 } })).toEqual({ score: { home: 14, away: 3 }, source: "score" });
		expect(resolveScore(rugbyUnion15s, { events })).toEqual({ score: { home: 10, away: 0 }, source: "events" });
		expect(resolveScore(rugbyUnion15s, { events: [] })).toBeNull();
	});

	it("returns null for matches that are not full time, lack a team, or lack a result", () => {
		expect(summariseMatch(rugbyUnion15s, match(A, B, { status: "upcoming", score: { home: 1, away: 0 } }))).toBeNull();
		expect(summariseMatch(rugbyUnion15s, match(A, B, { status: "live", score: { home: 1, away: 0 } }))).toBeNull();
		expect(summariseMatch(rugbyUnion15s, match(A, null, { score: { home: 1, away: 0 } }))).toBeNull();
		expect(summariseMatch(rugbyUnion15s, match(A, B))).toBeNull();
	});

	it("counts come from events first, then recorded counts, else empty", () => {
		const fromEvents = summariseMatch(
			rugbyUnion15s,
			match(A, B, { events: times(4, "try", "home"), counts: { home: { try: 1 } } }),
		);
		expect(fromEvents?.home.counts).toEqual({ try: 4 });
		expect(fromEvents?.away.hasEventData).toBe(true);

		const fromCounts = summariseMatch(rugbyUnion15s, match(A, B, { score: { home: 20, away: 5 }, counts: { home: { try: 4 } } }));
		expect(fromCounts?.home).toMatchObject({ counts: { try: 4 }, hasEventData: true, outcome: "win" });
		expect(fromCounts?.away).toMatchObject({ counts: {}, hasEventData: false, outcome: "loss" });

		const scoreOnly = summariseMatch(rugbyUnion15s, match(A, B, { score: { home: 10, away: 10 } }));
		expect(scoreOnly?.home).toMatchObject({ counts: {}, hasEventData: false, outcome: "draw" });
		expect(scoreOnly?.scoreSource).toBe("score");
	});
});
