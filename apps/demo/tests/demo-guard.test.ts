// Tests for what guard.ts enforces for the demo account (demo-sign-in/
// limits.ts and core.ts), the request-body and rate-limit helpers, and the
// nightly account clean-up (cleanup.ts).

import { describe, expect, it } from "vitest";

import { removeDemoVisitors, type VisitorStore } from "../demo-sign-in/cleanup";
import { CONTRIBUTOR, DEMO_EMAIL, hasValidMarker, rateLimitKey, readLimited, SESSION_TTL_SECONDS } from "../demo-sign-in/core";
import {
	ACCOUNT_CREATE_CAP,
	ACCOUNT_UPLOAD_CAP,
	checkDemoUpload,
	decideDemoRequest,
	DEMO_MAX_UPLOAD_BYTES,
	demoAction,
	type GuardInput,
	SESSION_CREATE_CAP,
	SESSION_UPLOAD_CAP,
} from "../demo-sign-in/limits";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const BASE = "https://matchsheet.templates.fikanova.com";

function input(overrides: Partial<GuardInput> & { path?: string; init?: RequestInit } = {}): GuardInput {
	const path = overrides.path ?? "/_emdash/api/content/news/abc";
	const init = overrides.init ?? { method: "GET" };
	return {
		pathname: path,
		method: init.method ?? "GET",
		request: new Request(`${BASE}${path}`, init),
		marker: NOW - 60_000,
		now: NOW,
		sessionCounts: { create: 0, upload: 0 },
		accountCount: async () => 0,
		...overrides,
	};
}

function multipart(file: File): Request {
	const form = new FormData();
	form.set("file", file);
	return new Request(`${BASE}/_emdash/api/media`, { method: "POST", body: form });
}

/** Build a multipart request with a Content-Length, as a browser sends it. */
async function upload(name: string, type: string, bytes: number): Promise<Request> {
	const raw = multipart(new File([new Uint8Array(bytes)], name, { type }));
	const body = await raw.arrayBuffer();
	return new Request(raw.url, {
		method: "POST",
		body,
		headers: { "Content-Type": raw.headers.get("Content-Type")!, "Content-Length": String(body.byteLength) },
	});
}

describe("session marker", () => {
	it("accepts a marker set within the session lifetime", () => {
		expect(hasValidMarker(NOW - 1000, NOW)).toBe(true);
	});

	it.each([
		["missing", undefined],
		["not a number", "1"],
		["expired", NOW - SESSION_TTL_SECONDS * 1000],
		["in the future", NOW + 60_000],
	])("rejects a %s marker", (_label, value) => {
		expect(hasValidMarker(value, NOW)).toBe(false);
	});

	it("signs out a demo session without the marker (a handover or magic link session)", async () => {
		expect(await decideDemoRequest(input({ marker: undefined }))).toEqual({ kind: "sign-out" });
	});

	it("signs out a demo session whose marker has expired", async () => {
		const decision = await decideDemoRequest(input({ marker: NOW - SESSION_TTL_SECONDS * 1000 - 1 }));
		expect(decision.kind).toBe("sign-out");
	});

	it("lets a marked session through", async () => {
		expect(await decideDemoRequest(input())).toEqual({ kind: "next" });
	});
});

describe("blocked routes", () => {
	it.each([
		["handover", "/_emdash/api/auth/handover", "POST"],
		["editorial threads", "/_emdash/api/content/news/abc/threads", "POST"],
		["thread comments", "/_emdash/api/content/news/abc/threads/t1/comments", "POST"],
		["mentionable people", "/_emdash/api/content/news/abc/threads/mentionable", "GET"],
		["public comments", "/_emdash/api/comments/news/abc", "POST"],
		["media replace", "/_emdash/api/media/abc/replace", "PUT"],
	])("refuses %s with 403", async (_label, path, method) => {
		const decision = await decideDemoRequest(input({ path, init: { method } }));
		expect(decision).toMatchObject({ kind: "refuse", status: 403 });
	});
});

