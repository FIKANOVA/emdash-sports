// What the club template's sign-up pages rely on: the `signup` route, the
// links in emails, an honest answer when email is down, and the hourly limit.
import { describe, expect, it } from "vitest";
import { handleRequestLink, handleSignup, handleSubscribe, handleUnsubscribe, handleVerify, MAX_CODES_AN_HOUR } from "../../src/plugin";
import { runReminderSweep } from "../../src/reminders";
import { codeIn, fakeCtx, hoursFromNow, reminders, row, subscribeAndConfirm } from "./helpers";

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

		expect(await runReminderSweep(fake.ctx)).toBe(1);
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
