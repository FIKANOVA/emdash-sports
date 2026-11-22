import { describe, expect, it } from "vitest";
import { buildIcsFeed, buildIcsSingleEvent } from "../../src/ics";

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

describe("buildIcsFeed", () => {
	it("produces a VCALENDAR wrapper with one VEVENT per entry", () => {
		const feed = buildIcsFeed(
			[
				{ id: "m1", title: "Riverside RFC v Hillcrest Hawks", start: "2026-08-01T14:00:00Z", location: "Riverside Park" },
				{ id: "m2", title: "Lakeside Lions v Riverside RFC", start: "2026-08-08T14:00:00Z" },
			],
			{ calName: "Fictional League", calDesc: "Fixtures for Fictional League" },
		);
		expect(feed).toMatch(/^BEGIN:VCALENDAR\r\n/);
		expect(feed).toMatch(/END:VCALENDAR\r\n$/);
		expect(count(feed, /BEGIN:VEVENT/g)).toBe(2);
		expect(count(feed, /END:VEVENT/g)).toBe(2);
		expect(feed).toMatch(/X-WR-CALNAME:Fictional League/);
		expect(feed).toMatch(/UID:m1@emdash-sports/);
		expect(feed).toMatch(/LOCATION:Riverside Park/);
	});

	it("escapes commas, semicolons and newlines in text fields", () => {
		const feed = buildIcsFeed(
			[{ id: "m1", title: "Final: A, B; C", start: "2026-08-01T14:00:00Z", description: "Line one\nLine two" }],
			{ calName: "Test" },
		);
		expect(feed).toContain(String.raw`SUMMARY:Final: A\, B\; C`);
		expect(feed).toMatch(/DESCRIPTION:Line one\\nLine two/);
	});

	it("defaults DTEND to two hours after DTSTART", () => {
		const feed = buildIcsFeed([{ id: "m1", title: "Test match", start: "2026-08-01T14:00:00.000Z" }], { calName: "Test" });
		expect(feed).toMatch(/DTSTART:20260801T140000Z/);
		expect(feed).toMatch(/DTEND:20260801T160000Z/);
	});

	it("folds lines longer than 75 characters", () => {
		const feed = buildIcsFeed([{ id: "m1", title: "x".repeat(200), start: "2026-08-01T14:00:00Z" }], { calName: "Test" });
		for (const line of feed.split("\r\n")) expect(line.length).toBeLessThanOrEqual(75);
		expect(feed).toMatch(/\r\n x/);
	});
});

describe("buildIcsSingleEvent", () => {
	it("wraps exactly one event, using its title as the calendar name", () => {
		const feed = buildIcsSingleEvent({ id: "m1", title: "Cup Final", start: "2026-08-01T14:00:00Z" });
		expect(count(feed, /BEGIN:VEVENT/g)).toBe(1);
		expect(feed).toMatch(/X-WR-CALNAME:Cup Final/);
	});
});
