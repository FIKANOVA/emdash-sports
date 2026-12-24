// Failed emails are tried again, each message still goes once, and a provider
// that is down or out of allowance does not use up anyone's attempts for long.
import { describe, expect, it } from "vitest";
import { FAILURES_BEFORE_STOP, MAX_ATTEMPTS, RETRY_HOURS, withoutAddresses } from "../../src/deliver";
import { handleNewsPublished } from "../../src/news";
import { fullSweep, fakeCtx, hoursFromNow, reminders, row, subscribeAndConfirm, type FakeOptions, type SentEmail } from "./helpers";

const HOUR = 60 * 60 * 1000;
const NOW = Date.now();
const isBulk = (m: SentEmail) => m.subject !== "Confirm your subscription";

/** A provider whose bulk emails can be refused; confirmations always arrive. */
function provider() {
	const state = { refuse: (_m: SentEmail): string | null => null, tries: [] as string[] };
	const onSend = (m: SentEmail) => {
		if (!isBulk(m)) return;
		state.tries.push(m.to);
		const reason = state.refuse(m);
		if (reason) throw new Error(reason);
	};
	return { state, onSend };
}

const match = (hours: number, extra = {}) =>
	row({ date: hoursFromNow(hours, NOW), match_status: "upcoming", home_team: "Riverside RFC", away_team: "Hillcrest Hawks", ...extra });

function site(options: FakeOptions = {}) {
	const mail = provider();
	const fake = fakeCtx({
		settings: { preMatchHours: 168 },
		...options,
		content: { fixtures_results: [match(100)], events: [], clubs: [], competitions: [], ...options.content },
		onSend: mail.onSend,
	});
	return { ...fake, provider: mail.state };
}

async function fans(fake: ReturnType<typeof site>, count: number, topic = "competitions") {
	for (let i = 0; i < count; i += 1) await subscribeAndConfirm(fake, `fan${i}@example.test`, [topic]);
}

describe("one refused email", () => {
	it("waits, is tried again, and then never sent twice", async () => {
		const fake = site();
		await fans(fake, 1);
		fake.provider.refuse = () => "rate limited";
		expect(await fullSweep(fake.ctx, NOW)).toBe(0);
		fake.provider.refuse = () => null;

		expect(await fullSweep(fake.ctx, NOW + 0.5 * HOUR)).toBe(0);
		expect(fake.provider.tries).toHaveLength(1);
		expect(await fullSweep(fake.ctx, NOW + 1.1 * HOUR)).toBe(1);
		expect(await fullSweep(fake.ctx, NOW + 60 * HOUR)).toBe(0);
		expect(reminders(fake.sent)).toHaveLength(1);
	});

	it("does not hold up the other fans", async () => {
		const fake = site();
		await fans(fake, 3);
		fake.provider.refuse = (m) => (m.to === "fan0@example.test" ? "mailbox unavailable" : null);
		expect(await fullSweep(fake.ctx, NOW)).toBe(2);
	});

	it("is given up on after the last attempt", async () => {
		const fake = site();
		await fans(fake, 1);
		fake.provider.refuse = () => "mailbox unavailable";
		for (let hour = 0; hour <= 90; hour += 1) await fullSweep(fake.ctx, NOW + hour * HOUR);
		expect(fake.provider.tries).toHaveLength(MAX_ATTEMPTS);
	});

	it("is not repeated once the match has kicked off", async () => {
		const fake = site({ content: { fixtures_results: [match(0.5)] } });
		await fans(fake, 1);
		fake.provider.refuse = () => "rate limited";
		await fullSweep(fake.ctx, NOW);
		fake.provider.refuse = () => null;
		expect(await fullSweep(fake.ctx, NOW + 2 * HOUR)).toBe(0);
	});

	it("keeps the attempts apart when two sweeps race for a retry", async () => {
		const fake = site();
		await fans(fake, 1);
		fake.provider.refuse = () => "rate limited";
		await fullSweep(fake.ctx, NOW);
		fake.provider.refuse = () => null;
		const later = NOW + 2 * HOUR;
		const sent = await Promise.all([fullSweep(fake.ctx, later), fullSweep(fake.ctx, later)]);
		expect(sent.reduce((a, b) => a + b)).toBe(1);
	});

	it("leaves rows from before retries alone", async () => {
		const fake = site();
		await fans(fake, 1);
		await fullSweep(fake.ctx, NOW);
		for (const r of fake.storage.reminder_sends!.values()) expect(r).not.toHaveProperty("failedAt");
		expect(await fullSweep(fake.ctx, NOW + 50 * HOUR)).toBe(0);
	});

	it("keeps the address out of the log", async () => {
		const fake = site();
		await fans(fake, 1);
		fake.provider.refuse = (m) => `550 <${m.to}> rejected`;
		await fullSweep(fake.ctx, NOW);
		expect(fake.warnings.join("\n")).toContain("[address]");
		expect(fake.warnings.join("\n")).not.toContain("example.test");
		expect(withoutAddresses(new Error("no a@b.test"))).toBe("Error: no [address]");
	});
});

