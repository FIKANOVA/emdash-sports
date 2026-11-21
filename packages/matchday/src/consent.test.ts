// consent.test.ts -- subscribe idempotency, double opt-in, and
// global/per-topic unsubscribe. Plain node:test against the in-memory
// fake PluginContext in test-support.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeCtx } from "./test-support";
import { handleSubscribe, handleUnsubscribe, handleVerify } from "./plugin";

test("subscribing twice to the same (topic, channel) is idempotent", async () => {
	const { ctx } = fakeCtx();
	const first = await handleSubscribe(
		{ email: "fan@example.com", topics: ["news"], channels: ["email"] },
		ctx,
	);
	const second = await handleSubscribe(
		{ email: "fan@example.com", topics: ["news"], channels: ["email"] },
		ctx,
	);

	assert.equal(first.fanId, second.fanId);
	const subs = (ctx.storage as any).subscriptions._rows;
	const rowsForFan = Array.from(subs.values()).filter((r: any) => r.fanId === first.fanId);
	assert.equal(rowsForFan.length, 1, "no duplicate subscription row");

	// Consent log should only have ONE "subscribe" entry (not two) --
	// re-subscribing to something already subscribed is a no-op, not a
	// new consent event.
	const logRows = Array.from((ctx.storage as any).consent_log._rows.values());
	const subscribeEvents = logRows.filter((r: any) => r.action === "subscribe");
	assert.equal(subscribeEvents.length, 1);
});

test("double opt-in: unverified subscribe -> verify token -> fan becomes verified", async () => {
	const { ctx } = fakeCtx();
	const result = await handleSubscribe(
		{ email: "newfan@example.com", topics: ["events"], channels: ["email"] },
		ctx,
	);
	assert.equal(result.verified, false);
	assert.ok("verificationToken" in result && result.verificationToken);

	const fanBefore = await (ctx.storage as any).fans.get(result.fanId);
	assert.equal(fanBefore.verifiedAt, null);

	const verifyResult = await handleVerify({ token: (result as any).verificationToken }, ctx);
	assert.equal(verifyResult.verified, true);
	assert.equal(verifyResult.email, "newfan@example.com");

	const fanAfter = await (ctx.storage as any).fans.get(result.fanId);
	assert.notEqual(fanAfter.verifiedAt, null);

	// Token is single-use -- deleted after verification.
	const tokenRow = await (ctx.storage as any).verification_tokens.get((result as any).verificationToken);
	assert.equal(tokenRow, null);

	// A verify consent-log row was appended.
	const logRows = Array.from((ctx.storage as any).consent_log._rows.values());
	assert.ok(logRows.some((r: any) => r.action === "verify" && r.fanId === result.fanId));
});

test("already-verified fan subscribing again does not require re-verification", async () => {
	const { ctx } = fakeCtx();
	const first = await handleSubscribe(
		{ email: "returning@example.com", topics: ["news"], channels: ["email"] },
		ctx,
	);
	await handleVerify({ token: (first as any).verificationToken }, ctx);

	const second = await handleSubscribe(
		{ email: "returning@example.com", topics: ["squads"], channels: ["email"] },
		ctx,
	);
	assert.equal(second.verified, true);
	assert.equal("verificationToken" in second, false);
});

test("global unsubscribe removes every email-channel subscription for that fan", async () => {
	const { ctx } = fakeCtx();
	const sub = await handleSubscribe(
		{ email: "fan2@example.com", topics: ["news", "events", "squads"], channels: ["email"] },
		ctx,
	);
	await handleVerify({ token: (sub as any).verificationToken }, ctx);

	const before = Array.from((ctx.storage as any).subscriptions._rows.values()).filter(
		(r: any) => r.fanId === sub.fanId,
	);
	assert.equal(before.length, 3);

	const result = await handleUnsubscribe({ email: "fan2@example.com" }, ctx);
	assert.equal(result.unsubscribed, true);

	const after = Array.from((ctx.storage as any).subscriptions._rows.values()).filter(
		(r: any) => r.fanId === sub.fanId,
	);
	assert.equal(after.length, 0);

	const logRows = Array.from((ctx.storage as any).consent_log._rows.values());
	assert.ok(logRows.some((r: any) => r.action === "global-unsubscribe" && r.fanId === sub.fanId));
});

test("per-topic unsubscribe removes only that one", async () => {
	const { ctx } = fakeCtx();
	const sub = await handleSubscribe(
		{ email: "fan3@example.com", topics: ["news", "events"], channels: ["email"] },
		ctx,
	);
	await handleVerify({ token: (sub as any).verificationToken }, ctx);

	await handleUnsubscribe({ email: "fan3@example.com", topic: "news", channel: "email" }, ctx);

	const remaining = Array.from((ctx.storage as any).subscriptions._rows.values()).filter(
		(r: any) => r.fanId === sub.fanId,
	);
	assert.equal(remaining.length, 1);
	assert.equal((remaining[0] as any).topic, "events");

	const logRows = Array.from((ctx.storage as any).consent_log._rows.values());
	assert.ok(
		logRows.some((r: any) => r.action === "unsubscribe" && r.fanId === sub.fanId && r.topic === "news"),
	);
});

test("token expiry is enforced: an expired verify token is rejected", async () => {
	const { ctx } = fakeCtx();
	const sub = await handleSubscribe(
		{ email: "fan4@example.com", topics: ["news"], channels: ["email"] },
		ctx,
	);
	const token = (sub as any).verificationToken as string;

	// Force the token to already be expired.
	const tokenStore = (ctx.storage as any).verification_tokens;
	const row = await tokenStore.get(token);
	await tokenStore.put(token, { ...row, expiresAt: new Date(Date.now() - 1000).toISOString() });

	await assert.rejects(() => handleVerify({ token }, ctx), /expired/i);
});

test("unsubscribe for an unknown email does not leak existence (still returns unsubscribed: true)", async () => {
	const { ctx } = fakeCtx();
	const result = await handleUnsubscribe({ email: "ghost@example.com" }, ctx);
	assert.equal(result.unsubscribed, true);
});