describe("caps", () => {
	it("counts creates and uploads", () => {
		expect(demoAction("/_emdash/api/content/news", "POST")).toBe("create");
		expect(demoAction("/_emdash/api/content/news/abc/duplicate", "POST")).toBe("create");
		expect(demoAction("/_emdash/api/media", "POST")).toBe("upload");
		expect(demoAction("/_emdash/api/media/upload-url", "POST")).toBe("upload");
		expect(demoAction("/_emdash/api/content/news/abc", "PUT")).toBeNull();
		expect(demoAction("/_emdash/api/content/news", "GET")).toBeNull();
	});

	it("allows a create under both caps and asks the caller to count it", async () => {
		const decision = await decideDemoRequest(input({ path: "/_emdash/api/content/news", init: { method: "POST", body: "{}" } }));
		expect(decision).toEqual({ kind: "next", count: "create" });
	});

	it("refuses with 429 at the per-visitor cap", async () => {
		const decision = await decideDemoRequest(
			input({
				path: "/_emdash/api/content/news",
				init: { method: "POST", body: "{}" },
				sessionCounts: { create: SESSION_CREATE_CAP, upload: 0 },
			}),
		);
		expect(decision).toMatchObject({ kind: "refuse", status: 429 });
		if (decision.kind === "refuse") expect(decision.message).toContain(`${SESSION_CREATE_CAP} drafts`);
	});

	it("refuses with 429 at the account-wide cap", async () => {
		const decision = await decideDemoRequest(
			input({
				path: "/_emdash/api/content/events",
				init: { method: "POST", body: "{}" },
				accountCount: async (action) => (action === "create" ? ACCOUNT_CREATE_CAP : 0),
			}),
		);
		expect(decision).toMatchObject({ kind: "refuse", status: 429 });
	});

	it("caps uploads per visitor and per account", async () => {
		const req = await upload("a.png", "image/png", 10);
		const perVisit = await decideDemoRequest(
			input({ path: "/_emdash/api/media", request: req, method: "POST", sessionCounts: { create: 0, upload: SESSION_UPLOAD_CAP } }),
		);
		expect(perVisit).toMatchObject({ kind: "refuse", status: 429 });
		const perAccount = await decideDemoRequest(
			input({ path: "/_emdash/api/media", request: await upload("a.png", "image/png", 10), method: "POST", accountCount: async () => ACCOUNT_UPLOAD_CAP }),
		);
		expect(perAccount).toMatchObject({ kind: "refuse", status: 429 });
	});

	it("fails closed when the account count cannot be read", async () => {
		const decision = await decideDemoRequest(
			input({
				path: "/_emdash/api/content/news",
				init: { method: "POST", body: "{}" },
				accountCount: async () => {
					throw new Error("D1 down");
				},
			}),
		);
		expect(decision).toMatchObject({ kind: "refuse", status: 503 });
	});
});

