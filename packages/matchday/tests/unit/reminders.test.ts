// The reminder sweep (SPEC MS-15 at unit level): confirmed subscribers get
// a pre-match reminder and a full-time result, unconfirmed addresses get
// nothing, each message goes once, and collections, topics and windows
// come from settings (M3, M6). Clubs and addresses are fictional.
import { describe, expect, it } from "vitest";
import { upsertSubscription } from "../../src/fans";
import { handleNewsPublished, handleSubscribe, handleUnsubscribe, handleVerify } from "../../src/plugin";
import { dueFixtureReminders, runReminderSweep } from "../../src/reminders";
import { readSettings } from "../../src/settings";
import { toFixtureNotice } from "../../src/content";
import {
	CLUBS,
	codeIn,
	fakeCtx,
	fanIdOf,
	hoursFromNow,
	lastMailTo,
	reminders,
	row,
	subscribeAndConfirm,
	type FakeOptions,
} from "./helpers";

type Site = ReturnType<typeof fakeCtx>;

async function confirmedFan(fake: Site, email: string, topic: string): Promise<string> {
	return subscribeAndConfirm(fake, email, [topic]);
}

/**
 * An address that asked but never confirmed. A subscription row is also
 * written directly, as 0.1.x did at subscribe time, so the test proves the
 * sweep checks confirmation rather than relying on rows being absent.
 */
async function unconfirmedFan(fake: Site, email: string, topic: string): Promise<string> {
	await handleSubscribe({ email, topics: [topic], channels: ["email"] }, fake.ctx);
	const fanId = fanIdOf(fake, email);
	await upsertSubscription(fake.ctx, fanId, topic, "email");
	return fanId;
}

function upcoming(hours: number, extra: Record<string, unknown> = {}) {
	return row({
		date: hoursFromNow(hours),
		competition: "Fictional League",
		venue: "Riverside Park",
		home_team: { name: CLUBS.riverside },
		away_team: { name: CLUBS.hillcrest },
		match_status: "upcoming",
		...extra,
	});
}

function fullTime(hoursAgo: number, extra: Record<string, unknown> = {}) {
	return row({
		date: hoursFromNow(-hoursAgo),
		competition: "Fictional League",
		home_team: { name: CLUBS.riverside },
		away_team: { name: CLUBS.lakeside },
		home_score: 24,
		away_score: 17,
		match_status: "ft",
		...extra,
	});
}

function site(options: FakeOptions = {}) {
	return fakeCtx({ content: { fixtures_results: [], events: [], clubs: [], competitions: [], ...options.content }, ...options });
}

