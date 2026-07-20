// tokens.test.ts -- HMAC sign/verify round-trip + tamper rejection, plain
// node:test, same convention as dashcommerce's tickets/scan.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { expiryFromNow, generateToken, isExpired, signPayload, verifyPayload } from "./tokens";

test("generateToken: produces distinct, fixed-length tokens", () => {
	const a = generateToken(32);
	const b = generateToken(32);
	assert.equal(a.length, 32);
	assert.equal(b.length, 32);
	assert.notEqual(a, b);
});

test("signPayload/verifyPayload: round-trips correctly", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const verified = await verifyPayload(signed, secret);
	assert.equal(verified, "hello-world");
});

test("verifyPayload: rejects a tampered payload", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const tampered = signed.replace("hello-world", "hello-mallory");
	const verified = await verifyPayload(tampered, secret);
	assert.equal(verified, null);
});

test("verifyPayload: rejects a tampered signature", async () => {
	const secret = "test-secret";
	const signed = await signPayload("hello-world", secret);
	const idx = signed.lastIndexOf(".");
	const tampered = `${signed.slice(0, idx)}.${"0".repeat(64)}`;
	const verified = await verifyPayload(tampered, secret);
	assert.equal(verified, null);
});

test("verifyPayload: rejects wrong secret", async () => {
	const signed = await signPayload("hello-world", "secret-a");
	const verified = await verifyPayload(signed, "secret-b");
	assert.equal(verified, null);
});

test("isExpired: enforces expiry", () => {
	const past = new Date(Date.now() - 1000).toISOString();
	const future = new Date(Date.now() + 1000 * 60).toISOString();
	assert.equal(isExpired(past), true);
	assert.equal(isExpired(future), false);
});

test("expiryFromNow: produces a timestamp N hours ahead", () => {
	const now = Date.now();
	const expiry = expiryFromNow(24, now);
	const expected = now + 24 * 60 * 60 * 1000;
	assert.equal(Date.parse(expiry), expected);
});