describe("uploads", () => {
	it("accepts a small PNG through the direct upload", async () => {
		expect(await checkDemoUpload("/_emdash/api/media", "POST", await upload("goal.png", "image/png", 1000))).toBeNull();
	});

	it.each([
		["a PDF", "match.pdf", "application/pdf"],
		["a video", "clip.mp4", "video/mp4"],
		["audio", "chant.mp3", "audio/mpeg"],
		["an SVG", "crest.svg", "image/svg+xml"],
		["an image type with a non-image name", "match.pdf", "image/png"],
	])("refuses %s through the direct upload", async (_label, name, type) => {
		expect(await checkDemoUpload("/_emdash/api/media", "POST", await upload(name, type, 100))).not.toBeNull();
	});

	it("refuses a direct upload over the size cap", async () => {
		const big = await upload("big.png", "image/png", DEMO_MAX_UPLOAD_BYTES + 1);
		expect(await checkDemoUpload("/_emdash/api/media", "POST", big)).toContain("MB");
	});

	it("refuses a direct upload with no Content-Length (chunked)", async () => {
		expect(await checkDemoUpload("/_emdash/api/media", "POST", multipart(new File(["x"], "a.png", { type: "image/png" })))).not.toBeNull();
	});

	it("checks type and size on the presigned path", async () => {
		const ask = (body: unknown) =>
			checkDemoUpload(
				"/_emdash/api/media/upload-url",
				"POST",
				new Request(`${BASE}/_emdash/api/media/upload-url`, { method: "POST", body: JSON.stringify(body) }),
			);
		expect(await ask({ filename: "a.jpg", contentType: "image/jpeg", size: 1000 })).toBeNull();
		expect(await ask({ filename: "a.pdf", contentType: "application/pdf", size: 1000 })).not.toBeNull();
		expect(await ask({ filename: "a.jpg", contentType: "image/jpeg", size: DEMO_MAX_UPLOAD_BYTES + 1 })).not.toBeNull();
		expect(await ask({ filename: "a.jpg", contentType: "image/jpeg" })).not.toBeNull();
		expect(await ask({ filename: "a.mp4", contentType: "image/jpeg", size: 10 })).not.toBeNull();
	});

	it("checks the bytes sent to a presigned upload", async () => {
		const put = (headers: Record<string, string>) =>
			checkDemoUpload("/_emdash/api/media/abc/upload", "PUT", new Request(`${BASE}/_emdash/api/media/abc/upload`, { method: "PUT", headers }));
		expect(await put({ "Content-Type": "image/webp", "Content-Length": "500" })).toBeNull();
		expect(await put({ "Content-Type": "video/mp4", "Content-Length": "500" })).not.toBeNull();
		expect(await put({ "Content-Type": "image/webp", "Content-Length": String(DEMO_MAX_UPLOAD_BYTES + 1) })).not.toBeNull();
		expect(await put({ "Content-Type": "image/webp" })).not.toBeNull();
	});

	it("refuses a bad upload in the guard with 422 before counting it", async () => {
		const decision = await decideDemoRequest(
			input({ path: "/_emdash/api/media", method: "POST", request: await upload("a.pdf", "application/pdf", 10) }),
		);
		expect(decision).toMatchObject({ kind: "refuse", status: 422 });
	});
});

describe("request body reader", () => {
	function chunked(parts: string[]): Request {
		const encoder = new TextEncoder();
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				for (const part of parts) controller.enqueue(encoder.encode(part));
				controller.close();
			},
		});
		return new Request(`${BASE}/x`, { method: "POST", body: stream, duplex: "half" } as RequestInit);
	}

	it("reads a small body", async () => {
		expect(await readLimited(chunked(['{"token":', '"abc"}']), 100)).toBe('{"token":"abc"}');
	});

	it("stops a chunked body past the cap, with no Content-Length", async () => {
		expect(await readLimited(chunked(["x".repeat(60), "x".repeat(60)]), 100)).toBeNull();
	});

	it("refuses a declared length over the cap without reading", async () => {
		const request = new Request(`${BASE}/x`, { method: "POST", body: "x", headers: { "Content-Length": "5000" } });
		expect(await readLimited(request, 100)).toBeNull();
	});
});

describe("rate-limit key", () => {
	it("keys IPv4 by address", () => {
		expect(rateLimitKey("203.0.113.7")).toBe("demo-sign-in:203.0.113.7");
		expect(rateLimitKey(null)).toBe("demo-sign-in:unknown");
	});

	it("keys IPv6 by its /64", () => {
		const a = rateLimitKey("2001:db8:abcd:12:1:2:3:4");
		expect(a).toBe("demo-sign-in:2001:db8:abcd:12::/64");
		expect(rateLimitKey("2001:0db8:abcd:0012:ffff::1")).toBe(a);
		expect(rateLimitKey("2001:db8:abcd:13::1")).not.toBe(a);
		expect(rateLimitKey("2001:db8::1")).toBe("demo-sign-in:2001:db8:0:0::/64");
	});
});

