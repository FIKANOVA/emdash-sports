// Email dates and times (format.ts), competition names (content.ts) and the
// time zone setting. Clubs and competitions are fictional.
import { describe, expect, it } from "vitest";
import { competitionName, entryNames, toFixtureNotice } from "../../src/content";
import { formatDate, formatTime, formatWhen, isTimeZone } from "../../src/format";
import { dueEventReminders, dueFixtureReminders } from "../../src/reminders";
import { readSettings } from "../../src/settings";
import { row } from "./helpers";

const settingsOf = (values: Record<string, unknown>) => readSettings({ list: async () => Object.entries(values).map(([key, value]) => ({ key, value })) });

describe("formatWhen", () => {
	it("formats a kick-off in UTC", () => {
		const t = Date.parse("2026-12-15T14:00:00Z");
		expect(formatWhen("2026-12-15T14:00:00Z", t, "UTC")).toBe("on Tuesday 15 December 2026 at 14:00");
	});

	it("uses the club's time zone, with no daylight saving (Africa/Nairobi, UTC+3)", () => {
		const t = Date.parse("2026-12-15T11:00:00Z");
		expect(formatWhen("2026-12-15T11:00:00Z", t, "Africa/Nairobi")).toBe("on Tuesday 15 December 2026 at 14:00");
		const june = Date.parse("2026-06-15T11:00:00Z");
		expect(formatTime(june, "Africa/Nairobi")).toBe("14:00");
	});

	it("follows British Summer Time in Europe/London", () => {
		const summer = Date.parse("2026-07-04T13:00:00Z");
		expect(formatWhen("2026-07-04T13:00:00Z", summer, "Europe/London")).toBe("on Saturday 4 July 2026 at 14:00");
		const winter = Date.parse("2026-12-05T13:00:00Z");
		expect(formatWhen("2026-12-05T13:00:00Z", winter, "Europe/London")).toBe("on Saturday 5 December 2026 at 13:00");
	});

	it("moves to the next local day when the time zone crosses midnight", () => {
		const t = Date.parse("2026-12-15T22:30:00Z");
		expect(formatDate(t, "Africa/Nairobi")).toBe("Wednesday 16 December 2026");
		expect(formatTime(t, "Africa/Nairobi")).toBe("01:30");
	});

	it("gives the date alone for a date with no time, whatever the time zone", () => {
		const t = Date.parse("2027-01-02");
		expect(formatWhen("2027-01-02", t, "America/Los_Angeles")).toBe("on Saturday 2 January 2027");
	});

	it("shows unparsed text as entered, and says when there is no time", () => {
		expect(formatWhen("3pm, date to follow", null, "UTC")).toBe("at 3pm, date to follow");
		expect(formatWhen(null, null, "UTC")).toBe("at a time to be confirmed");
	});

	it("knows IANA names and rejects others", () => {
		expect(isTimeZone("Europe/London")).toBe(true);
		expect(isTimeZone("Africa/Nairobi")).toBe(true);
		expect(isTimeZone("Middle/Earth")).toBe(false);
	});
});

describe("timeZone setting", () => {
	it("defaults to UTC", async () => {
		expect((await settingsOf({})).timeZone).toBe("UTC");
	});

	it("accepts an IANA name", async () => {
		const config = await settingsOf({ timeZone: " Africa/Nairobi " });
		expect(config.timeZone).toBe("Africa/Nairobi");
		expect(config.warnings).toEqual([]);
	});

	it("falls back to UTC with a warning for an unknown name", async () => {
		const config = await settingsOf({ timeZone: "Kestrelmoor/Standard" });
		expect(config.timeZone).toBe("UTC");
		expect(config.warnings.some((w) => w.startsWith("timeZone"))).toBe(true);
	});
});

describe("competition names", () => {
	const competitions = entryNames([
		{ id: "01COMP", slug: "westmere-premiership", status: "published", data: { name: "Westmere Premiership" } },
		{ id: "01CUP", slug: "harbour-cup", status: "published", data: { title: "Harbour Cup" } },
	]);

	it("looks a slug or an id up in the competitions collection", () => {
		expect(competitionName("westmere-premiership", competitions)).toBe("Westmere Premiership");
		expect(competitionName("01COMP", competitions)).toBe("Westmere Premiership");
		expect(competitionName({ slug: "harbour-cup" }, competitions)).toBe("Harbour Cup");
	});

	it("prefers a name stored on the fixture itself", () => {
		expect(competitionName({ slug: "harbour-cup", name: "Harbour Cup Final" }, competitions)).toBe("Harbour Cup Final");
	});

	it("falls back to the stored reference when no entry names it", () => {
		expect(competitionName("five-a-side-cup", competitions)).toBe("five-a-side-cup");
		expect(competitionName("Fictional League", new Map())).toBe("Fictional League");
		expect(competitionName(null, competitions)).toBeNull();
	});
});

describe("email text", () => {
	const competitions = entryNames([
		{ id: "01COMP", slug: "westmere-premiership", status: "published", data: { name: "Westmere Premiership" } },
	]);
	const teams = entryNames([
		{ id: "01K", slug: "kestrelmoor", status: "published", data: { name: "Kestrelmoor RFC" } },
		{ id: "01C", slug: "copperfold", status: "published", data: { name: "Copperfold RFC" } },
	]);
	const now = Date.parse("2026-12-14T12:00:00Z");

	it("a pre-match reminder names the competition and gives a local kick-off", async () => {
		const config = await settingsOf({ timeZone: "Africa/Nairobi" });
		const fixture = toFixtureNotice(
			row({
				date: "2026-12-15T11:00:00.000Z",
				competition: "westmere-premiership",
				venue: "Heathside Park",
				home_team: "kestrelmoor",
				away_team: "copperfold",
				match_status: "upcoming",
			}),
			teams,
			competitions,
		);
		const [due] = dueFixtureReminders([fixture], config, now);
		expect(due!.subject).toBe("Coming up: Kestrelmoor RFC v Copperfold RFC (Westmere Premiership)");
		expect(due!.text).toBe(
			"Kestrelmoor RFC v Copperfold RFC (Westmere Premiership) kicks off at Heathside Park on Tuesday 15 December 2026 at 14:00.",
		);
	});

	it("a full-time result reads as a sentence", async () => {
		const config = await settingsOf({});
		const fixture = toFixtureNotice(
			row({
				date: "2026-12-14T09:00:00.000Z",
				competition: "westmere-premiership",
				venue: "Heathside Park",
				home_team: "kestrelmoor",
				away_team: "copperfold",
				home_score: 31,
				away_score: 17,
				match_status: "ft",
			}),
			teams,
			competitions,
		);
		const [due] = dueFixtureReminders([fixture], config, now);
		expect(due!.subject).toBe("Full time: Kestrelmoor RFC v Copperfold RFC (Westmere Premiership)");
		expect(due!.text).toBe("Full time at Heathside Park: Kestrelmoor RFC 31, Copperfold RFC 17 (Westmere Premiership).");
	});

	it("an event reminder gives a local start time", async () => {
		const config = await settingsOf({ timeZone: "Europe/London" });
		const [due] = dueEventReminders(
			[{ id: "e1", title: "Open training night", startText: "2026-12-14T19:00:00Z", start: Date.parse("2026-12-14T19:00:00Z"), venue: "Heathside Park" }],
			config,
			now,
		);
		expect(due!.text).toBe("Open training night starts at Heathside Park on Monday 14 December 2026 at 19:00.");
	});
});
