// MS-19 without a deployment: load config/roles.json into the real, built
// MatchSheet Roles plugin (@matchsheet/roles/sandbox, the code EmDash runs)
// through the same requests scripts/apply-roles.mjs sends, then ask its hooks
// what happens when the demo account (a Contributor) saves and publishes.
//
// What this cannot show: that EmDash itself denies a Contributor publishing
// or deleting other people's entries (that is EmDash's role model), or that
// a visitor can actually sign in (see README, "Signing in").

import { readFileSync } from "node:fs";

import plugin from "@matchsheet/roles/sandbox";
import { beforeEach, describe, expect, it } from "vitest";

import { type RolesConfig, rolesRequests } from "../scripts/roles-plan.mjs";

const config = JSON.parse(readFileSync(new URL("../config/roles.json", import.meta.url), "utf8")) as RolesConfig;

const DEMO_USER = { id: "01DEMOUSER", email: config.demoAccount.email, role: config.demoAccount.emdashRole, name: "Demo" };
const ADMIN = { id: "01ADMIN", email: "admin@example.test", role: 50, name: "Admin" };

/** In-memory stand-in for one plugin storage collection. */
function memoryCollection() {
	const rows = new Map<string, Record<string, unknown>>();
	return {
		rows,
		async put(id: string, data: Record<string, unknown>) {
			rows.set(id, data);
		},
		async delete(id: string) {
			return rows.delete(id);
		},
		async deleteMany(ids: string[]) {
			let n = 0;
			for (const id of ids) if (rows.delete(id)) n++;
			return n;
		},
		async query() {
			return { items: [...rows].map(([id, data]) => ({ id, data })), hasMore: false };
		},
	};
}

function fakeContext() {
	const users = [DEMO_USER, ADMIN];
	return {
		storage: { groups: memoryCollection(), assignments: memoryCollection(), audit: memoryCollection() },
		users: {
			get: async (id: string) => users.find((u) => u.id === id) ?? null,
			getByEmail: async (email: string) => users.find((u) => u.email === email) ?? null,
		},
	};
}

type Ctx = ReturnType<typeof fakeContext>;
type Decision = { kind: string; reason?: string; groupId?: string };

/** The slice of the sandboxed plugin this test calls. */
interface RolesPlugin {
	routes: Record<string, { handler(route: { input: unknown }, ctx: Ctx): Promise<unknown> }>;
	hooks: {
		"content:beforeSave": { handler(event: unknown, ctx: Ctx): Promise<unknown> };
		"content:beforePublish": { handler(event: unknown, ctx: Ctx): Promise<unknown> };
	};
}
// SandboxedPlugin's handler types take EmDash's full PluginContext; the fake
// context above implements only what MatchSheet Roles uses.
const roles = plugin as unknown as RolesPlugin;

const actor = (user: { id: string; role: number }) => ({ id: user.id, role: user.role, source: "session" });

function save(ctx: Ctx, collection: string, user = DEMO_USER) {
	return roles.hooks["content:beforeSave"].handler(
		{ collection, id: "entry-1", content: { title: "Draft" }, isNew: true, actor: actor(user) },
		ctx,
	);
}

function publish(ctx: Ctx, collection: string, user = DEMO_USER) {
	return roles.hooks["content:beforePublish"].handler(
		{ collection, content: { id: "entry-1" }, actor: actor(user), origin: { source: "admin" } },
		ctx,
	);
}

/** A save hook result that rejects the save carries SAVE_REJECTED and a reason. */
function rejection(result: unknown): string | null {
	const error = (result as { error?: { code?: string; reason?: string } } | undefined)?.error;
	return error?.code === "SAVE_REJECTED" ? (error.reason ?? "") : null;
}

describe("demo login against MatchSheet Roles", () => {
	let ctx: Ctx;

	beforeEach(async () => {
		ctx = fakeContext();
		for (const request of rolesRequests(config, DEMO_USER.id).filter((r) => r.route !== "check")) {
			const route = roles.routes[request.route];
			if (!route) throw new Error(`MatchSheet Roles has no "${request.route}" route`);
			// groups/save runs the plugin's own parseGroup, so an invalid group throws here.
			await route.handler({ input: request.body }, ctx);
		}
	});

	it("loads the group through the plugin's own validation", () => {
		const stored = [...ctx.storage.groups.rows.values()];
		expect(stored).toHaveLength(config.groups.length);
		expect(stored[0]).toMatchObject({ id: "demo-visitors", publish: [] });
		expect(ctx.storage.assignments.rows.size).toBe(config.demoAccount.groups.length);
	});

	it("gives the three answers apply-roles.mjs expects from the check route", async () => {
		const checks = rolesRequests(config, DEMO_USER.id).filter((r) => r.route === "check");
		expect(checks).toHaveLength(3);
		for (const check of checks) {
			const result = (await roles.routes.check!.handler({ input: check.body }, ctx)) as { decision: Decision };
			expect(result.decision.kind, JSON.stringify(check.body)).toBe(check.expect);
		}
	});

	it("refuses a save in pages, with a reason naming what the demo may save in", async () => {
		const reason = rejection(await save(ctx, "pages"));
		expect(reason).toContain('cannot save entries in "pages"');
		expect(reason).toContain("events, fixtures_results, news");
	});

	it("refuses saves in every collection outside the group", async () => {
		for (const collection of ["pages", "clubs", "teams", "competitions", "players"]) {
			expect(rejection(await save(ctx, collection)), collection).not.toBeNull();
		}
	});

	it("allows a draft save in news, events and match reports", async () => {
		for (const collection of ["news", "events", "fixtures_results"]) {
			expect(rejection(await save(ctx, collection)), collection).toBeNull();
		}
	});

	it("cancels publishing, even in a collection the demo may save in", async () => {
		for (const collection of ["news", "events", "fixtures_results", "pages"]) {
			const result = (await publish(ctx, collection)) as { cancel?: boolean; reason?: string } | undefined;
			expect(result?.cancel, collection).toBe(true);
			expect(result?.reason).toContain(`cannot publish entries in "${collection}"`);
		}
	});

	it("logs refused saves and cancelled publishing in the audit log", async () => {
		await save(ctx, "pages");
		await publish(ctx, "news");
		const kinds = [...ctx.storage.audit.rows.values()].map((e) => e.kind).sort();
		expect(kinds).toEqual(["publish-cancelled", "save-rejected"]);
	});

	it("leaves admins unrestricted, so the reset and real editors are unaffected", async () => {
		expect(rejection(await save(ctx, "pages", ADMIN))).toBeNull();
		expect(await publish(ctx, "news", ADMIN)).toBeUndefined();
	});
});
