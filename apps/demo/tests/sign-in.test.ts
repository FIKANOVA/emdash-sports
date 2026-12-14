// Unit tests for the "Try the demo" sign-in (demo-sign-in/): the feature
// switch, CSRF header, rate limit, Turnstile verification (with a mocked
// siteverify), the safeguards on the demo account, the Roles groups, the
// session, the paths the demo account may not use, and the nightly clean-up.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { removeDemoVisitors, type VisitorStore } from "../demo-sign-in/cleanup";
import {
	ADMIN_PATH,
	CONTRIBUTOR,
	DEMO_EMAIL,
	type DemoUser,
	handleDemoSignIn,
	isBlockedForDemo,
	MAX_TOKEN_AGE_MS,
	readConfig,
	SESSION_TTL_SECONDS,
	SITEVERIFY_URL,
	type SignInDeps,
	TURNSTILE_ACTION,
	verifyTurnstile,
} from "../demo-sign-in/core";
import roles from "../config/roles.json";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const HOST = "matchsheet.templates.fikanova.com";
const SECRET = "0x-real-secret-for-tests";
const TEST_SECRET = "1x0000000000000000000000000000000AA";

function siteverify(body: Record<string, unknown>, status = 200) {
	return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(body, { status }));
}

const passed = (extra: Record<string, unknown> = {}) => ({
	success: true,
	hostname: HOST,
	action: TURNSTILE_ACTION,
	challenge_ts: new Date(NOW - 10_000).toISOString(),
	"error-codes": [],
	...extra,
});

type PluginCall = { path: string; body: Record<string, unknown> };

function harness(options: {
	env?: Record<string, unknown>;
	verify?: ReturnType<typeof siteverify>;
	limiter?: SignInDeps["limiter"] | null;
	user?: DemoUser | null;
	createThrows?: boolean;
	groups?: string[];
	failRoute?: string;
	headers?: Record<string, string>;
	body?: string;
	url?: string;
} = {}) {
	let stored: DemoUser | null = options.user === undefined ? null : options.user;
	const calls = {
		created: [] as string[],
		touched: [] as string[],
		plugin: [] as PluginCall[],
		session: [] as string[],
		limited: [] as string[],
		logs: [] as string[],
		ttl: 0,
	};
	const fetchMock = options.verify ?? siteverify(passed());
	const deps: SignInDeps = {
		config: readConfig({
			DEMO_SIGN_IN: "on",
			TURNSTILE_SITE_KEY: "0x-site-key",
			TURNSTILE_SECRET_KEY: SECRET,
			TURNSTILE_HOSTNAMES: `matchsheet-demo-preview.nya-onmoseti.workers.dev, ${HOST}`,
			...options.env,
		}),
		request: new Request(options.url ?? `https://${HOST}/_emdash/api/auth/demo/sign-in`, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-EmDash-Request": "1", ...options.headers },
			body: options.body ?? JSON.stringify({ token: "real.token" }),
		}),
		url: new URL(options.url ?? `https://${HOST}/_emdash/api/auth/demo/sign-in`),
		clientIp: "203.0.113.7",
		limiter:
			options.limiter === null
				? undefined
				: (options.limiter ?? {
						limit: async ({ key }) => {
							calls.limited.push(key);
							return { success: true };
						},
					}),
		fetch: fetchMock as unknown as typeof fetch,
		users: {
			findDemoUser: async () => stored,
			createDemoUser: async (id) => {
				calls.created.push(id);
				if (options.createThrows) {
					stored = { id: "someone-else-made-it", email: DEMO_EMAIL, role: CONTRIBUTOR, disabled: false };
					throw new Error("UNIQUE constraint failed: users.email");
				}
				stored = { id, email: DEMO_EMAIL, role: CONTRIBUTOR, disabled: false };
			},
			touchLogin: async (id) => {
				calls.touched.push(id);
			},
		},
		plugins: {
			handlePluginApiRoute: async (pluginId, method, path, request) => {
				expect(pluginId).toBe("roles");
				expect(method).toBe("POST");
				const body = (await request.json()) as Record<string, unknown>;
				calls.plugin.push({ path, body });
				if (path === options.failRoute) return { success: false, error: { message: "nope" } };
				if (path === "groups/list") {
					return { success: true, data: { groups: (options.groups ?? ["demo-visitors"]).map((id) => ({ id })) } };
				}
				return { success: true, data: {} };
			},
		},
		session: {
			regenerate: async () => {
				calls.session.push("regenerate");
			},
			set: (key, value, { ttl }) => {
				calls.session.push(`set ${key}=${value.id}`);
				calls.ttl = ttl;
			},
		},
		now: () => NOW,
		newId: () => "new-demo-id",
		log: (m) => calls.logs.push(m),
	};
	return { deps, calls, fetchMock };
}

