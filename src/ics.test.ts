import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcsFeed, buildIcsSingleEvent } from "./ics";

test("buildIcsFeed: produces a valid VCALENDAR wrapper with one VEVENT per entry", () => {
	const feed = buildIcsFeed(
		[
			{ id: "m1", title: "Nondescripts RFC v Kabras Sugar", start: "2026-08-01T14:00:00Z", location: "Ngong Racecourse" },
			{ id: "m2", title: "KCB v Nondescripts RFC", start: "2026-08-08T14:00:00Z" },
		],
		{ calName: "Kenya Cup", calDesc: "Fixtures for Kenya Cup" },
	);

	assert.match(feed, /^BEGIN:VCALENDAR\r\n/);
	assert.match(feed, /END:VCALENDAR\r\n$/);
	assert.equal((feed.match(/BEGIN:VEVENT/g) ?? []).length, 2);
	assert.equal((feed.match(/END:VEVENT/g) ?? []).length, 2);
	assert.match(feed, /X-WR-CALNAME:Kenya Cup/);
	assert.match(feed, /UID:m1@emdash-sports/);
	assert.match(feed, /LOCATION:Ngong Racecourse/);
});

test("buildIcsFeed: escapes commas, semicolons and newlines in text fields", () => {
	const feed = buildIcsFeed([{ id: "m1", title: "Final: A, B; C", start: "2026-08-01T14:00:00Z", description: "Line one\nLine two" }], {
		calName: "Test",
	});
	assert.match(feed, /SUMMARY:Final: A\\, B\\; C/);
	assert.match(feed, /DESCRIPTION:Line one\\nLine two/);
});

test("buildIcsFeed: defaults DTEND to two hours after DTSTART when omitted", () => {
	const feed = buildIcsFeed([{ id: "m1", title: "Test match", start: "2026-08-01T14:00:00.000Z" }], { calName: "Test" });
	assert.match(feed, /DTSTART:20260801T140000Z/);
	assert.match(feed, /DTEND:20260801T160000Z/);
});

test("buildIcsSingleEvent: wraps exactly one event using its own title as calName", () => {
	const feed = buildIcsSingleEvent({ id: "m1", title: "Cup Final", start: "2026-08-01T14:00:00Z" });
	assert.equal((feed.match(/BEGIN:VEVENT/g) ?? []).length, 1);
	assert.match(feed, /X-WR-CALNAME:Cup Final/);
});
