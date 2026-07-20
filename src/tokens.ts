/**
 * Verification / magic-link tokens.
 *
 * The actual persisted "token" is a random opaque string used as the
 * `verification_tokens` row id (per emdash-plugin.jsonc) — a fan can't
 * forge one because it's never derived from guessable input, and
 * looking it up is a direct storage `get(id)`.
 *
 * We additionally HMAC-sign the token value itself (Web Crypto only —
 * this plugin is sandboxed and must be Node-`crypto`-free, per
 * dashcommerce's `stripe/webhook-verify.ts`) so a token handed back to
 * a caller carries tamper-evidence independent of the storage lookup.
 * In practice the storage lookup alone is sufficient (an attacker
 * cannot enumerate random 128-bit tokens), but signing costs nothing
 * and gives us a reusable primitive + a round-trip that's easy to
 * unit-test in isolation from storage.
 */

// Alphabet excludes visually-ambiguous characters (0/O, 1/I/L) — same
// convention as dashcommerce's `tickets/reference.ts`, useful here too
// since a verification token may end up copy-typed from an email on a
// phone screen if a mail client mangles the link.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** Generates a random, URL-safe opaque token string (used as the
 * `verification_tokens` row id). Not itself signed — see `signToken`/
 * `verifyToken` below for the separate HMAC round-trip primitive. */
export function generateToken(length = 32): string {
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	let out = "";
	for (let i = 0; i < bytes.length; i += 1) {
		out += ALPHABET[bytes[i]! % ALPHABET.length];
	}
	return out;
}

function bytesToHex(bytes: Uint8Array): string {
	let out = "";
	for (const b of bytes) out += b.toString(16).padStart(2, "0");
	return out;
}

function hexToBytes(hex: string): Uint8Array {
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i += 1) {
		bytes[i] = Number.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) {
		diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
	}
	return diff === 0;
}

async function hmacSha256Hex(secret: string, data: string): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	return bytesToHex(new Uint8Array(sig));
}

/** Signs an arbitrary string payload with HMAC-SHA256 (hex-encoded),
 * returning `${payload}.${signatureHex}`. */
export async function signPayload(payload: string, secret: string): Promise<string> {
	const sig = await hmacSha256Hex(secret, payload);
	return `${payload}.${sig}`;
}

/** Verifies a `${payload}.${signatureHex}` string produced by
 * `signPayload`. Returns the original payload on success, or `null` if
 * the signature is missing/tampered. Constant-time comparison, same
 * technique as `webhook-verify.ts#verifyStripeSignature`. */
export async function verifyPayload(signed: string, secret: string): Promise<string | null> {
	const idx = signed.lastIndexOf(".");
	if (idx === -1) return null;
	const payload = signed.slice(0, idx);
	const providedHex = signed.slice(idx + 1);
	if (!payload || !providedHex) return null;
	const expectedHex = await hmacSha256Hex(secret, payload);
	let provided: Uint8Array;
	let expected: Uint8Array;
	try {
		provided = hexToBytes(providedHex);
		expected = hexToBytes(expectedHex);
	} catch {
		return null;
	}
	if (!constantTimeEqual(provided, expected)) return null;
	return payload;
}

export function isExpired(expiresAt: string, now: number = Date.now()): boolean {
	const t = Date.parse(expiresAt);
	if (!Number.isFinite(t)) return true;
	return now >= t;
}

export function expiryFromNow(hoursFromNow: number, now: number = Date.now()): string {
	return new Date(now + hoursFromNow * 60 * 60 * 1000).toISOString();
}
