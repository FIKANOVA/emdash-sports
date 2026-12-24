// Cloudflare stops a sandboxed plugin's run at its 31st call out of the
// sandbox. `limited()` enforces that here, because local development does not.
import { describe, expect, it } from "vitest";
import { addSubscriptions } from "../../src/fans";
import { DEFAULT_SETTINGS } from "../../src/settings";
import { SWEEP_STATE_KV, runReminderSweep, type SweepState } from "../../src/reminders";
import {
	handleAccount,
	handleAccountUpdate,
	handleNewsPublished,
	handleRequestLink,
	handleSignup,
	handleSubscribe,
	handleUnsubscribe,
	handleVerify,
} from "../../src/plugin";
import { codeIn, fakeCtx, fullSweep, hoursFromNow, lastMailTo, limited, reminders, row, type FakeOptions } from "./helpers";

const NOW = Date.now();
const TOPICS = DEFAULT_SETTINGS.topics.split(/[\n,]/).map((t) => t.trim());
const match = (hours: number, extra = {}) =>
	row({ date: hoursFromNow(hours, NOW), match_status: "upcoming", home_team: "Riverside RFC", away_team: "Hillcrest Hawks", ...extra });

async function siteWithFans(count: number, content: FakeOptions["content"], topic = "competitions") {
	const fake = fakeCtx({ content: { events: [], clubs: [], competitions: [], ...content } });
	const verifiedAt = new Date(NOW).toISOString();
	for (let i = 0; i < count; i += 1) {
		const id = `fan${i}`;
		await fake.storage.fans!.put(id, { id, email: `${id}@example.test`, verifiedAt, createdAt: verifiedAt });
		await addSubscriptions(fake.ctx, id, [{ topic, channel: "email" }]);
	}
	return fake;
}

const oncePerFan = (sent: Array<{ to: string; subject: string }>) => new Set(sent.map((m) => `${m.to} ${m.subject}`)).size === sent.length;

describe("one run on Cloudflare", () => {
	it("every supporter route fits, with every topic chosen", async () => {
		const fake = fakeCtx({ settings: { signupPages: true } });
		const email = "fan@example.test";
		await handleSignup(limited(fake.ctx));
		await handleSubscribe({ email, topics: TOPICS, channels: ["email", "web_push"] }, limited(fake.ctx));
		await handleVerify({ token: codeIn(fake.sent[0]!.text) }, limited(fake.ctx));
		expect(fake.storage.subscriptions!.rows.size).toBe(TOPICS.length * 2);

		await handleRequestLink({ email }, limited(fake.ctx));
		const token = codeIn(lastMailTo(fake.sent, email).text);
		await handleAccount({ token }, limited(fake.ctx));
		await handleAccountUpdate({ token, topics: ["news"], channels: ["email"] }, limited(fake.ctx));
		expect(fake.storage.subscriptions!.rows.size).toBe(1);
		await handleAccountUpdate({ token, topics: TOPICS, channels: ["email"] }, limited(fake.ctx));
		expect(fake.storage.subscriptions!.rows.size).toBe(TOPICS.length);

		await handleUnsubscribe({ email }, limited(fake.ctx));
		await handleUnsubscribe({ token: codeIn(lastMailTo(fake.sent, email).text) }, limited(fake.ctx));
		expect(fake.storage.subscriptions!.rows.size).toBe(0);
	});

	it("a long list goes out over several runs, once each", async () => {
		const fake = await siteWithFans(200, { fixtures_results: [match(3), match(5, { away_team: "Lakeside Lions" })] });
		const first = await runReminderSweep(limited(fake.ctx), NOW);
		expect(first).toBeGreaterThan(5);
		expect(first).toBeLessThan(30);
		expect(first + (await fullSweep(fake.ctx, NOW))).toBe(400);
		expect(oncePerFan(fake.sent)).toBe(true);
		expect(await fullSweep(fake.ctx, NOW + 60_000)).toBe(0);
	});

	it("a story reaches everyone: the first batch at publish, the rest by the sweep", async () => {
		const post = { ...row({ title: "Season launch", excerpt: "Fixtures are out." }), id: "post-1" };
		const fake = await siteWithFans(120, { fixtures_results: [], news: [post] }, "news");
		await fake.ctx.kv.set(SWEEP_STATE_KV, { nextAt: hoursFromNow(0.2, NOW) });
		const atPublish = await handleNewsPublished({ collection: "news", content: { id: "post-1", data: post.data } }, limited(fake.ctx), NOW);
		expect(atPublish).toBeGreaterThan(5);
		// The rest between sweeps is cut short.
		expect(await runReminderSweep(limited(fake.ctx), NOW, { onlyWhenDue: true })).toBeGreaterThan(0);
		await fullSweep(fake.ctx, NOW);
		expect(reminders(fake.sent)).toHaveLength(120);
		expect(oncePerFan(fake.sent)).toBe(true);
	});

	it("a big site is read within the limit, and still sends", async () => {
		const history = Array.from({ length: 450 }, (_, i) => match(-24 * (i + 10), { match_status: "ft" }));
		const many = (n: number) => Array.from({ length: n }, (_, i) => row({ name: `Entry ${i}`, title: `Entry ${i}` }));
		for (const pageMax of [100, 40]) {
			const fake = await siteWithFans(3, { fixtures_results: [...history, match(4)], events: many(400), clubs: many(400), competitions: many(400) });
			const list = fake.ctx.content!.list.bind(fake.ctx.content);
			fake.ctx.content!.list = (name, options) => list(name, { ...options, limit: pageMax });
			expect(await fullSweep(fake.ctx, NOW)).toBe(3);
		}
	});
});

describe("the queue between runs", () => {
	it("drops a match called off while a long list is going out", async () => {
		const due = match(5);
		const fake = await siteWithFans(100, { fixtures_results: [due] });
		const first = await runReminderSweep(limited(fake.ctx), NOW);
		due.data.match_status = "cancelled";
		expect(await fullSweep(fake.ctx, NOW + 11 * 60_000)).toBe(0);
		expect(fake.sent).toHaveLength(first);
	});

	it("rests after a complete sweep, unless asked to run", async () => {
		const fake = await siteWithFans(1, { fixtures_results: [] });
		await runReminderSweep(fake.ctx, NOW);
		fake.contentCalls.length = 0;
		await runReminderSweep(fake.ctx, NOW + 5 * 60_000, { onlyWhenDue: true });
		expect(fake.contentCalls).toHaveLength(0);
		await runReminderSweep(fake.ctx, NOW + 15 * 60_000, { onlyWhenDue: true });
		expect(fake.contentCalls.length).toBeGreaterThan(0);
		expect((await fake.ctx.kv.get<SweepState>(SWEEP_STATE_KV))?.queue).toBeUndefined();
	});
});