async function json(response: Response) {
	return (await response.json()) as { success?: boolean; data?: { redirect?: string }; error?: { code: string } };
}

describe("feature switch", () => {
	it("is off unless DEMO_SIGN_IN is exactly 'on'", () => {
		for (const value of [undefined, "", "true", "1", "ON", "yes"]) {
			expect(readConfig({ DEMO_SIGN_IN: value }).enabled).toBe(false);
		}
		expect(readConfig({ DEMO_SIGN_IN: "on" }).enabled).toBe(true);
	});

	it("answers 404 and does nothing when off", async () => {
		const { deps, calls, fetchMock } = harness({ env: { DEMO_SIGN_IN: "off" } });
		const response = await handleDemoSignIn(deps);
		expect(response.status).toBe(404);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(calls.session).toEqual([]);
		expect(calls.created).toEqual([]);
	});

	it("refuses when the Turnstile keys are missing", async () => {
		const { deps, calls } = harness({ env: { TURNSTILE_SECRET_KEY: "" } });
		expect((await handleDemoSignIn(deps)).status).toBe(503);
		expect(calls.session).toEqual([]);
	});

	it("is registered only in the demo, never in the club starter", () => {
		const demoConfig = readFileSync(fileURLToPath(new URL("../astro.config.mjs", import.meta.url)), "utf8");
		expect(demoConfig).toContain("authProviders: [demoSignIn()]");
		const starter = fileURLToPath(new URL("../../../templates/club/", import.meta.url));
		const files: string[] = [];
		const walk = (dir: string) => {
			for (const name of readdirSync(dir)) {
				if (["node_modules", "dist", ".astro", ".wrangler"].includes(name)) continue;
				const path = join(dir, name);
				if (statSync(path).isDirectory()) walk(path);
				else files.push(path);
			}
		};
		walk(starter);
		for (const file of files) {
			const text = readFileSync(file, "utf8");
			expect(text, file).not.toMatch(/demo-sign-in|TURNSTILE|DEMO_SIGN_IN|demoSignIn/);
		}
	});

	it("keeps the secret out of wrangler.jsonc and has a rate limiter", () => {
		const wrangler = readFileSync(fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)), "utf8");
		expect(wrangler).not.toMatch(/"TURNSTILE_SECRET_KEY"\s*:/);
		expect(wrangler).toContain('"name": "DEMO_SIGN_IN_LIMITER"');
		expect(wrangler).toContain('"DEMO_SIGN_IN": "on"');
	});
});

describe("CSRF", () => {
	it("refuses a request without the X-EmDash-Request header", async () => {
		const { deps, fetchMock, calls } = harness({ headers: { "X-EmDash-Request": "" } });
		const response = await handleDemoSignIn(deps);
		expect(response.status).toBe(403);
		expect((await json(response)).error?.code).toBe("CSRF_REJECTED");
		expect(fetchMock).not.toHaveBeenCalled();
		expect(calls.session).toEqual([]);
	});
});

describe("rate limiting", () => {
	it("limits per client IP before calling siteverify", async () => {
		const { deps, calls } = harness();
		await handleDemoSignIn(deps);
		expect(calls.limited).toEqual(["demo-sign-in:203.0.113.7"]);
	});

	it("answers 429 when the limit is reached", async () => {
		const { deps, fetchMock, calls } = harness({ limiter: { limit: async () => ({ success: false }) } });
		expect((await handleDemoSignIn(deps)).status).toBe(429);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(calls.session).toEqual([]);
	});

	it("fails closed without the binding or when it throws", async () => {
		expect((await handleDemoSignIn(harness({ limiter: null }).deps)).status).toBe(429);
		const throwing = harness({
			limiter: {
				limit: async () => {
					throw new Error("binding down");
				},
			},
		});
		expect((await handleDemoSignIn(throwing.deps)).status).toBe(429);
	});
});

