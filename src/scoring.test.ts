// scoring.test.ts — plain node:test, no extra test-runner dependency needed
// for a package this small. Run with: node --experimental-strip-types
// --test src/*.test.ts (or via tsx if type-stripping isn't available).
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBonusPoints, resultPoints, RUGBY_UNION_15S_LEAGUE, RUGBY_SEVENS_TOURNAMENT, sumScoringEvents } from "./scoring";

test("resultPoints: 15s league win/draw/loss", () => {
	assert.equal(resultPoints(RUGBY_UNION_15S_LEAGUE, "win"), 4);
	assert.equal(resultPoints(RUGBY_UNION_15S_LEAGUE, "draw"), 2);
	assert.equal(resultPoints(RUGBY_UNION_15S_LEAGUE, "loss"), 0);
});

test("resultPoints: sevens tournament win/draw/loss", () => {
	assert.equal(resultPoints(RUGBY_SEVENS_TOURNAMENT, "win"), 3);
	assert.equal(resultPoints(RUGBY_SEVENS_TOURNAMENT, "draw"), 2);
	assert.equal(resultPoints(RUGBY_SEVENS_TOURNAMENT, "loss"), 1);
});

test("computeBonusPoints: four-try bonus awarded at threshold", () => {
	const bonus = computeBonusPoints(RUGBY_UNION_15S_LEAGUE, {
		triesScored: 4,
		pointsFor: 28,
		pointsAgainst: 10,
		won: true,
		drawn: false,
	});
	assert.equal(bonus, 1);
});

test("computeBonusPoints: no four-try bonus below threshold", () => {
	const bonus = computeBonusPoints(RUGBY_UNION_15S_LEAGUE, {
		triesScored: 3,
		pointsFor: 21,
		pointsAgainst: 10,
		won: true,
		drawn: false,
	});
	assert.equal(bonus, 0);
});

test("computeBonusPoints: losing bonus within margin", () => {
	const bonus = computeBonusPoints(RUGBY_UNION_15S_LEAGUE, {
		triesScored: 1,
		pointsFor: 14,
		pointsAgainst: 20,
		won: false,
		drawn: false,
	});
	assert.equal(bonus, 1); // lost by 6, within the 7-point margin
});

test("computeBonusPoints: no losing bonus outside margin", () => {
	const bonus = computeBonusPoints(RUGBY_UNION_15S_LEAGUE, {
		triesScored: 1,
		pointsFor: 7,
		pointsAgainst: 21,
		won: false,
		drawn: false,
	});
	assert.equal(bonus, 0); // lost by 14, outside the margin
});

test("computeBonusPoints: both bonuses can stack for a losing side", () => {
	const bonus = computeBonusPoints(RUGBY_UNION_15S_LEAGUE, {
		triesScored: 4,
		pointsFor: 26,
		pointsAgainst: 30,
		won: false,
		drawn: false,
	});
	assert.equal(bonus, 2); // 4+ tries AND lost within 7
});

test("computeBonusPoints: sevens scheme never awards bonus (no rules configured)", () => {
	const bonus = computeBonusPoints(RUGBY_SEVENS_TOURNAMENT, {
		triesScored: 10,
		pointsFor: 50,
		pointsAgainst: 0,
		won: true,
		drawn: false,
	});
	assert.equal(bonus, 0);
});

test("sumScoringEvents: sums mixed event types correctly", () => {
	const total = sumScoringEvents([
		{ type: "try" },
		{ type: "try" },
		{ type: "conversion" },
		{ type: "penalty" },
	]);
	assert.equal(total, 5 + 5 + 2 + 3);
});
