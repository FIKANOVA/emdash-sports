// Plugin-level tests (MS-13): real EmDash content actions run through the
// production sandbox runner, so these prove the hooks are registered and
// that EmDash honours their rejections. All people and names are fictional.
import { afterEach, describe, expect, it } from "vitest";
import { createPluginRuntimeTestHost, type PluginRuntimeTestHost } from "@emdash-cms/plugin-test";

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

type Source = "api" | "mcp" | "visual-editor";

interface Site {
	host: PluginRuntimeTestHost;
	academyUser: { id: string; role: number };
	admin: { id: string; role: number };
	actor: (user: { id: string; role: number }, source: Source) => { id: string; role: number; source: Source };
}

async function setUpSite(): Promise<Site> {
	const h = await createPluginRuntimeTestHost();
	host = h;
	for (const [slug, label] of [
		["news", "News"],
		["academy", "Academy"],
	] as const) {
		await h.fixtures.collection({
			slug,
			label,
			fields: [{ slug: "title", label: "Title", type: "string" }],
		});
	}
	const academyUser = await h.fixtures.user({ email: "coach@example.test", name: "Sam Coach", role: "contributor" });
	const admin = await h.fixtures.user({ email: "secretary@example.test", name: "Ari Secretary", role: "admin" });
	await h.fixtures.plugin.storage("groups", "academy", {
		id: "academy",
		label: "Academy",
		write: ["academy"],
		publish: ["academy"],
	});
	await h.fixtures.plugin.storage("assignments", `academy::${academyUser.id}`, { userId: academyUser.id, groupId: "academy" });
	return {
		host: h,
		academyUser,
		admin,
		actor: (user, source) => ({ id: user.id, role: user.role, source }),
	};
}

describe("MS-13: saves", () => {
	for (const source of ["api", "mcp"] as const) {
		it(`rejects an academy user creating a news entry through ${source}, with a readable reason`, async () => {
			const site = await setUpSite();
			const result = await site.host.actions.content.create("news", {
				data: { title: "Fictional match report" },
				actor: site.actor(site.academyUser, source),
			});
			expect(result.success).toBe(false);
			if (result.success) return;
			expect(result.error.code).toBe("SAVE_REJECTED");
			expect(result.error.details).toMatchObject({ pluginId: "roles" });
			const reason = String((result.error.details as { reason?: unknown } | undefined)?.reason ?? "");
			expect(reason).toContain('cannot save entries in "news"');
			expect(reason).toContain("Academy");
			expect(await site.host.inspect.content.list("news")).toHaveLength(0);

			const audit = await site.host.inspect.storage.list<{ kind: string; source?: string; userId?: string }>("audit");
			expect(audit.map((e) => e.data)).toContainEqual(
				expect.objectContaining({ kind: "save-rejected", source, userId: site.academyUser.id }),
			);
		});
	}

	it("rejects an academy user updating an existing news entry", async () => {
		const site = await setUpSite();
		const existing = await site.host.fixtures.content("news", { slug: "entry-1", data: { title: "Season preview" } });
		const result = await site.host.actions.content.update("news", existing.id, {
			data: { title: "Season preview (edited)" },
			actor: site.actor(site.academyUser, "api"),
		});
		expect(result.success).toBe(false);
		if (!result.success) expect(result.error.code).toBe("SAVE_REJECTED");
	});

	it("allows the same user to save an academy entry", async () => {
		const site = await setUpSite();
		for (const source of ["api", "mcp"] as const) {
			const result = await site.host.actions.content.create("academy", {
				data: { title: `Under-14 training notes (${source})` },
				actor: site.actor(site.academyUser, source),
			});
			expect(result.success).toBe(true);
		}
		expect(await site.host.inspect.content.list("academy")).toHaveLength(2);
	});

	it("allows an Admin to save anything", async () => {
		const site = await setUpSite();
		for (const collection of ["news", "academy"]) {
			const result = await site.host.actions.content.create(collection, {
				data: { title: "Club notice" },
				actor: site.actor(site.admin, "mcp"),
			});
			expect(result.success).toBe(true);
		}
	});

	it("lets a save with no actor through and records it in the audit log", async () => {
		const site = await setUpSite();
		const result = await site.host.actions.content.create("news", { data: { title: "Imported fixture list" } });
		expect(result.success).toBe(true);
		const audit = await site.host.inspect.storage.list<{ kind: string; collection: string }>("audit");
		expect(audit.map((e) => e.data)).toContainEqual(expect.objectContaining({ kind: "internal-save", collection: "news" }));
	});
});

