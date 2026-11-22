import { describe, expect, it } from "vitest";
import { overrideApplies, overrideId, parseOverride, parseOverrideKey } from "../../src/overrides";

const row = { played: 6, won: 5, drawn: 1, lost: 0, pointsFor: 140, pointsAgainst: 60, pointsDiff: 80, bonus: 4, points: 26 };
const canon = (v: string) => v.trim().toLowerCase();

describe("parseOverride", () => {
	it("accepts the 0.1.x stored shape unchanged", () => {
		const { override, errors } = parseOverride({ competition: "Fictional League", teamId: "lakeside", season: null, group: null, row });
		expect(errors).toEqual([]);
		expect(override).toEqual({ competition: "Fictional League", teamId: "lakeside", teamName: null, season: null, group: null, row });
	});

	it("derives pointsDiff and defaults bonus to 0", () => {
		const { pointsDiff: _d, bonus: _b, ...partial } = row;
		const { override } = parseOverride({ competition: "C", teamId: "t", row: partial });
		expect(override?.row.pointsDiff).toBe(80);
		expect(override?.row.bonus).toBe(0);
	});

	it("rejects missing keys and non-numeric rows with readable errors", () => {
		expect(parseOverride({ teamId: "t", row }).errors).toContain("competition is required.");
		expect(parseOverride({ competition: "C", teamId: "t", row: { ...row, points: "lots" } }).errors).toContain(
			"row.points must be a whole number.",
		);
		expect(parseOverride({ competition: "C", teamId: "t", row: "x" }).errors).toContain("row must be an object.");
		expect(parseOverride("x").override).toBeNull();
	});

	it("keeps only whole, non-negative event counts", () => {
		const { override } = parseOverride({ competition: "C", teamId: "t", row: { ...row, counts: { try: 12, bad: -1, x: "n" } } });
		expect(override?.row.counts).toEqual({ try: 12 });
	});
});

describe("override ids and scope", () => {
	it("includes season and group in the id", () => {
		expect(overrideId({ competition: "C", teamId: "t", season: "2026", group: null })).toBe("C::2026::*::t");
		expect(parseOverrideKey({ competition: "C", teamId: "t" }).key).toEqual({ competition: "C", teamId: "t", season: null, group: null });
	});

	it("applies unscoped (0.1.x) overrides to every season; scoped ones to their own", () => {
		const legacy = parseOverride({ competition: "C", teamId: "t", row }).override!;
		const scoped = parseOverride({ competition: "C", teamId: "t", season: "2025", row }).override!;
		const s2026 = { competition: "c", season: "2026", group: null };
		expect(overrideApplies(legacy, s2026, canon)).toBe(true);
		expect(overrideApplies(scoped, s2026, canon)).toBe(false);
		expect(overrideApplies(scoped, { ...s2026, season: "2025" }, canon)).toBe(true);
		expect(overrideApplies(scoped, { ...s2026, season: null }, canon)).toBe(false);
		expect(overrideApplies(legacy, { ...s2026, competition: "other" }, canon)).toBe(false);
	});
});
