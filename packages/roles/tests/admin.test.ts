// The admin page on Cloudflare, where EmDash stops a sandboxed plugin's run
// at its 31st call out of the sandbox. Local development does not enforce it.
import type { PluginContext } from "emdash/plugin";
import { describe, expect, it } from "vitest";
import { handleAdmin } from "../src/admin";
import type { Assignment, RoleGroup } from "../src/policy";

const MAX_CALLS = 30;
const user = (i: number) => ({ id: `user-${i}`, email: `user${i}@example.test`, name: `Person ${i}`, role: 20, createdAt: "2026-12-01" });

function site(people: number, members: number) {
	const users = Array.from({ length: people }, (_, i) => user(i));
	const groups: RoleGroup[] = [{ id: "news-team", label: "News team", write: ["news"], publish: [] }];
	const assignments = new Map<string, Assignment>();
	for (let i = 0; i < members; i += 1) assignments.set(`user-${i}`, { userId: `user-${i}`, groupId: "news-team" });
	let calls = 0;
	const count = <T>(value: T): Promise<T> => {
		calls += 1;
		if (calls > MAX_CALLS) return Promise.reject(new Error("Too many subrequests by single Worker invocation."));
		return Promise.resolve(value);
	};
	const page = <T>(all: T[], opts?: { limit?: number; cursor?: string }) => {
		const start = Number(opts?.cursor ?? 0);
		const end = start + Math.min(opts?.limit ?? 50, 100);
		return { slice: all.slice(start, end), next: end < all.length ? String(end) : undefined };
	};
	const store = (rows: () => unknown[]) => ({
		query: (opts?: { limit?: number; cursor?: string }) => {
			const { slice, next } = page(rows(), opts);
			return count({ items: slice.map((data, i) => ({ id: String(i), data })), hasMore: next !== undefined, cursor: next });
		},
		put: (_id: string, data: Assignment) => count(void assignments.set(data.userId, data)),
	});
	const ctx = {
		storage: { groups: store(() => groups), assignments: store(() => [...assignments.values()]), audit: store(() => []) },
		users: {
			get: (id: string) => count(users.find((u) => u.id === id) ?? null),
			getByEmail: (email: string) => count(users.find((u) => u.email === email) ?? null),
			list: (opts?: { limit?: number; cursor?: string }) => {
				const { slice, next } = page(users, opts);
				return count({ items: slice, nextCursor: next });
			},
		},
	};
	return { ctx: ctx as unknown as PluginContext, assignments, calls: () => calls };
}

const text = (response: unknown) => JSON.stringify(response);

describe("the Roles admin page", () => {
	it("opens for a club with many people in groups, showing every name", async () => {
		const { ctx } = site(250, 240);
		const page = text(await handleAdmin({ type: "page_load" }, ctx));
		expect(page).toContain("Person 0 <user0@example.test>");
		expect(page).toContain("Person 239 <user239@example.test>");
	});

	it("still has room to add someone", async () => {
		const { ctx, assignments } = site(250, 200);
		const response = await handleAdmin(
			{ type: "form_submit", action_id: "assign_user", values: { groupId: "news-team", user: "user249@example.test" } },
			ctx,
		);
		expect(response.toast?.type).toBe("success");
		expect(assignments.has("user-249")).toBe(true);
	});

	it("marks a deleted account, and stays within the limit on a very large site", async () => {
		const gone = site(3, 1);
		gone.assignments.set("old", { userId: "old", groupId: "news-team" });
		expect(text(await handleAdmin({ type: "page_load" }, gone.ctx))).toContain("old (not found)");

		const large = site(3000, 0);
		large.assignments.set("user-2999", { userId: "user-2999", groupId: "news-team" });
		const page = text(await handleAdmin({ type: "page_load" }, large.ctx));
		expect(page).toContain("user-2999");
		expect(page).not.toContain("not found");
	});

	it("reads no accounts when nobody is assigned", async () => {
		const { ctx, calls } = site(50, 0);
		await handleAdmin({ type: "page_load" }, ctx);
		expect(calls()).toBe(3);
	});
});
