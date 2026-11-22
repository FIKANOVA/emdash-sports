// Subscribe idempotency, double opt-in, unsubscribe and the consent log,
// against the in-memory context in helpers.ts. Addresses are fictional.
import { describe, expect, it } from "vitest";
import {
	handleAccount,
	handleAccountUpdate,
	handleAdminSettings,
	handleCronTrigger,
	handleRequestLink,
	handleSubscribe,
	handleUnsubscribe,
	handleVerify,
} from "../../src/plugin";
import { codeIn, fakeCtx, fanIdOf, lastMailTo, subscribeAndConfirm } from "./helpers";

type Row = Record<string, unknown>;
type Ctx = ReturnType<typeof fakeCtx>["ctx"];

async function subscribe(ctx: Ctx, email: string, topics: string[]) {
	return handleSubscribe({ email, topics, channels: ["email"] }, ctx);
}

describe("subscribe and double opt-in", () => {
	it("adds nothing until the address confirms, and never returns the code", async () => {
		const fake = fakeCtx();
		const { ctx, sent, storage } = fake;
		const result = await subscribe(ctx, "newfan@example.test", ["events"]);
		expect(result).toEqual({ sent: true });
		expect(JSON.stringify(result)).not.toMatch(/token|code/i);
		expect(storage.subscriptions!.values()).toHaveLength(0);

		expect(sent).toHaveLength(1);
		expect(sent[0]!.subject).toBe("Confirm your subscription");
		expect(sent[0]!.text).toContain("Riverside RFC");
		const fanId = fanIdOf(fake, "newfan@example.test");
		expect((await storage.fans!.get(fanId))?.verifiedAt).toBeNull();

		const token = codeIn(sent[0]!.text);
		const verified = await handleVerify({ token }, ctx);
		expect(verified).toEqual({ verified: true, email: "newfan@example.test" });
		expect((await storage.fans!.get(fanId))?.verifiedAt).not.toBeNull();
		expect(storage.subscriptions!.values().map((r: Row) => r.topic)).toEqual(["events"]);
		expect(await storage.verification_tokens!.get(token)).toBeNull();
		const actions = storage.consent_log!.values().map((r: Row) => r.action);
		expect(actions).toEqual(["verify", "subscribe"]);
	});

	it("answers the same for a new, a pending and a confirmed address", async () => {
		const fake = fakeCtx();
		await subscribeAndConfirm(fake, "known@example.test", ["news"]);
		await subscribe(fake.ctx, "pending@example.test", ["news"]);
		const answers = [
			await subscribe(fake.ctx, "brandnew@example.test", ["news"]),
			await subscribe(fake.ctx, "pending@example.test", ["news"]),
			await subscribe(fake.ctx, "known@example.test", ["squads"]),
		];
		for (const answer of answers) expect(answer).toEqual({ sent: true });
	});

	it("a confirmed fan adding a topic must confirm it from the email", async () => {
		const fake = fakeCtx();
		await subscribeAndConfirm(fake, "returning@example.test", ["news"]);
		await subscribe(fake.ctx, "returning@example.test", ["squads"]);
		const topics = () => fake.storage.subscriptions!.values().map((r: Row) => r.topic).sort();
		expect(topics()).toEqual(["news"]);

		const mail = lastMailTo(fake.sent, "returning@example.test", "Confirm your subscription");
		await handleVerify({ token: codeIn(mail.text) }, fake.ctx);
		expect(topics()).toEqual(["news", "squads"]);
		// Already confirmed, so no second "verify" entry.
		expect(fake.storage.consent_log!.values().filter((r: Row) => r.action === "verify")).toHaveLength(1);
	});

	it("confirming twice for the same topic adds it and logs consent once", async () => {
		const fake = fakeCtx();
		await subscribeAndConfirm(fake, "fan@example.test", ["news"]);
		await subscribeAndConfirm(fake, "FAN@example.test ", ["news"]);
		expect(fake.storage.fans!.values()).toHaveLength(1);
		expect(fake.storage.subscriptions!.values()).toHaveLength(1);
		expect(fake.storage.consent_log!.values().filter((r: Row) => r.action === "subscribe")).toHaveLength(1);
	});

	it("uses the confirmUrl template when the site sets one", async () => {
		const { ctx, sent } = fakeCtx({ settings: { confirmUrl: "https://riverside.example/confirm?token={token}" } });
		await subscribe(ctx, "linked@example.test", ["news"]);
		expect(sent[0]!.text).toMatch(/https:\/\/riverside\.example\/confirm\?token=[A-Za-z0-9]+/);
		expect(sent[0]!.text).not.toMatch(/\nCode: /);
	});

	it("accepts only topics from the topics setting", async () => {
		const { ctx } = fakeCtx({ settings: { topics: "first_team, academy" } });
		await expect(subscribe(ctx, "fan@example.test", ["news"])).rejects.toThrow(/not a topic on this site/);
		await expect(subscribe(ctx, "fan@example.test", ["academy"])).resolves.toEqual({ sent: true });
	});

	it("rejects malformed input", async () => {
		const { ctx } = fakeCtx();
		await expect(handleSubscribe({ email: "not-an-address", topics: ["news"], channels: ["email"] }, ctx)).rejects.toThrow(
			/valid email/,
		);
		await expect(handleSubscribe({ email: "fan@example.test", topics: [], channels: ["email"] }, ctx)).rejects.toThrow(
			/at least one topic/,
		);
		await expect(handleSubscribe({ email: "fan@example.test", topics: ["news"], channels: ["sms"] }, ctx)).rejects.toThrow(
			/not a channel/,
		);
		await expect(handleSubscribe(null, ctx)).rejects.toThrow(/email is required/);
	});
});