describe("Turnstile verification", () => {
	const base = {
		secret: SECRET,
		remoteIp: "203.0.113.7",
		requestHostname: HOST,
		expectedHostnames: [HOST],
		now: NOW,
	};

	it("posts the secret, token and client IP to siteverify", async () => {
		const fetchMock = siteverify(passed());
		const result = await verifyTurnstile({ ...base, token: "abc", fetch: fetchMock as unknown as typeof fetch });
		expect(result).toEqual({ ok: true });
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe(SITEVERIFY_URL);
		expect(init?.method).toBe("POST");
		const sent = new URLSearchParams(String(init?.body));
		expect(sent.get("secret")).toBe(SECRET);
		expect(sent.get("response")).toBe("abc");
		expect(sent.get("remoteip")).toBe("203.0.113.7");
	});

	it.each([
		["missing", undefined],
		["empty", ""],
		["not a string", 42],
		["too long", "x".repeat(2049)],
	])("rejects a %s token without calling siteverify", async (_label, token) => {
		const fetchMock = siteverify(passed());
		const result = await verifyTurnstile({ ...base, token, fetch: fetchMock as unknown as typeof fetch });
		expect(result.ok).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each([
		["invalid token", { success: false, "error-codes": ["invalid-input-response"] }],
		["replayed token", { success: false, "error-codes": ["timeout-or-duplicate"] }],
		["success as a string", passed({ success: "true" })],
		["wrong hostname", passed({ hostname: "evil.example" })],
		["no hostname", passed({ hostname: undefined })],
		["wrong action", passed({ action: "login" })],
		["no action", passed({ action: undefined })],
		["old token", passed({ challenge_ts: new Date(NOW - MAX_TOKEN_AGE_MS - 1).toISOString() })],
		["no challenge time", passed({ challenge_ts: undefined })],
	])("rejects a %s", async (_label, body) => {
		const result = await verifyTurnstile({ ...base, token: "abc", fetch: siteverify(body) as unknown as typeof fetch });
		expect(result.ok).toBe(false);
	});

	it("rejects when siteverify fails or cannot be reached", async () => {
		const down = await verifyTurnstile({ ...base, token: "abc", fetch: siteverify({}, 500) as unknown as typeof fetch });
		expect(down.ok).toBe(false);
		const throwing = vi.fn(async () => {
			throw new TypeError("network");
		});
		const unreachable = await verifyTurnstile({ ...base, token: "abc", fetch: throwing as unknown as typeof fetch });
		expect(unreachable.ok).toBe(false);
	});

	it("refuses when no hostnames are configured", async () => {
		const fetchMock = siteverify(passed());
		const result = await verifyTurnstile({ ...base, expectedHostnames: [], token: "abc", fetch: fetchMock as unknown as typeof fetch });
		expect(result.ok).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("accepts Cloudflare's test secret only on a local host", async () => {
		const testAnswer = { success: true, hostname: "example.com", challenge_ts: new Date(NOW).toISOString(), "error-codes": [] };
		const local = await verifyTurnstile({
			...base,
			secret: TEST_SECRET,
			requestHostname: "localhost",
			token: "XXXX.DUMMY.TOKEN.XXXX",
			fetch: siteverify(testAnswer) as unknown as typeof fetch,
		});
		expect(local).toEqual({ ok: true });
		const fetchMock = siteverify(testAnswer);
		const deployed = await verifyTurnstile({
			...base,
			secret: TEST_SECRET,
			token: "XXXX.DUMMY.TOKEN.XXXX",
			fetch: fetchMock as unknown as typeof fetch,
		});
		expect(deployed.ok).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("refuses a sign-in whose token fails, with no session", async () => {
		const { deps, calls } = harness({ verify: siteverify({ success: false, "error-codes": ["timeout-or-duplicate"] }) });
		const response = await handleDemoSignIn(deps);
		expect(response.status).toBe(403);
		expect(calls.session).toEqual([]);
		expect(calls.created).toEqual([]);
	});

	it("refuses an unparseable or oversized body", async () => {
		for (const body of ["not json", JSON.stringify({ token: "x".repeat(5000) })]) {
			const { deps, calls } = harness({ body });
			expect((await handleDemoSignIn(deps)).status).toBe(403);
			expect(calls.session).toEqual([]);
		}
	});
});

describe("the demo account", () => {
	it("creates the account as a Contributor on first use and signs in with a short session", async () => {
		const { deps, calls } = harness({ user: null });
		const response = await handleDemoSignIn(deps);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({ success: true, data: { redirect: ADMIN_PATH } });
		expect(calls.created).toEqual(["new-demo-id"]);
		expect(calls.touched).toEqual(["new-demo-id"]);
		expect(calls.session).toEqual(["regenerate", "set user=new-demo-id"]);
		expect(calls.ttl).toBe(SESSION_TTL_SECONDS);
		expect(SESSION_TTL_SECONDS).toBeLessThanOrEqual(4 * 60 * 60);
	});

	it("reuses an existing Contributor account", async () => {
		const { deps, calls } = harness({ user: { id: "demo-1", email: DEMO_EMAIL, role: CONTRIBUTOR, disabled: false } });
		expect((await handleDemoSignIn(deps)).status).toBe(200);
		expect(calls.created).toEqual([]);
		expect(calls.session).toEqual(["regenerate", "set user=demo-1"]);
	});

	it("survives a concurrent first sign-in", async () => {
		const { deps, calls } = harness({ user: null, createThrows: true });
		expect((await handleDemoSignIn(deps)).status).toBe(200);
		expect(calls.session).toEqual(["regenerate", "set user=someone-else-made-it"]);
	});

	it.each([30, 40, 50, 10])("refuses when the account found has role %i", async (role) => {
		const { deps, calls } = harness({ user: { id: "demo-1", email: DEMO_EMAIL, role, disabled: false } });
		expect((await handleDemoSignIn(deps)).status).toBe(409);
		expect(calls.session).toEqual([]);
		expect(calls.plugin).toEqual([]);
	});

	it("refuses a disabled account, or a record with another email", async () => {
		const disabled = harness({ user: { id: "demo-1", email: DEMO_EMAIL, role: CONTRIBUTOR, disabled: true } });
		expect((await handleDemoSignIn(disabled.deps)).status).toBe(409);
		const other = harness({ user: { id: "admin-1", email: "admin@fikanova.com", role: CONTRIBUTOR, disabled: false } });
		expect((await handleDemoSignIn(other.deps)).status).toBe(409);
		expect(disabled.calls.session).toEqual([]);
		expect(other.calls.session).toEqual([]);
	});

	it("uses the email from config/roles.json", () => {
		expect(DEMO_EMAIL).toBe(roles.demoAccount.email);
		expect(roles.demoAccount.emdashRole).toBe(CONTRIBUTOR);
	});

	it("ignores any redirect the client sends", async () => {
		const { deps } = harness({ body: JSON.stringify({ token: "t", redirect: "https://evil.example", next: "//evil" }) });
		expect((await json(await handleDemoSignIn(deps))).data?.redirect).toBe(ADMIN_PATH);
	});
});

describe("MatchSheet Roles groups", () => {
	it("assigns the account to demo-visitors", async () => {
		const { deps, calls } = harness();
		await handleDemoSignIn(deps);
		expect(calls.plugin).toEqual([
			{ path: "groups/list", body: {} },
			{ path: "assignments/save", body: { userId: "new-demo-id", groupId: "demo-visitors" } },
		]);
	});

	it("creates the group from config/roles.json when it is missing", async () => {
		const { deps, calls } = harness({ groups: [] });
		await handleDemoSignIn(deps);
		expect(calls.plugin[1]).toEqual({ path: "groups/save", body: roles.groups[0] });
		expect(roles.groups[0]?.publish).toEqual([]);
	});

	it.each(["groups/list", "assignments/save"])("refuses to sign in when %s fails", async (failRoute) => {
		const { deps, calls } = harness({ failRoute });
		expect((await handleDemoSignIn(deps)).status).toBe(503);
		expect(calls.session).toEqual([]);
	});
});

describe("paths the demo account may not use", () => {
	it.each([
		"/_emdash/api/auth/passkey/register/options",
		"/_emdash/api/auth/passkey/register/verify",
		"/_emdash/api/admin/api-tokens",
		"/_emdash/api/admin/api-tokens/abc",
		"/_emdash/api/oauth/device/authorize",
		"/_emdash/oauth/authorize",
		"/_emdash/oauth/authorize-guard",
		"/_EMDASH/oauth/authorize",
	])("blocks %s", (path) => {
		expect(isBlockedForDemo(path)).toBe(true);
	});

	it.each(["/_emdash/admin", "/_emdash/api/content/news", "/_emdash/api/media", "/_emdash/api/auth/logout", "/_emdash/api/auth/me"])(
		"allows %s",
		(path) => {
			expect(isBlockedForDemo(path)).toBe(false);
		},
	);
});

describe("nightly clean-up", () => {
	function fakeStore(users: Array<{ id: string; email: string; role: number }>, media: Record<string, string[]>) {
		const deleted: string[] = [];
		const store: VisitorStore = {
			listDemoUsers: async () => users,
			listMediaBy: async (id) => media[id] ?? [],
			deleteUser: async (id) => {
				deleted.push(id);
			},
		};
		return { store, deleted };
	}

	function fakeRuntime(failMedia?: string) {
		const calls = { media: [] as string[], roles: [] as string[] };
		return {
			calls,
			runtime: {
				handleMediaDelete: async (id: string) => {
					calls.media.push(id);
					return id === failMedia ? { success: false, error: { message: "locked" } } : { success: true };
				},
				handlePluginApiRoute: async (_p: string, _m: string, path: string, request: Request) => {
					calls.roles.push(`${path} ${JSON.stringify(await request.json())}`);
					return { success: true };
				},
			},
		};
	}

	it("removes the demo account's uploads, Roles assignments and the account", async () => {
		const { store, deleted } = fakeStore([{ id: "demo-1", email: DEMO_EMAIL, role: CONTRIBUTOR }], { "demo-1": ["m1", "m2"] });
		const { runtime, calls } = fakeRuntime();
		const report = await removeDemoVisitors(store, runtime);
		expect(report).toEqual({ users: 1, media: 2, errors: [] });
		expect(calls.media).toEqual(["m1", "m2"]);
		expect(calls.roles).toEqual(['assignments/delete {"userId":"demo-1","groupId":"demo-visitors"}']);
		expect(deleted).toEqual(["demo-1"]);
	});

	it("leaves an account with a higher role alone", async () => {
		const { store, deleted } = fakeStore([{ id: "admin-1", email: DEMO_EMAIL, role: 50 }], { "admin-1": ["m1"] });
		const { runtime, calls } = fakeRuntime();
		const report = await removeDemoVisitors(store, runtime);
		expect(deleted).toEqual([]);
		expect(calls.media).toEqual([]);
		expect(report.errors).toHaveLength(1);
	});

	it("keeps the account for the next reset when an upload cannot be removed", async () => {
		const { store, deleted } = fakeStore([{ id: "demo-1", email: DEMO_EMAIL, role: CONTRIBUTOR }], { "demo-1": ["m1", "m2"] });
		const { runtime } = fakeRuntime("m1");
		const report = await removeDemoVisitors(store, runtime);
		expect(report.media).toBe(1);
		expect(report.users).toBe(0);
		expect(deleted).toEqual([]);
		expect(report.errors[0]).toContain("media/m1");
	});

	it("reports a store that cannot be read", async () => {
		const store: VisitorStore = {
			listDemoUsers: async () => {
				throw new Error("no such table");
			},
			listMediaBy: async () => [],
			deleteUser: async () => {},
		};
		const report = await removeDemoVisitors(store, fakeRuntime().runtime);
		expect(report.errors).toHaveLength(1);
	});
});
