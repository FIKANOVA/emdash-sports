// src/plugin.ts -- the runtime: hooks, routes, and the Block Kit admin
// page, in the current EmDash sandboxed-plugin authoring shape
// (emdash-plugin.jsonc + this file). Type-only import from emdash/plugin --
// no runtime dependency on emdash, matching packages/emdash-sports/src/plugin.ts.
//
// BUILD_PLAN.md M4: collection- and taxonomy-scoped roles layered on
// EmDash's global roles. Site-agnostic -- group definitions and
// assignments are pure plugin-storage config, never hardcoded to Nondies
// collection names, so this plugin would work unchanged on any EmDash site.
//
// READ THIS BEFORE RELYING ON THIS PLUGIN AS A SECURITY BOUNDARY:
// see the large comment block below `export default` and README.md's
// "What this plugin cannot do" section. Short version: EmDash's core admin
// UI, REST API and MCP server have no plugin extension point for
// authorization decisions -- they are gated only by EmDash's five built-in
// global roles. This plugin enforces its own policy (packages/emdash-roles/
// src/policy.ts) everywhere a sandboxed plugin actually CAN intercept
// something: its own API routes, and a best-effort content:beforeSave/
// content:beforeDelete check for the narrow case where the acting user can
// be resolved. It cannot close the gap where a user already holds EmDash's
// global Editor role and edits a collection directly through core's own
// admin screens or REST API -- that path never reaches this plugin at all.
import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { z } from "astro/zod";
import {
	actionAllowed,
	entryInScope,
	evaluate,
	lintGroup,
	type Action,
	type Assignment,
	type RoleGroup,
} from "./policy";

// -- Storage-backed accessors ----------------------------------------------

async function loadGroups(ctx: PluginContext): Promise<RoleGroup[]> {
	const result = await ctx.storage.groups.query({ limit: 500 });
	return result.items.map((i) => i.data as unknown as RoleGroup);
}

async function loadAssignments(ctx: PluginContext): Promise<Assignment[]> {
	const result = await ctx.storage.assignments.query({ limit: 1000 });
	return result.items.map((i) => i.data as unknown as Assignment);
}

async function recordAudit(
	ctx: PluginContext,
	entry: {
		userId: string;
		collection: string;
		action: Action;
		decision: "allow" | "deny";
		grantedBy?: string;
		reason?: string;
	},
): Promise<void> {
	const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	await ctx.storage.audit.put(id, { ...entry, createdAt: new Date().toISOString() });
}

/** Resolves the acting user id for a hook event. content:beforeSave/
 * beforeDelete events (per docs.emdashcms.com/reference/hooks/) do not
 * carry an actor field -- confirmed during M4 research, not assumed. Some
 * EmDash versions attach a `meta.userId`/`actorId`-shaped field to hook
 * events ahead of the published reference (host-specific extension); this
 * reads defensively for a few plausible shapes without asserting any of
 * them exist, and falls back to `null` (meaning: cannot resolve -> the
 * enforcement hook below fails open with a loud warning log rather than
 * blocking every save in an environment where actor resolution genuinely
 * isn't available; see the hook's own comment for why fail-open is the
 * deliberate, documented choice here specifically). */
function resolveActorId(event: unknown): string | null {
	const e = event as Record<string, unknown> | null | undefined;
	if (!e) return null;
	const candidates = [
		(e as { userId?: unknown }).userId,
		(e as { actorId?: unknown }).actorId,
		(e as { user?: { id?: unknown } }).user?.id,
		(e as { meta?: { userId?: unknown } }).meta?.userId,
	];
	for (const c of candidates) {
		if (typeof c === "string" && c.length > 0) return c;
	}
	return null;
}

// -- Group/assignment CRUD input schemas ------------------------------------

const roleGroupSchema = z.object({
	id: z.string().min(1),
	label: z.string().min(1),
	collections: z.array(z.string()),
	maxAction: z.enum(["read", "write", "publish", "delete"]),
	taxonomyFilter: z
		.object({
			taxonomy: z.string().min(1),
			termIds: z.array(z.string()),
		})
		.optional(),
	description: z.string().optional(),
});