describe("MS-15: who receives reminders", () => {
	it("a confirmed address gets a pre-match reminder and a full-time result", async () => {
		const match = upcoming(2);
		const fake = site({ content: { fixtures_results: [match] } });
		const { ctx, sent, storage } = fake;
		await confirmedFan(fake, "confirmed@example.test", "competitions");

		expect(await runReminderSweep(ctx)).toBe(1);
		let got = reminders(sent);
		expect(got).toHaveLength(1);
		expect(got[0]!.to).toBe("confirmed@example.test");
		expect(got[0]!.subject).toBe(`Coming up: ${CLUBS.riverside} v ${CLUBS.hillcrest} (Fictional League)`);
		expect(got[0]!.text).toContain("Riverside Park");

		// The match is played and the result entered.
		match.data = { ...match.data, date: hoursFromNow(-2), match_status: "ft", home_score: 31, away_score: 12 };
		expect(await runReminderSweep(ctx)).toBe(1);
		got = reminders(sent);
		expect(got).toHaveLength(2);
		expect(got[1]!.subject).toMatch(/^Full time: /);
		expect(got[1]!.text).toContain(`${CLUBS.riverside} 31, ${CLUBS.hillcrest} 12`);
		expect(storage.reminder_sends!.values().map((r) => r.kind).sort()).toEqual(["full-time-result", "pre-kickoff"]);
	});

	it("an address that has not confirmed never receives a reminder or a result", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2), fullTime(1)] } });
		const { ctx, sent } = fake;
		await unconfirmedFan(fake, "unconfirmed@example.test", "competitions");

		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)).toHaveLength(0);
		// Only the confirmation email ever reached the address.
		expect(sent.map((m) => m.subject)).toEqual(["Confirm your subscription"]);
	});

	it("mixed list: only the confirmed address is mailed", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(3), fullTime(3)] } });
		const { ctx, sent } = fake;
		await unconfirmedFan(fake, "pending@example.test", "competitions");
		await confirmedFan(fake, "member@example.test", "competitions");

		expect(await runReminderSweep(ctx)).toBe(2);
		expect(new Set(reminders(sent).map((m) => m.to))).toEqual(new Set(["member@example.test"]));
	});

	it("an address that confirms later starts receiving from then on", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2)] } });
		const { ctx, sent } = fake;
		await handleSubscribe({ email: "late@example.test", topics: ["competitions"], channels: ["email"] }, ctx);
		expect(await runReminderSweep(ctx)).toBe(0);
		await handleVerify({ token: codeIn(lastMailTo(sent, "late@example.test").text) }, ctx);
		expect(await runReminderSweep(ctx)).toBe(1);
	});

	it("subscribers of another topic, and web-push-only subscribers, are not emailed", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2)] } });
		const { ctx, sent } = fake;
		await confirmedFan(fake, "newsonly@example.test", "news");
		await subscribeAndConfirm(fake, "pushonly@example.test", ["competitions"], ["web_push"]);
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)).toHaveLength(0);
	});

	it("does nothing, without throwing, when no email provider is configured", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2)] }, noEmail: true });
		const { ctx, warnings } = fake;
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(warnings.some((w) => /no email provider/.test(w))).toBe(true);
	});
});

describe("one-click unsubscribe in every email", () => {
	it("a reminder carries a code that unsubscribes this fan from this topic only", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2)] } });
		const fanId = await subscribeAndConfirm(fake, "fan@example.test", ["competitions", "news"]);
		expect(await runReminderSweep(fake.ctx)).toBe(1);
		const mail = reminders(fake.sent)[0]!;
		expect(mail.text).toMatch(/signed up for match reminders and results\.\nTo stop these emails/);

		expect(await handleUnsubscribe({ token: codeIn(mail.text) }, fake.ctx)).toEqual({ unsubscribed: true });
		expect(fake.storage.subscriptions!.values().map((r) => r.topic)).toEqual(["news"]);
		expect(fake.storage.consent_log!.values()).toContainEqual(
			expect.objectContaining({ action: "unsubscribe", topic: "competitions", fanId }),
		);
	});

	it("uses the unsubscribeUrl template as a link when the site sets one", async () => {
		const fake = site({
			content: { fixtures_results: [upcoming(2)] },
			settings: { unsubscribeUrl: "https://riverside.example/unsubscribe?token={token}" },
		});
		await subscribeAndConfirm(fake, "fan@example.test", ["competitions"]);
		await runReminderSweep(fake.ctx);
		const text = reminders(fake.sent)[0]!.text;
		expect(text).toMatch(/https:\/\/riverside\.example\/unsubscribe\?token=u1\./);
		await handleUnsubscribe({ token: codeIn(text) }, fake.ctx);
		expect(fake.storage.subscriptions!.values()).toHaveLength(0);
	});

	it("news emails carry a code too", async () => {
		const fake = site();
		await subscribeAndConfirm(fake, "reader@example.test", ["news"]);
		await handleNewsPublished({ collection: "news", content: { id: "post-9", data: { title: "Kit launch" } } }, fake.ctx);
		await handleUnsubscribe({ token: codeIn(reminders(fake.sent)[0]!.text) }, fake.ctx);
		expect(fake.storage.subscriptions!.values()).toHaveLength(0);
	});
});