describe("MS-13: publishing", () => {
	it("cancels an academy user publishing a news entry", async () => {
		const site = await setUpSite();
		const entry = await site.host.fixtures.content("news", { slug: "entry-2", data: { title: "Cup draw" } });
		const result = await site.host.actions.content.publish("news", entry.id, {
			actor: site.actor(site.academyUser, "api"),
			origin: { source: "api" },
		});
		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.message).toContain('cannot publish entries in "news"');
		const after = await site.host.inspect.content.get("news", entry.id);
		expect(after?.status).not.toBe("published");
	});

	it("cancels unpublishing and scheduling outside the group", async () => {
		const site = await setUpSite();
		const entry = await site.host.fixtures.content("news", { slug: "entry-3", data: { title: "Kit launch" }, status: "published" });
		const unpublish = await site.host.actions.content.unpublish("news", entry.id, {
			actor: site.actor(site.academyUser, "mcp"),
			origin: { source: "mcp" },
		});
		expect(unpublish.success).toBe(false);
		if (!unpublish.success) expect(unpublish.error.message).toContain("cannot unpublish");

		const draft = await site.host.fixtures.content("news", { slug: "entry-4", data: { title: "Awards night" } });
		const schedule = await site.host.actions.content.schedule("news", draft.id, new Date(Date.now() + 86_400_000).toISOString(), {
			actor: site.actor(site.academyUser, "api"),
			origin: { source: "api" },
		});
		expect(schedule.success).toBe(false);
		if (!schedule.success) expect(schedule.error.message).toContain("cannot schedule");
	});

	it("allows the academy user to publish an academy entry and an Admin to publish news", async () => {
		const site = await setUpSite();
		const mine = await site.host.fixtures.content("academy", { slug: "entry-5", data: { title: "Holiday camp" } });
		const own = await site.host.actions.content.publish("academy", mine.id, {
			actor: site.actor(site.academyUser, "api"),
			origin: { source: "api" },
		});
		expect(own.success).toBe(true);
		await site.host.waitForDeferredTasks();

		const news = await site.host.fixtures.content("news", { slug: "entry-6", data: { title: "Club AGM" } });
		const byAdmin = await site.host.actions.content.publish("news", news.id, {
			actor: site.actor(site.admin, "api"),
			origin: { source: "api" },
		});
		expect(byAdmin.success).toBe(true);
	});
});

describe("admin page", () => {
	it("loads with the limits banner and manages groups and members", async () => {
		const site = await setUpSite();
		const page = await site.host.admin.loadPage("/roles", { user: site.admin as never });
		const text = JSON.stringify(page.blocks);
		expect(text).toContain("does not hide content");
		expect(text).toContain("does not scope deletes");
		expect(text).toContain("Academy");

		const saved = await site.host.admin.submit("/roles", "save_group", {
			id: "news-desk",
			label: "News desk",
			write: "news",
			publish: "news",
			description: "",
		}, { user: site.admin as never });
		expect(saved.toast?.type).toBe("success");
		expect(await site.host.inspect.storage.get("groups", "news-desk")).toMatchObject({ write: ["news"] });

		const assigned = await site.host.admin.submit("/roles", "assign_user", {
			user: "coach@example.test",
			groupId: "news-desk",
		}, { user: site.admin as never });
		expect(assigned.toast?.type).toBe("success");

		// The academy user can now save news.
		const result = await site.host.actions.content.create("news", {
			data: { title: "Now allowed" },
			actor: site.actor(site.academyUser, "api"),
		});
		expect(result.success).toBe(true);

		const invalid = await site.host.admin.submit("/roles", "save_group", {
			id: "Bad ID!",
			label: "",
			write: "",
			publish: "",
			description: "",
		}, { user: site.admin as never });
		expect(invalid.toast?.type).toBe("error");

		const removed = await site.host.admin.act("/roles", "delete_group", { value: "news-desk", user: site.admin as never });
		expect(removed.toast?.type).toBe("success");
		expect(await site.host.inspect.storage.get("groups", "news-desk")).toBeNull();
		expect(await site.host.inspect.storage.get("assignments", `news-desk::${site.academyUser.id}`)).toBeNull();
	});
});