describe("the provider is down", () => {
	it("stops the sweep, and carries on with the others next time", async () => {
		const fake = site();
		await fans(fake, 12);
		fake.provider.refuse = () => "daily quota exceeded";
		await fullSweep(fake.ctx, NOW);
		expect(fake.provider.tries).toHaveLength(FAILURES_BEFORE_STOP);

		fake.provider.refuse = () => null;
		expect(await fullSweep(fake.ctx, NOW + 0.25 * HOUR)).toBe(12 - FAILURES_BEFORE_STOP);
		expect(await fullSweep(fake.ctx, NOW + 2 * HOUR)).toBe(FAILURES_BEFORE_STOP);
		expect(new Set(reminders(fake.sent).map((m) => m.to)).size).toBe(12);
	});

	it("a daily allowance of 20 reaches 30 fans the next day, once each", async () => {
		const fake = site();
		await fans(fake, 30);
		let day = 0;
		let used = 0;
		fake.provider.refuse = () => {
			if (used >= 20) return "daily quota exceeded";
			used += 1;
			return null;
		};
		for (let quarter = 0; quarter <= 48 * 4; quarter += 1) {
			if (Math.floor(quarter / 96) > day) {
				day += 1;
				used = 0;
			}
			await fullSweep(fake.ctx, NOW + quarter * 0.25 * HOUR);
		}
		const to = reminders(fake.sent).map((m) => m.to);
		expect(to).toHaveLength(30);
		expect(new Set(to).size).toBe(30);
	});

	it("the waits outlast a 24-hour allowance", () => {
		expect(RETRY_HOURS.reduce((a, b) => a + b, 0)).toBeGreaterThan(24);
	});

	it("costs nobody an attempt when no provider is connected yet", async () => {
		const fake = site();
		await fans(fake, 2);
		fake.provider.refuse = () => "EmailNotConfiguredError: No email provider is configured. Install one.";
		await fullSweep(fake.ctx, NOW);
		expect(fake.storage.reminder_sends!.values()).toHaveLength(0);
		fake.provider.refuse = () => null;
		expect(await fullSweep(fake.ctx, NOW + 0.25 * HOUR)).toBe(2);
	});
});

describe("news", () => {
	const entry = (status = "published") => ({ ...row({ title: "Season launch", excerpt: "Fixtures are out." }, status), id: "post-1" });
	const publish = (fake: ReturnType<typeof site>) =>
		handleNewsPublished({ collection: "news", content: { id: "post-1", data: { title: "Season launch" } } }, fake.ctx, NOW);
	const unfinished = (fake: ReturnType<typeof site>) => [...fake.kv.keys()].filter((k) => k.startsWith("news-unfinished:"));

	it("the sweep finishes what the publish could not send", async () => {
		const fake = site({ content: { fixtures_results: [], news: [entry()] } });
		await fans(fake, 8, "news");
		fake.provider.refuse = () => "rate limited";
		expect(await publish(fake)).toBe(0);
		expect(unfinished(fake)).toHaveLength(1);

		fake.provider.refuse = () => null;
		await fullSweep(fake.ctx, NOW + 0.25 * HOUR);
		expect(unfinished(fake)).toHaveLength(1);
		await fullSweep(fake.ctx, NOW + 2 * HOUR);
		expect(unfinished(fake)).toHaveLength(0);
		expect(reminders(fake.sent)).toHaveLength(8);
		expect(reminders(fake.sent)[0]!.text).toMatch(/^Fixtures are out\./);
	});

	it("keeps the story on the list when a sweep runs during a send that then fails", async () => {
		const fake = site({ content: { fixtures_results: [], news: [entry()] } });
		await fans(fake, 1, "news");
		const send = fake.ctx.email!.send;
		fake.ctx.email!.send = async () => {
			// The sweep sees this email as taken, and drops the note.
			fake.ctx.email!.send = send;
			await fullSweep(fake.ctx, NOW);
			throw new Error("rate limited");
		};
		expect(await publish(fake)).toBe(0);
		expect(unfinished(fake)).toHaveLength(1);
		await fullSweep(fake.ctx, NOW + 2 * HOUR);
		expect(reminders(fake.sent)).toHaveLength(1);
	});

	it("leaves nothing behind when everything was sent", async () => {
		const fake = site({ content: { news: [entry()] } });
		await fans(fake, 2, "news");
		expect(await publish(fake)).toBe(2);
		expect(unfinished(fake)).toHaveLength(0);
	});

	it.each([
		["taken down", "draft", 2],
		["two days old", "published", 49],
	])("stops for a story that is %s", async (_why, status, hours) => {
		const fake = site({ content: { fixtures_results: [], news: [entry(status)] } });
		await fans(fake, 1, "news");
		fake.provider.refuse = () => "rate limited";
		await publish(fake);
		fake.provider.refuse = () => null;
		expect(await fullSweep(fake.ctx, NOW + hours * HOUR)).toBe(0);
		expect(unfinished(fake)).toHaveLength(0);
	});
});