describe("each message goes once", () => {
	it("two sweeps send one pre-match reminder", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(1)] } });
		const { ctx, sent, storage } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(1);
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)).toHaveLength(1);
		expect(storage.reminder_sends!.values()).toHaveLength(1);
	});

	it("two sweeps send one full-time result", async () => {
		const fake = site({ content: { fixtures_results: [fullTime(1)] } });
		const { ctx, sent } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(1);
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)).toHaveLength(1);
	});

	it("events get one reminder before they start", async () => {
		const event = row({ title: "End-of-season dinner", event_date: hoursFromNow(5), venue: "Clubhouse" });
		const fake = site({ content: { events: [event] } });
		const { ctx, sent } = fake;
		await confirmedFan(fake, "fan@example.test", "events");
		expect(await runReminderSweep(ctx)).toBe(1);
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)[0]!.subject).toBe("Coming up: End-of-season dinner");
	});
});

describe("windows and filters", () => {
	it("a match beyond the pre-match window is not reminded yet", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(72)] } });
		const { ctx, sent } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(0);
		expect(reminders(sent)).toHaveLength(0);
	});

	it("an old result is not sent to a new subscriber", async () => {
		const fake = site({ content: { fixtures_results: [fullTime(24 * 30)] } });
		const { ctx } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(0);
	});

	it("draft fixtures are skipped unless publishedOnly is off", async () => {
		const draft = upcoming(2);
		draft.status = "draft";
		const on = site({ content: { fixtures_results: [draft] } });
		await confirmedFan(on, "fan@example.test", "competitions");
		expect(await runReminderSweep(on.ctx)).toBe(0);

		const off = site({ content: { fixtures_results: [draft] }, settings: { publishedOnly: false } });
		await confirmedFan(off, "fan@example.test", "competitions");
		expect(await runReminderSweep(off.ctx)).toBe(1);
	});

	it("cancelled matches get no reminder", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(2, { match_status: "postponed" })] } });
		const { ctx } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(0);
	});

	it("only the home club's matches are mailed, once a club is marked as ours", async () => {
		const clubs = (marked: boolean) => [
			{ id: "club-1", slug: "riverside", status: "published", data: { name: CLUBS.riverside, is_home_club: marked } },
			{ id: "club-2", slug: "northgate", status: "published", data: { name: CLUBS.northgate } },
			{ id: "club-3", slug: "lakeside", status: "published", data: { name: CLUBS.lakeside } },
		];
		const fixtures_results = [
			upcoming(2, { home_team: "northgate", away_team: "club-1" }),
			upcoming(3, { home_team: "northgate", away_team: "lakeside" }),
			fullTime(1, { home_team: "lakeside", away_team: "northgate" }),
		];
		const marked = site({ content: { clubs: clubs(true), fixtures_results } });
		await confirmedFan(marked, "fan@example.test", "competitions");
		expect(await runReminderSweep(marked.ctx)).toBe(1);
		expect(reminders(marked.sent)[0]!.subject).toContain(CLUBS.riverside);

		const unmarked = site({ content: { clubs: clubs(false), fixtures_results } });
		await confirmedFan(unmarked, "fan@example.test", "competitions");
		expect(await runReminderSweep(unmarked.ctx)).toBe(3);
	});

	it("resolves team ids through the teams collection", async () => {
		const clubs = [
			{ id: "club-1", slug: "riverside", status: "published", data: { name: CLUBS.riverside } },
			{ id: "club-2", slug: "northgate", status: "published", data: { name: CLUBS.northgate } },
		];
		const fake = site({
			content: { clubs, fixtures_results: [upcoming(2, { home_team: "club-1", away_team: "northgate" })] },
		});
		const { ctx, sent } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		await runReminderSweep(ctx);
		expect(reminders(sent)[0]!.subject).toContain(`${CLUBS.riverside} v ${CLUBS.northgate}`);
	});
});

