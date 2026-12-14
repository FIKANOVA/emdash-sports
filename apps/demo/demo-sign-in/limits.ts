// limits.ts: what guard.ts decides for a request made as the demo account,
// kept free of Astro and database imports so it can be unit tested.
//
// In order: a session without the sign-in route's marker is signed out;
// blocked routes are refused (core.ts isBlockedForDemo); uploads must be
// small images; and each visitor (session) and the account as a whole may
// only create so many drafts and uploads before the nightly reset.

import { hasValidMarker, isBlockedForDemo } from "./core";

/** Image types the demo account may upload. No SVG (it can carry script), no PDF, audio or video. */
export const DEMO_UPLOAD_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const DEMO_UPLOAD_EXTENSIONS = /\.(?:jpe?g|png|webp|gif|avif)$/i;
/** Largest file the demo account may upload. */
export const DEMO_MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
/** Room for multipart boundaries and the other form fields around the file. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/** Per visitor: one signed-in session. */
export const SESSION_CREATE_CAP = 20;
export const SESSION_UPLOAD_CAP = 10;
/** For the shared account until the nightly reset removes it. */
export const ACCOUNT_CREATE_CAP = 200;
export const ACCOUNT_UPLOAD_CAP = 50;

export const SESSION_CREATES_KEY = "demoCreates";
export const SESSION_UPLOADS_KEY = "demoUploads";

export type DemoAction = "create" | "upload";

const CONTENT_CREATE = /^\/_emdash\/api\/content\/[^/]+\/?$/;
const CONTENT_DUPLICATE = /^\/_emdash\/api\/content\/[^/]+\/[^/]+\/duplicate\/?$/;
const MEDIA_UPLOAD = /^\/_emdash\/api\/media\/?$/;
const MEDIA_UPLOAD_URL = /^\/_emdash\/api\/media\/upload-url\/?$/;
const MEDIA_UPLOAD_BYTES = /^\/_emdash\/api\/media\/[^/]+\/upload\/?$/;

/** Requests that add an entry or a media item, which the caps count. */
export function demoAction(pathname: string, method: string): DemoAction | null {
	if (method !== "POST") return null;
	const path = pathname.toLowerCase();
	if (CONTENT_CREATE.test(path) || CONTENT_DUPLICATE.test(path)) return "create";
	if (MEDIA_UPLOAD.test(path) || MEDIA_UPLOAD_URL.test(path)) return "upload";
	return null;
}

function mimeOf(value: string | null | undefined): string {
	return (value ?? "").split(";")[0]!.trim().toLowerCase();
}

function declaredLength(request: Request): number | null {
	const raw = request.headers.get("Content-Length");
	if (raw === null || !/^\d+$/.test(raw.trim())) return null;
	return Number(raw);
}

const TOO_BIG = `Demo uploads must be at most ${DEMO_MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`;
const WRONG_TYPE = "The demo accepts JPEG, PNG, WebP, GIF or AVIF images only.";

/**
 * Check an upload made as the demo account, on each of EmDash's upload
 * paths: the direct multipart upload (POST /media), the presigned flow
 * (POST /media/upload-url declares type and size; PUT /media/:id/upload
 * must then match them, which EmDash enforces, and is checked again here).
 * A body without a Content-Length is refused, so a chunked body cannot
 * skip the size check. Returns a message, or null when allowed.
 */