export default {
	hooks: {
		// Best-effort enforcement layer. errorPolicy "continue": a broken
		// policy check must never brick unrelated content saves for every
		// OTHER plugin/collection on the site -- see the module comment for
		// why this cannot be the sole security boundary regardless of
		// errorPolicy.
		"content:beforeSave": {
			errorPolicy: "continue",
			handler: async (event, ctx) => {
				const actorId = resolveActorId(event);
				if (!actorId) {
					// Cannot resolve who is acting in this environment/version --
					// fail OPEN here (allow the save through unchanged) rather
					// than block every content save on every collection site-wide,
					// which would be a much worse outage than the gap this
					// plugin is trying to close. Logged loudly so it's visible
					// in ops, not silently swallowed.
					ctx.log.warn(
						"emdash-roles: could not resolve acting user from content:beforeSave event -- " +
							"skipping scoped-permission check for this save (see plugin.ts's resolveActorId comment)",
					);
					return;
				}

				const groups = await loadGroups(ctx);
				const assignments = await loadAssignments(ctx);
				const collection = (event as { collection: string }).collection;
				const isNew = (event as { isNew?: boolean }).isNew;

				// Admins/Editors acting through EmDash's own global role are the
				// expected common case and are NOT gated by this plugin at all --
				// this hook only ever sees requests that already got past
				// EmDash's own auth. Its purpose is the scoped-groups layer on
				// top, for users who hold a group assignment. A user with zero
				// group assignments here means "not a scoped-role user" (e.g.
				// a global Admin who never needed a group) -- evaluate() would
				// deny them, which is wrong for that case. So: only enforce when
				// the actor has at least one assignment recorded; a user with no
				// assignments is out of scope for this plugin entirely and is
				// left to whatever EmDash's own global role already decided.
				const hasAnyAssignment = assignments.some((a) => a.userId === actorId);
				if (!hasAnyAssignment) return;

				const decision = evaluate(
					groups,
					assignments,
					actorId,
					{ collection, termIds: undefined },
					isNew ? "write" : "write",
				);
				await recordAudit(ctx, {
					userId: actorId,
					collection,
					action: "write",
					decision: decision.allowed ? "allow" : "deny",
					grantedBy: decision.grantedBy,
					reason: decision.reason,
				});
				if (!decision.allowed) {
					throw new Error(
						`emdash-roles: user ${actorId} is not permitted to write to "${collection}" (${decision.reason ?? "denied"})`,
					);
				}
			},
		},

		"content:beforeDelete": {
			errorPolicy: "continue",
			handler: async (event, ctx) => {
				const actorId = resolveActorId(event);
				if (!actorId) {
					ctx.log.warn("emdash-roles: could not resolve acting user from content:beforeDelete event -- skipping check");
					return true;
				}
				const groups = await loadGroups(ctx);
				const assignments = await loadAssignments(ctx);
				const hasAnyAssignment = assignments.some((a) => a.userId === actorId);
				if (!hasAnyAssignment) return true;

				const collection = (event as { collection: string }).collection;
				const decision = evaluate(groups, assignments, actorId, { collection }, "delete");
				await recordAudit(ctx, {
					userId: actorId,
					collection,
					action: "delete",
					decision: decision.allowed ? "allow" : "deny",
					grantedBy: decision.grantedBy,
					reason: decision.reason,
				});
				if (!decision.allowed) {
					ctx.log.warn(`emdash-roles: denied delete on "${collection}" for user ${actorId} (${decision.reason})`);
					return false; // cancel deletion
				}
				return true;
			},
		},
	},

	routes: {
		// GET/POST /_emdash/api/plugins/emdash-roles/check -- lets other
		// plugins/site code ask "can this user do X to this entry" without
		// duplicating the policy engine. Not public: this is an
		// admin/automation-facing decision endpoint, not a fan-facing one.
		check: {
			input: z.object({
				userId: z.string(),
				collection: z.string(),
				action: z.enum(["read", "write", "publish", "delete"]),
				termIds: z.array(z.string()).optional(),
			}),
			handler: async (routeCtx, ctx) => {
				const { userId, collection, action, termIds } = routeCtx.input;
				const groups = await loadGroups(ctx);
				const assignments = await loadAssignments(ctx);
				const decision = evaluate(groups, assignments, userId, { collection, termIds }, action);
				return decision;
			},
		},

		// Group CRUD -- admin-facing (session-authenticated), not public.
		"groups-list": {
			handler: async (_routeCtx, ctx) => {
				const groups = await loadGroups(ctx);
				return { groups };
			},
		},

		"groups-save": {
			input: roleGroupSchema,
			handler: async (routeCtx, ctx) => {
				const group = routeCtx.input as RoleGroup;
				const problems = lintGroup(group);
				await ctx.storage.groups.put(group.id, group);
				return { success: true, group, warnings: problems };
			},
		},

		"groups-delete": {
			input: z.object({ id: z.string() }),
			handler: async (routeCtx, ctx) => {
				const { id } = routeCtx.input;
				const deleted = await ctx.storage.groups.delete(id);
				// Clean up assignments pointing at a deleted group -- an
				// orphaned assignment row is harmless (evaluate() just won't
				// find a matching group id) but leaving it around would make
				// the admin UI's "who's in what group" view lie.
				const assignments = await loadAssignments(ctx);
				const orphaned = assignments.filter((a) => a.groupId === id);
				if (orphaned.length > 0) {
					const ids = orphaned.map((a) => `${a.userId}::${a.groupId}`);
					await ctx.storage.assignments.deleteMany(ids);
				}
				return { success: deleted, removedAssignments: orphaned.length };
			},
		},

		// Assignment CRUD
		"assignments-list": {
			handler: async (_routeCtx, ctx) => {
				const assignments = await loadAssignments(ctx);
				return { assignments };
			},
		},

		"assignments-set": {
			input: z.object({ userId: z.string(), groupId: z.string() }),
			handler: async (routeCtx, ctx) => {
				const { userId, groupId } = routeCtx.input;
				const groups = await loadGroups(ctx);
				if (!groups.some((g) => g.id === groupId)) {
					throw new Error(`emdash-roles: group "${groupId}" does not exist`);
				}
				await ctx.storage.assignments.put(`${userId}::${groupId}`, { userId, groupId });
				return { success: true };
			},
		},

		"assignments-remove": {
			input: z.object({ userId: z.string(), groupId: z.string() }),
			handler: async (routeCtx, ctx) => {
				const { userId, groupId } = routeCtx.input;
				const deleted = await ctx.storage.assignments.delete(`${userId}::${groupId}`);
				return { success: deleted };
			},
		},

		// Audit log read -- for the admin page and for ops spot-checks.
		audit: {
			input: z.object({
				userId: z.string().optional(),
				collection: z.string().optional(),
				limit: z.number().int().min(1).max(200).optional(),
			}),
			handler: async (routeCtx, ctx) => {
				const { userId, collection, limit } = routeCtx.input;
				const where: Record<string, unknown> = {};
				if (userId) where.userId = userId;
				if (collection) where.collection = collection;
				const result = await ctx.storage.audit.query({
					where: Object.keys(where).length > 0 ? where : undefined,
					orderBy: { createdAt: "desc" },
					limit: limit ?? 50,
				});
				return { entries: result.items.map((i) => ({ id: i.id, ...(i.data as object) })) };
			},
		},

		// Block Kit admin page: /_emdash/admin/plugins/emdash-roles.
		// See docs.emdashcms.com/plugins/creating-plugins/block-kit/ -- this
		// route receives page_load/form_submit/block_action interactions and
		// returns { blocks }. Deliberately simple (table + form), not a full
		// SPA -- Block Kit renders server-described JSON, no plugin JS ships
		// to the browser.
		admin: {
			handler: async (routeCtx, ctx) => {
				const interaction = routeCtx.input as {
					type: "page_load" | "form_submit" | "block_action";
					action_id?: string;
					values?: Record<string, unknown>;
				};

				const groups = await loadGroups(ctx);
				const assignments = await loadAssignments(ctx);

				if (interaction.type === "form_submit" && interaction.action_id === "save_group") {
					const v = interaction.values ?? {};
					const group: RoleGroup = {
						id: String(v.id ?? "")
							.trim()
							.toLowerCase()
							.replace(/[^a-z0-9-]+/g, "-"),
						label: String(v.label ?? ""),
						collections: String(v.collections ?? "")
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean),
						maxAction: (v.maxAction as Action) ?? "read",
						description: v.description ? String(v.description) : undefined,
						taxonomyFilter:
							v.taxonomy && v.termIds
								? {
										taxonomy: String(v.taxonomy),
										termIds: String(v.termIds)
											.split(",")
											.map((s) => s.trim())
											.filter(Boolean),
									}
								: undefined,
					};
					const problems = lintGroup(group);
					await ctx.storage.groups.put(group.id, group);
					return {
						blocks: buildAdminBlocks(await loadGroups(ctx), assignments),
						toast:
							problems.length > 0
								? { message: `Saved with warnings: ${problems.join(" ")}`, type: "info" as const }
								: { message: `Group "${group.label}" saved.`, type: "success" as const },
					};
				}

				if (interaction.type === "form_submit" && interaction.action_id === "assign_user") {
					const v = interaction.values ?? {};
					const userId = String(v.userId ?? "").trim();
					const groupId = String(v.groupId ?? "").trim();
					if (!userId || !groupId || !groups.some((g) => g.id === groupId)) {
						return {
							blocks: buildAdminBlocks(groups, assignments),
							toast: { message: "Pick a valid user and group.", type: "error" as const },
						};
					}
					await ctx.storage.assignments.put(`${userId}::${groupId}`, { userId, groupId });
					return {
						blocks: buildAdminBlocks(groups, await loadAssignments(ctx)),
						toast: { message: `Assigned ${userId} to ${groupId}.`, type: "success" as const },
					};
				}

				if (interaction.type === "block_action" && interaction.action_id?.startsWith("remove_assignment:")) {
					const [, userId, groupId] = interaction.action_id.split(":");
					await ctx.storage.assignments.delete(`${userId}::${groupId}`);
					return {
						blocks: buildAdminBlocks(groups, await loadAssignments(ctx)),
						toast: { message: "Assignment removed.", type: "success" as const },
					};
				}

				return { blocks: buildAdminBlocks(groups, assignments) };
			},
		},
	},
} satisfies SandboxedPlugin;

