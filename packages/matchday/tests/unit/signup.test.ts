// What the club template's sign-up pages rely on: the `signup` route, the
// links in emails, an honest answer when email is down, and the hourly limit.
import { describe, expect, it } from "vitest";
import { handleRequestLink, handleSignup, handleSubscribe, handleUnsubscribe, handleVerify, MAX_CODES_AN_HOUR } from "../../src/plugin";
import { fullSweep, codeIn, fakeCtx, hoursFromNow, reminders, row, subscribeAndConfirm } from "./helpers";

const join = (email: string, topics = ["competitions"]) => ({ email, topics, channels: ["email"] });

describe("signup route", () => {
	it("is closed until the club opens it", async () => {
		expect((await handleSignup(fakeCtx().ctx)).open).toBe(false);
		expect((await handleSignup(fakeCtx({ settings: { signupPages: true } }).ctx)).open).toBe(true);
		expect((await handleSignup(fakeCtx({ settings: { signupPages: true }, noEmail: true }).ctx)).open).toBe(false);
	});

	it("offers only the updates Matchday sends, with names", async () => {
		expect((await handleSignup(fakeCtx().ctx)).topics).toEqual([
			{ id: "competitions", label: "match reminders and results" },
			{ id: "news", label: "club news" },
			{ id: "events", label: "club event reminders" },
		]);
		const { ctx } = fakeCtx({ settings: { eventsCollection: "", topics: "competitions, squads" } });
		expect((await handleSignup(ctx)).topics.map((t) => t.id)).toEqual(["competitions"]);
	});
});

describe("links to the sign-up pages", () => {
	it("confirm and unsubscribe through the site's own pages", async () => {
		const fake = fakeCtx({
			settings: { signupPages: true },
			content: { fixtures_results: [row({ date: hoursFromNow(2), home_team: "Riverside RFC", away_team: "Lakeside Lions" })] },
		});
		await handleSubscribe(join("fan@example.test"), fake.ctx);
		const confirm = fake.sent[0]!.text;
		expect(confirm).toMatch(/https:\/\/riverside\.example\/reminders\/confirm\?token=\w+/);
		expect(confirm).toContain("you want match reminders and results from Riverside RFC");
		await handleVerify({ token: codeIn(confirm) }, fake.ctx);

		expect(await fullSweep(fake.ctx)).toBe(1);
		const text = reminders(fake.sent)[0]!.text;
		expect(text).toMatch(/https:\/\/riverside\.example\/reminders\/unsubscribe\?token=u1\./);
		expect(await handleUnsubscribe({ token: codeIn(text) }, fake.ctx)).toEqual({ unsubscribed: true });
	});

	it("give way to a link the club set itself", async () => {
		const fake = fakeCtx({ settings: { signupPages: true, confirmUrl: "https://riverside.example/welcome?token={token}" } });
		await handleSubscribe(join("fan@example.test"), fake.ctx);
		expect(fake.sent[0]!.text).toContain("https://riverside.example/welcome?token=");
	});
});

describe("when email is down", () => {
	it("says so for new and known addresses alike, and keeps no unused code", async () => {
		let down = false;
		const fake = fakeCtx({
			onSend: () => {
				if (down) throw new Error("rate limited");
			},
		});
		await subscribeAndConfirm(fake, "known@example.test", ["news"]);
		down = true;
		for (const email of ["known@example.test", "new@example.test"]) {
			for (let i = 0; i <= MAX_CODES_AN_HOUR; i += 1) expect(await handleSubscribe(join(email), fake.ctx)).toEqual({ sent: false });
		}
		expect(fake.storage.verification_tokens!.values()).toHaveLength(0);
	});
});