export async function checkDemoUpload(pathname: string, method: string, request: Request): Promise<string | null> {
	const path = pathname.toLowerCase();
	if (method === "POST" && MEDIA_UPLOAD.test(path)) {
		const length = declaredLength(request);
		if (length === null) return "Send uploads with a Content-Length.";
		if (length > DEMO_MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES) return TOO_BIG;
		let file: FormDataEntryValue | null = null;
		try {
			file = (await request.clone().formData()).get("file");
		} catch {
			return "The upload could not be read.";
		}
		if (!file || typeof file === "string") return "The upload has no file.";
		if (file.size > DEMO_MAX_UPLOAD_BYTES) return TOO_BIG;
		if (!DEMO_UPLOAD_TYPES.has(mimeOf(file.type)) || !DEMO_UPLOAD_EXTENSIONS.test(file.name)) return WRONG_TYPE;
		return null;
	}
	if (method === "POST" && MEDIA_UPLOAD_URL.test(path)) {
		let body: { contentType?: unknown; size?: unknown; filename?: unknown } = {};
		try {
			body = (await request.clone().json()) as typeof body;
		} catch {
			return "The upload request could not be read.";
		}
		if (typeof body.size !== "number" || !Number.isFinite(body.size) || body.size > DEMO_MAX_UPLOAD_BYTES) return TOO_BIG;
		if (typeof body.contentType !== "string" || !DEMO_UPLOAD_TYPES.has(mimeOf(body.contentType))) return WRONG_TYPE;
		if (typeof body.filename === "string" && !DEMO_UPLOAD_EXTENSIONS.test(body.filename)) return WRONG_TYPE;
		return null;
	}
	if (MEDIA_UPLOAD_BYTES.test(path) && method !== "GET" && method !== "HEAD") {
		const length = declaredLength(request);
		if (length === null) return "Send uploads with a Content-Length.";
		if (length > DEMO_MAX_UPLOAD_BYTES) return TOO_BIG;
		if (!DEMO_UPLOAD_TYPES.has(mimeOf(request.headers.get("Content-Type")))) return WRONG_TYPE;
		return null;
	}
	return null;
}

export type GuardDecision =
	| { kind: "next"; count?: DemoAction }
	| { kind: "sign-out" }
	| { kind: "refuse"; status: number; code: string; message: string };

export interface GuardInput {
	pathname: string;
	method: string;
	request: Request;
	marker: unknown;
	now: number;
	/** This visitor's counts, from the session. */
	sessionCounts: { create: number; upload: number };
	/** The account's counts, from the database (only called when needed). */
	accountCount: (action: DemoAction) => Promise<number>;
}

/** Decide a request made while signed in as the demo account. */
export async function decideDemoRequest(input: GuardInput): Promise<GuardDecision> {
	if (!hasValidMarker(input.marker, input.now)) return { kind: "sign-out" };
	const method = input.method.toUpperCase();
	if (isBlockedForDemo(input.pathname)) {
		return { kind: "refuse", status: 403, code: "FORBIDDEN", message: "Not available to the shared demo account." };
	}
	const upload = await checkDemoUpload(input.pathname, method, input.request);
	if (upload) return { kind: "refuse", status: 422, code: "DEMO_UPLOAD_REFUSED", message: upload };

	const action = demoAction(input.pathname, method);
	if (!action) return { kind: "next" };
	const [sessionCap, accountCap, noun] =
		action === "create"
			? [SESSION_CREATE_CAP, ACCOUNT_CREATE_CAP, "drafts"]
			: [SESSION_UPLOAD_CAP, ACCOUNT_UPLOAD_CAP, "uploads"];
	if (input.sessionCounts[action] >= sessionCap) {
		return {
			kind: "refuse",
			status: 429,
			code: "DEMO_LIMIT",
			message: `You have reached the demo's limit of ${sessionCap} ${noun} per visit. Everything resets at 03:00 UTC.`,
		};
	}
	let used: number;
	try {
		used = await input.accountCount(action);
	} catch {
		return { kind: "refuse", status: 503, code: "DEMO_LIMIT", message: "The demo cannot check its limits right now." };
	}
	if (used >= accountCap) {
		return {
			kind: "refuse",
			status: 429,
			code: "DEMO_LIMIT",
			message: `The demo has reached today's limit of ${accountCap} ${noun}. Everything resets at 03:00 UTC.`,
		};
	}
	return { kind: "next", count: action };
}