// -- Block Kit rendering ------------------------------------------------------

function buildAdminBlocks(groups: RoleGroup[], assignments: Assignment[]) {
	const groupRows = groups.map((g) => ({
		label: g.label,
		id: g.id,
		collections: g.collections.join(", ") || "(none)",
		maxAction: g.maxAction,
		taxonomyFilter: g.taxonomyFilter ? `${g.taxonomyFilter.taxonomy}: ${g.taxonomyFilter.termIds.join(", ")}` : "(none -- whole collection)",
	}));

	const assignmentRows = assignments.map((a) => ({
		userId: a.userId,
		groupId: a.groupId,
		remove: { type: "button", text: "Remove", action_id: `remove_assignment:${a.userId}:${a.groupId}`, style: "danger" },
	}));

	return [
		{ type: "header", text: "emdash-roles -- scoped permission groups" },
		{
			type: "banner",
			title: "Enforcement boundary",
			description:
				"This plugin scopes its own routes and best-effort content:beforeSave/beforeDelete checks. It does NOT gate EmDash's core admin UI/REST API/MCP for users holding EmDash's own global Editor/Author role directly -- see the README for the full explanation and the recommended pairing with EmDash's built-in roles.",
			variant: "alert",
		},
		{ type: "divider" },
		{ type: "section", text: "Groups" },
		groups.length > 0
			? {
					type: "table",
					columns: [
						{ key: "label", label: "Group" },
						{ key: "id", label: "ID" },
						{ key: "collections", label: "Collections" },
						{ key: "maxAction", label: "Max action" },
						{ key: "taxonomyFilter", label: "Taxonomy scope" },
					],
					rows: groupRows,
				}
			: { type: "context", text: "No groups defined yet -- add one below." },
		{
			type: "form",
			block_id: "new_group",
			fields: [
				{ type: "text_input", action_id: "id", label: "Group ID (slug, e.g. academy-lead)" },
				{ type: "text_input", action_id: "label", label: "Label (e.g. Academy Lead)" },
				{ type: "text_input", action_id: "collections", label: "Collections (comma-separated, e.g. squads,players,events)" },
				{
					type: "select",
					action_id: "maxAction",
					label: "Max action",
					options: [
						{ label: "Read only", value: "read" },
						{ label: "Read + write", value: "write" },
						{ label: "Read + write + publish", value: "publish" },
						{ label: "Delete (highest -- use sparingly)", value: "delete" },
					],
				},
				{ type: "text_input", action_id: "taxonomy", label: "Taxonomy filter name (optional, e.g. section)" },
				{ type: "text_input", action_id: "termIds", label: "Taxonomy term ids (comma-separated, optional)" },
				{ type: "text_input", action_id: "description", label: "Description (optional)" },
			],
			submit: { label: "Save group", action_id: "save_group" },
		},
		{ type: "divider" },
		{ type: "section", text: "Assignments" },
		assignmentRows.length > 0
			? {
					type: "table",
					columns: [
						{ key: "userId", label: "User ID" },
						{ key: "groupId", label: "Group" },
						{ key: "remove", label: "" },
					],
					rows: assignmentRows,
				}
			: { type: "context", text: "No editors assigned to a group yet." },
		{
			type: "form",
			block_id: "new_assignment",
			fields: [
				{ type: "text_input", action_id: "userId", label: "EmDash user ID" },
				{
					type: "select",
					action_id: "groupId",
					label: "Group",
					options: groups.map((g) => ({ label: g.label, value: g.id })),
				},
			],
			submit: { label: "Assign", action_id: "assign_user" },
		},
	];
}