describe("verification tokens", () => {
	it("rejects an expired token", async () => {
		const { ctx, sent, storage } = fakeCtx();
		await subscribe(ctx, "fan4@example.test", ["news"]);
		const token = codeIn(sent[0]!.text);
		const row = (await storage.verification_tokens!.get(token))!;
		await storage.verification_tokens!.put(token, { ...row, expiresAt: new Date(Date.now() - 1000).toISOString() });
		await expect(handleVerify({ token }, ctx)).rejects.toThrow(/expired/i);
		expect(await storage.verification_tokens!.get(token)).toBeNull();
	});

	it("rejects a token used for the wrong purpose", async () => {
		const { ctx, sent } = fakeCtx();
		await subscribe(ctx, "fan5@example.test", ["news"]);
		await expect(handleAccount({ token: codeIn(sent[0]!.text) }, ctx)).rejects.toThrow(/not valid for this action/);
	});

	it("a made-up token confirms nothing", async () => {
		const { ctx, storage } = fakeCtx();
		await subscribe(ctx, "victim@example.test", ["news"]);
		await expect(handleVerify({ token: "A".repeat(32) }, ctx)).rejects.toThrow(/not found/);
		expect(storage.fans!.values()[0]!.verifiedAt).toBeNull();
	});
});

describe("unsubscribe", () => {
	it("by email only mails a one-click code, and changes nothing until it is used", async () => {
		const fake = fakeCtx();
		const fanId = await subscribeAndConfirm(fake, "fan2@example.test", ["news", "events", "squads"]);
		expect(fake.storage.subscriptions!.values()).toHaveLength(3);

		expect(await handleUnsubscribe({ email: "fan2@example.test" }, fake.ctx)).toEqual({ sent: true });
		expect(fake.storage.subscriptions!.values()).toHaveLength(3);

		const mail = lastMailTo(fake.sent, "fan2@example.test", "Unsubscribe from club updates");
		expect(await handleUnsubscribe({ token: codeIn(mail.text) }, fake.ctx)).toEqual({ unsubscribed: true });
		expect(fake.storage.subscriptions!.values()).toHaveLength(0);
		expect(fake.storage.consent_log!.values()).toContainEqual(expect.objectContaining({ action: "global-unsubscribe", fanId }));
	});

	it("a code for one topic removes only that subscription", async () => {
		const fake = fakeCtx();
		const fanId = await subscribeAndConfirm(fake, "fan3@example.test", ["news", "events"]);
		await handleUnsubscribe({ email: "fan3@example.test", topic: "news", channel: "email" }, fake.ctx);
		const mail = lastMailTo(fake.sent, "fan3@example.test", "Unsubscribe from club updates");
		await handleUnsubscribe({ token: codeIn(mail.text) }, fake.ctx);
		const remaining = fake.storage.subscriptions!.values();
		expect(remaining).toHaveLength(1);
		expect(remaining[0]!.topic).toBe("events");
		expect(fake.storage.consent_log!.values()).toContainEqual(expect.objectContaining({ action: "unsubscribe", topic: "news", fanId }));
	});

	it("answers the same for an unknown address, and mails nobody", async () => {
		const { ctx, sent } = fakeCtx();
		expect(await handleUnsubscribe({ email: "ghost@example.test" }, ctx)).toEqual({ sent: true });
		expect(sent).toHaveLength(0);
	});

	it("rejects a forged or altered code", async () => {
		const fake = fakeCtx();
		const fanId = await subscribeAndConfirm(fake, "fan6@example.test", ["news"]);
		await handleUnsubscribe({ email: "fan6@example.test", topic: "news" }, fake.ctx);
		const code = codeIn(lastMailTo(fake.sent, "fan6@example.test", "Unsubscribe from club updates").text);
		const global = code.replace(".news.", ".-.");
		await expect(handleUnsubscribe({ token: global }, fake.ctx)).rejects.toThrow(/not valid/);
		await expect(handleUnsubscribe({ token: `u1.${fanId}.-.email.${"0".repeat(32)}` }, fake.ctx)).rejects.toThrow(/not valid/);
		expect(fake.storage.subscriptions!.values()).toHaveLength(1);
	});
});