describe("settings drive collections, topics and windows (M3, M6)", () => {
	it("reads the collections named in settings, and only those", async () => {
		const fake = fakeCtx({
			settings: {
				fixturesCollection: "matches",
				eventsCollection: "diary",
				teamsCollection: "sides",
				competitionsCollection: "leagues",
				topics: "first_team, socials",
				fixtureTopic: "first_team",
				eventTopic: "socials",
			},
			content: {
				matches: [upcoming(2)],
				diary: [row({ title: "Quiz night", event_date: hoursFromNow(3) })],
				sides: [],
				leagues: [],
			},
		});
		const { ctx, sent, contentCalls } = fake;
		await confirmedFan(fake, "first@example.test", "first_team");
		await confirmedFan(fake, "social@example.test", "socials");
		expect(await runReminderSweep(ctx)).toBe(2);
		expect(new Set(contentCalls)).toEqual(new Set(["matches", "diary", "sides", "leagues"]));
		const byAddress = Object.fromEntries(reminders(sent).map((m) => [m.to, m.subject]));
		expect(byAddress["first@example.test"]).toMatch(/v Hillcrest Hawks/);
		expect(byAddress["social@example.test"]).toBe("Coming up: Quiz night");
	});

	it("the pre-match window comes from preMatchHours", async () => {
		const fake = site({ content: { fixtures_results: [upcoming(30)] }, settings: { preMatchHours: 48 } });
		const { ctx } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(1);
	});

	it("the result window comes from resultWindowHours", async () => {
		const fake = site({ content: { fixtures_results: [fullTime(10)] }, settings: { resultWindowHours: 6 } });
		const { ctx } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(0);
	});

	it("a site without an events collection still gets fixture reminders", async () => {
		const fake = fakeCtx({ content: { fixtures_results: [upcoming(2)], clubs: [] } });
		const { ctx, warnings } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(1);
		expect(warnings.some((w) => /could not read collection/.test(w))).toBe(true);
	});

	it("an empty eventsCollection switches events off, so nothing is read or warned", async () => {
		const fake = fakeCtx({
			content: { fixtures_results: [upcoming(2)], clubs: [], competitions: [] },
			settings: { eventsCollection: "" },
		});
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(fake.ctx)).toBe(1);
		expect(fake.contentCalls).not.toContain("events");
		expect(fake.warnings.some((w) => /could not read collection/.test(w))).toBe(false);
	});

	it("pages through large collections", async () => {
		const many = Array.from({ length: 250 }, (_, i) => upcoming(100 + i));
		many.push(upcoming(2));
		const fake = site({ content: { fixtures_results: many }, pageMax: 100 });
		const { ctx } = fake;
		await confirmedFan(fake, "fan@example.test", "competitions");
		expect(await runReminderSweep(ctx)).toBe(1);
	});
});

describe("dueFixtureReminders (pure)", () => {
	it("says the score will follow when a full-time match has no score yet", async () => {
		const config = await readSettings({ get: async () => null });
		const now = Date.now();
		const notice = toFixtureNotice(fullTime(1, { home_score: null, away_score: null }), new Map());
		const due = dueFixtureReminders([notice], config, now);
		expect(due).toHaveLength(1);
		expect(due[0]!.text).toMatch(/score will be on the website/);
	});
});

describe("news fan-out", () => {
	it("mails confirmed news subscribers once per entry, and never unconfirmed ones", async () => {
		const fake = site();
		const { ctx, sent } = fake;
		await confirmedFan(fake, "reader@example.test", "news");
		await unconfirmedFan(fake, "pending@example.test", "news");
		const event = { collection: "news", content: { id: "post-1", data: { title: "Season launch", excerpt: "Fixtures are out." } } };

		expect(await handleNewsPublished(event, ctx)).toBe(1);
		expect(await handleNewsPublished(event, ctx)).toBe(0);
		const got = reminders(sent);
		expect(got).toEqual([{ to: "reader@example.test", subject: "New post: Season launch", text: expect.stringMatching(/^Fixtures are out\./) }]);
	});

	it("ignores other collections, and follows the newsCollection setting", async () => {
		const fake = site({ settings: { newsCollection: "posts" } });
		const { ctx } = fake;
		await confirmedFan(fake, "reader@example.test", "news");
		expect(await handleNewsPublished({ collection: "news", content: { id: "a" } }, ctx)).toBe(0);
		expect(await handleNewsPublished({ collection: "posts", content: { id: "b" } }, ctx)).toBe(1);
	});
});
