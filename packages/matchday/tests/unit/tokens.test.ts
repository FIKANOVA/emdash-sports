// Tokens: random ids, HMAC sign and verify round trip, tamper rejection and expiry.
import { expect, test } from "vitest";
import { expiryFromNow, generateToken, isExpired, signPayload, verifyPayload } from "../../src/tokens";

test("generateToken: produces distinct, fixed-length tokens", () => {
	const a = generateToken(32);
	const b = generateToken(32);
	expect(a.length).toBe(32);
	expect(b.length).toBe(32);
	expect(a).not.toBe(b);
});

test("signPayload/verifyPayload: round-trips correctly", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const verified = await verifyPayload(signed, secret);
	expect(verified).toBe("hello-world");
});

test("verifyPayload: rejects a tampered payload", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const tampered = signed.replace("hello-world", "hello-mallory");
	const verified = await verifyPayload(tampered, secret);
	expect(verified).toBe(null);
});

test("verifyPayload: rejects a tampered signature", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const idx = signed.lastIndexOf(".");
	const tampered = `${signed.slice(0, idx)}.${"0".repeat(64)}`;
	const verified = await verifyPayload(tampered, secret);
	expect(verified).toBe(null);
});

test("verifyPayload: rejects wrong secret", async () => {
	const signed = await signPayload("hello-world", "secret-a");
	const verified = await verifyPayload(signed, "secret-b");
	expect(verified).toBe(null);
});

test("isExpired: enforces expiry", () => {
	const past = new Date(Date.now() - 1000).toISOString();
	const future = new Date(Date.now() + 1000 * 60).toISOString();
	expect(isExpired(past)).toBe(true);
	expect(isExpired(future)).toBe(false);
});

test("expiryFromNow: produces a timestamp N hours ahead", () => {
	const now = Date.now();
	const expiry = expiryFromNow(24, now);
	const expected = now + 24 * 60 * 60 * 1000;
	expect(Date.parse(expiry)).toBe(expected);
});

test("unsubscribe codes: round trip, and reject tampering or another secret", async () => {
	const { readUnsubscribe, signUnsubscribe } = await import("../../src/unsubscribe");
	const secret = "s".repeat(48);
	const code = await signUnsubscribe({ fanId: "fanABC", topic: "news", channel: "email" }, secret);
	expect(code.length).toBeLessThanOrEqual(128);
	expect(await readUnsubscribe(code, secret)).toEqual({ fanId: "fanABC", topic: "news", channel: "email" });
	const all = await signUnsubscribe({ fanId: "fan.with.dots", topic: null, channel: "email" }, secret);
	expect(await readUnsubscribe(all, secret)).toEqual({ fanId: "fan.with.dots", topic: null, channel: "email" });
	expect(await readUnsubscribe(code.replace("fanABC", "fanXYZ"), secret)).toBeNull();
	expect(await readUnsubscribe(code, "t".repeat(48))).toBeNull();
	expect(await readUnsubscribe("u1.fanABC.news.email", secret)).toBeNull();
	expect(await readUnsubscribe("not-a-code", secret)).toBeNull();
});