describe("preference centre", () => {
	it("request-link answers the same for known and unknown addresses, and mails only known ones", async () => {
		const fake = fakeCtx();
		const { ctx, sent } = fake;
		await subscribeAndConfirm(fake, "known@example.test", ["news"]);
		sent.length = 0;
		expect(await handleRequestLink({ email: "unknown@example.test" }, ctx)).toEqual({ sent: true });
		expect(sent).toHaveLength(0);
		expect(await handleRequestLink({ email: "known@example.test" }, ctx)).toEqual({ sent: true });
		expect(sent).toHaveLength(1);
	});

	it("account/update adds and removes subscriptions to match the request", async () => {
		const fake = fakeCtx();
		const { ctx, sent, storage } = fake;
		await subscribeAndConfirm(fake, "prefs@example.test", ["news", "events"]);
		sent.length = 0;
		await handleRequestLink({ email: "prefs@example.test" }, ctx);
		const token = codeIn(sent[0]!.text);

		await handleAccountUpdate({ token, topics: ["events", "squads"], channels: ["email"] }, ctx);
		const topics = storage.subscriptions!.values().map((r: Row) => r.topic).sort();
		expect(topics).toEqual(["events", "squads"]);

		const account = await handleAccount({ token }, ctx);
		expect(account.subscriptions.map((s) => s.topic).sort()).toEqual(["events", "squads"]);
		expect(account.availableTopics).toContain("competitions");
	});
});

describe("cron secret", () => {
	it("cron-trigger refuses to run without a configured secret", async () => {
		const { ctx } = fakeCtx({ content: { fixtures_results: [], events: [], clubs: [] } });
		await expect(handleCronTrigger({ secret: "x".repeat(32) }, ctx)).rejects.toThrow(/cron secret/);
	});

	it("admin/settings stores the secret in the secret setting, and cron-trigger accepts it", async () => {
		const { ctx, settings } = fakeCtx({ content: { fixtures_results: [], events: [], clubs: [] } });
		await expect(handleAdminSettings({ cronSecret: "short" }, ctx)).rejects.toThrow(/at least 16/);
		await handleAdminSettings({ cronSecret: "s".repeat(32) }, ctx);
		expect(settings.get("cronSecret")).toBe("s".repeat(32));
		await expect(handleCronTrigger({ secret: "t".repeat(32) }, ctx)).rejects.toThrow(/cron secret/);
		await expect(handleCronTrigger({ secret: "s".repeat(32) }, ctx)).resolves.toMatchObject({ remindersSent: 0 });
	});

	it("still accepts a 0.1.x secret stored in KV", async () => {
		const { ctx } = fakeCtx({
			content: { fixtures_results: [], events: [], clubs: [] },
			kv: { "settings:matchdayCronSecret": "k".repeat(32) },
		});
		await expect(handleCronTrigger({ secret: "k".repeat(32) }, ctx)).resolves.toMatchObject({ remindersSent: 0 });
	});
});