describe("nightly clean-up", () => {
	function fakeStore(options: {
		users?: Array<{ id: string; email: string; role: number }>;
		leftovers?: string[];
		content?: Record<string, string[]>;
		media?: Record<string, string[]>;
	}) {
		const log: string[] = [];
		const leftovers = new Set(options.leftovers ?? []);
		const store: VisitorStore = {
			listDemoUsers: async () => options.users ?? [],
			listLeftovers: async () => [...leftovers],
			addLeftover: async (id) => {
				log.push(`record ${id}`);
				leftovers.add(id);
			},
			removeLeftover: async (id) => {
				log.push(`clear ${id}`);
				leftovers.delete(id);
			},
			disableUser: async (id) => {
				log.push(`disable ${id}`);
			},
			deleteDiscussions: async (id) => {
				log.push(`discussions ${id}`);
				return 2;
			},
			listContentBy: async (collection, id) => (collection === "news" ? (options.content?.[id] ?? []) : []),
			listMediaBy: async (id) => options.media?.[id] ?? [],
			deleteUser: async (id) => {
				log.push(`delete ${id}`);
			},
		};
		return { store, log, leftovers };
	}

	function fakeRuntime(failMedia?: string) {
		const log: string[] = [];
		return {
			log,
			runtime: {
				handleMediaDelete: async (id: string) => {
					log.push(`media ${id}`);
					return id === failMedia ? { success: false, error: { message: "locked" } } : { success: true };
				},
				handleContentDelete: async (collection: string, id: string) => {
					log.push(`trash ${collection}/${id}`);
					return { success: true };
				},
				handleContentPermanentDelete: async (collection: string, id: string) => {
					log.push(`purge ${collection}/${id}`);
					return { success: true };
				},
				handlePluginApiRoute: async (_p: string, _m: string, path: string, request: Request) => {
					log.push(`${path} ${JSON.stringify(await request.json())}`);
					return { success: true };
				},
			},
		};
	}

	const demo = { id: "demo-1", email: DEMO_EMAIL, role: CONTRIBUTOR };

	it("records and disables the account before removing anything it made, then deletes it", async () => {
		const { store, log, leftovers } = fakeStore({ users: [demo], content: { "demo-1": ["n1"] }, media: { "demo-1": ["m1"] } });
		const { runtime, log: runtimeLog } = fakeRuntime();
		const report = await removeDemoVisitors(store, runtime);
		expect(report).toEqual({ users: 1, content: 1, media: 1, discussions: 2, errors: [] });
		expect(log).toEqual(["record demo-1", "disable demo-1", "discussions demo-1", "delete demo-1", "clear demo-1"]);
		expect(runtimeLog).toEqual([
			"trash news/n1",
			"purge news/n1",
			"media m1",
			'assignments/delete {"userId":"demo-1","groupId":"demo-visitors"}',
		]);
		expect(leftovers.size).toBe(0);
	});

	it("still deletes the account when an upload cannot be removed, and keeps its id for the next reset", async () => {
		const { store, log, leftovers } = fakeStore({ users: [demo], media: { "demo-1": ["m1", "m2"] } });
		const { runtime } = fakeRuntime("m1");
		const report = await removeDemoVisitors(store, runtime);
		expect(log).toContain("disable demo-1");
		expect(log).toContain("delete demo-1");
		expect(report.users).toBe(1);
		expect(report.media).toBe(1);
		expect(report.errors[0]).toContain("media/m1");
		expect([...leftovers]).toEqual(["demo-1"]);
	});

	it("finishes a previous night's leftovers by recorded id", async () => {
		const { store, log, leftovers } = fakeStore({ leftovers: ["old-demo"], media: { "old-demo": ["m9"] } });
		const { runtime, log: runtimeLog } = fakeRuntime();
		const report = await removeDemoVisitors(store, runtime);
		expect(runtimeLog).toContain("media m9");
		expect(log).not.toContain("delete old-demo");
		expect(report.media).toBe(1);
		expect(leftovers.size).toBe(0);
	});

	it("leaves an account with a higher role alone", async () => {
		const { store, log } = fakeStore({ users: [{ id: "admin-1", email: DEMO_EMAIL, role: 50 }], media: { "admin-1": ["m1"] } });
		const { runtime, log: runtimeLog } = fakeRuntime();
		const report = await removeDemoVisitors(store, runtime);
		expect(log).toEqual([]);
		expect(runtimeLog).toEqual([]);
		expect(report.errors).toHaveLength(1);
	});

	it("reports a store that cannot be read without throwing", async () => {
		const { store } = fakeStore({});
		store.listDemoUsers = async () => {
			throw new Error("no such table");
		};
		const report = await removeDemoVisitors(store, fakeRuntime().runtime);
		expect(report.errors).toHaveLength(1);
	});
});