describe("hourly limit", () => {
	it("stops one address being flooded, without changing the answer", async () => {
		const fake = fakeCtx();
		for (let i = 0; i < MAX_CODES_AN_HOUR + 4; i += 1) {
			expect(await handleSubscribe(join("victim@example.test"), fake.ctx)).toEqual({ sent: true });
		}
		expect(fake.sent).toHaveLength(MAX_CODES_AN_HOUR);
		await handleSubscribe(join("someone@example.test"), fake.ctx);
		expect(fake.sent).toHaveLength(MAX_CODES_AN_HOUR + 1);
	});

	it("holds when requests arrive together, and after hundreds of old codes", async () => {
		const fake = fakeCtx();
		await handleSubscribe(join("victim@example.test"), fake.ctx);
		const { fanId } = fake.storage.verification_tokens!.values()[0]!;
		fake.storage.verification_tokens!.rows.clear();
		for (let i = 0; i < 150; i += 1) {
			fake.storage.verification_tokens!.rows.set(`old-${i}`, { id: `old-${i}`, fanId, purpose: "double-opt-in", expiresAt: hoursFromNow(-1) });
		}
		fake.sent.length = 0;
		await Promise.all(Array.from({ length: 10 }, () => handleSubscribe(join("victim@example.test"), fake.ctx)));
		for (let i = 0; i < 5; i += 1) await handleSubscribe(join("victim@example.test"), fake.ctx);
		expect(fake.sent.length).toBeLessThanOrEqual(MAX_CODES_AN_HOUR);
		expect(fake.storage.verification_tokens!.values().length).toBeLessThanOrEqual(MAX_CODES_AN_HOUR);
	});

	it("covers unsubscribe emails, and a code from one still works", async () => {
		const fake = fakeCtx();
		await subscribeAndConfirm(fake, "fan@example.test", ["news"]);
		const mails = () => fake.sent.filter((m) => m.subject === "Unsubscribe from club updates");
		await Promise.all(Array.from({ length: 10 }, () => handleUnsubscribe({ email: "fan@example.test" }, fake.ctx)));
		for (let i = 0; i < 5; i += 1) {
			expect(await handleUnsubscribe({ email: "fan@example.test" }, fake.ctx)).toEqual({ sent: true });
		}
		expect(mails().length).toBeLessThanOrEqual(MAX_CODES_AN_HOUR);

		for (const [id, token] of fake.storage.verification_tokens!.rows) {
			fake.storage.verification_tokens!.rows.set(id, { ...token, expiresAt: hoursFromNow(-0.1) });
		}
		const before = mails().length;
		await handleUnsubscribe({ email: "fan@example.test" }, fake.ctx);
		expect(mails()).toHaveLength(before + 1);
		expect(await handleUnsubscribe({ token: codeIn(mails().at(-1)!.text) }, fake.ctx)).toEqual({ unsubscribed: true });
	});

	it("covers preference links too, and lifts after an hour", async () => {
		const fake = fakeCtx();
		await subscribeAndConfirm(fake, "fan@example.test", ["news"]);
		const links = () => fake.sent.filter((m) => m.subject === "Your preferences link").length;
		for (let i = 0; i < MAX_CODES_AN_HOUR + 2; i += 1) await handleRequestLink({ email: "fan@example.test" }, fake.ctx);
		expect(links()).toBe(MAX_CODES_AN_HOUR);
		// As if those codes had been emailed 90 minutes ago.
		for (const [id, token] of fake.storage.verification_tokens!.rows) {
			fake.storage.verification_tokens!.rows.set(id, { ...token, expiresAt: hoursFromNow(0.5) });
		}
		await handleRequestLink({ email: "fan@example.test" }, fake.ctx);
		expect(links()).toBe(MAX_CODES_AN_HOUR + 1);
	});
});

describe("confirming", () => {
	it("can be tried again with the same link when saving fails", async () => {
		const fake = fakeCtx();
		await handleSubscribe(join("fan@example.test", ["competitions", "news"]), fake.ctx);
		const token = codeIn(fake.sent[0]!.text);
		const subscriptions = fake.storage.subscriptions!;
		const put = subscriptions.put.bind(subscriptions);
		subscriptions.put = async () => {
			throw new Error("D1 is overloaded");
		};
		await expect(handleVerify({ token }, fake.ctx)).rejects.toThrow("overloaded");
		subscriptions.put = put;
		expect(await handleVerify({ token }, fake.ctx)).toMatchObject({ verified: true });
		expect(subscriptions.values()).toHaveLength(2);
		await expect(handleVerify({ token }, fake.ctx)).rejects.toThrow("already used");
	});
});
