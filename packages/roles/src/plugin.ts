// MatchSheet Roles: who can save and publish in which collections (SPEC M5).
//
// Enforcement uses EmDash 1.5 hooks that carry the acting user:
// - content:beforeSave rejects a save by returning a SandboxHookErrorEnvelope
//   (code SAVE_REJECTED, reason up to 500 characters). EmDash turns it into
//   a SAVE_REJECTED API error for the admin, REST API, MCP and visual editor.
// - content:beforePublish, beforeUnpublish and beforeSchedule cancel by
//   returning { cancel: true, reason }.
// Both hooks keep the default errorPolicy "abort": with "continue", EmDash
// would log a rejection and carry on with the save.
//
// Limits, stated plainly: there is no read hook, so nothing is hidden, and
// content:beforeDelete has no actor, so deletes are not scoped per person.
import type { ContentPolicyEvent, PluginContext, SandboxHookErrorEnvelope, SandboxedPlugin } from "emdash/plugin";
import { handleAdmin } from "./admin";
import {
	decidePublish,
	decideSave,
	groupWarnings,
	parseGroup,
	type Actor,
	type Decision,
	type PublishAction,
} from "./policy";
import {
	deleteAssignment,
	deleteGroup,
	loadPolicy,
	recentAudit,
	recordAudit,
	saveAssignment,
	saveGroup,
	type AuditKind,
} from "./store";

function saveRejected(reason: string): SandboxHookErrorEnvelope {
	return { __emdashSandboxHookResult: true, version: 1, error: { code: "SAVE_REJECTED", reason } };
}

function entryId(content: Record<string, unknown>): string | undefined {
	return typeof content.id === "string" ? content.id : undefined;
}

async function checkPublication(action: PublishAction, event: ContentPolicyEvent, ctx: PluginContext) {
	const { groups, assignments } = await loadPolicy(ctx);
	const actor: Actor | undefined = event.actor;
	const decision: Decision = decidePublish(action, actor, event.collection, groups, assignments);
	if (decision.kind === "internal") {
		await recordAudit(ctx, {
			kind: "internal-publish",
			action,
			collection: event.collection,
			entryId: entryId(event.content),
			source: event.origin.source,
		});
		return;
	}
	if (decision.kind === "deny") {
		await recordAudit(ctx, {
			kind: "publish-cancelled",
			action,
			collection: event.collection,
			entryId: entryId(event.content),
			userId: actor?.id,
			role: actor?.role,
			source: event.origin.source,
			reason: decision.reason,
		});
		return { cancel: true as const, reason: decision.reason };
	}
	return;
}

// -- Input helpers for the JSON routes ----------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(input: unknown, key: string): string | null {
	if (!isRecord(input)) return null;
	const value = input[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

class RouteInputError extends Error {
	override name = "RouteInputError";
}

const AUDIT_KINDS: readonly AuditKind[] = ["internal-save", "save-rejected", "internal-publish", "publish-cancelled"];

const plugin: SandboxedPlugin = {
	hooks: {
		"content:beforeSave": {
			errorPolicy: "abort",
			handler: async (event, ctx) => {
				const { groups, assignments } = await loadPolicy(ctx);
				const decision = decideSave(event.actor, event.collection, groups, assignments);
				if (decision.kind === "internal") {
					await recordAudit(ctx, {
						kind: "internal-save",
						action: "save",
						collection: event.collection,
						entryId: event.id,
					});
					return;
				}
				if (decision.kind === "deny") {
					await recordAudit(ctx, {
						kind: "save-rejected",
						action: "save",
						collection: event.collection,
						entryId: event.id,
						userId: event.actor?.id,
						role: event.actor?.role,
						source: event.actor?.source,
						reason: decision.reason,
					});
					return saveRejected(decision.reason);
				}
				return;
			},
		},
		"content:beforePublish": {
			errorPolicy: "abort",
			handler: (event, ctx) => checkPublication("publish", event, ctx),
		},
		"content:beforeUnpublish": {
			errorPolicy: "abort",
			handler: (event, ctx) => checkPublication("unpublish", event, ctx),
		},
		"content:beforeSchedule": {
			errorPolicy: "abort",
			handler: (event, ctx) => checkPublication("schedule", event, ctx),
		},
	},

	// Every route is private (EmDash's default): only signed-in users with
	// the plugins:manage permission, in practice Admins, can call them.
	routes: {
		admin: {
			handler: async (routeCtx, ctx) => handleAdmin(routeCtx.input, ctx),
		},

		"groups/list": {
			handler: async (_routeCtx, ctx) => ({ groups: (await loadPolicy(ctx)).groups }),
		},

		"groups/save": {
			handler: async (routeCtx, ctx) => {
				const parsed = parseGroup(isRecord(routeCtx.input) ? routeCtx.input : {});
				if (!parsed.ok) throw new RouteInputError(parsed.errors.join(" "));
				await saveGroup(ctx, parsed.group);
				return { group: parsed.group, warnings: groupWarnings(parsed.group) };
			},
		},

		"groups/delete": {
			handler: async (routeCtx, ctx) => {
				const id = stringField(routeCtx.input, "id");
				if (!id) throw new RouteInputError("Send the group id to delete.");
				return deleteGroup(ctx, id);
			},
		},

		"assignments/list": {
			handler: async (_routeCtx, ctx) => ({ assignments: (await loadPolicy(ctx)).assignments }),
		},

		"assignments/save": {
			handler: async (routeCtx, ctx) => {
				const userId = stringField(routeCtx.input, "userId");
				const groupId = stringField(routeCtx.input, "groupId");
				if (!userId || !groupId) throw new RouteInputError("Send userId and groupId.");
				const { groups } = await loadPolicy(ctx);
				if (!groups.some((g) => g.id === groupId)) throw new RouteInputError(`Group "${groupId}" does not exist.`);
				if (ctx.users && !(await ctx.users.get(userId))) throw new RouteInputError(`User "${userId}" does not exist.`);
				await saveAssignment(ctx, { userId, groupId });
				return { assignment: { userId, groupId } };
			},
		},

		"assignments/delete": {
			handler: async (routeCtx, ctx) => {
				const userId = stringField(routeCtx.input, "userId");
				const groupId = stringField(routeCtx.input, "groupId");
				if (!userId || !groupId) throw new RouteInputError("Send userId and groupId.");
				return { deleted: await deleteAssignment(ctx, userId, groupId) };
			},
		},

		"audit/list": {
			handler: async (routeCtx, ctx) => {
				const kind = stringField(routeCtx.input, "kind");
				const collection = stringField(routeCtx.input, "collection");
				const rawLimit = isRecord(routeCtx.input) ? routeCtx.input.limit : undefined;
				const limit = typeof rawLimit === "number" && Number.isInteger(rawLimit) ? rawLimit : undefined;
				if (kind && !AUDIT_KINDS.includes(kind as AuditKind)) throw new RouteInputError(`Unknown audit kind "${kind}".`);
				return {
					entries: await recentAudit(ctx, {
						kind: (kind as AuditKind | null) ?? undefined,
						collection: collection ?? undefined,
						limit,
					}),
				};
			},
		},

		// Ask the same question the hooks ask, without saving anything.
		check: {
			handler: async (routeCtx, ctx) => {
				const userId = stringField(routeCtx.input, "userId");
				const collection = stringField(routeCtx.input, "collection");
				const action = stringField(routeCtx.input, "action") ?? "save";
				if (!userId || !collection) throw new RouteInputError("Send userId and collection.");
				if (!["save", "publish", "unpublish", "schedule"].includes(action)) {
					throw new RouteInputError(`Unknown action "${action}".`);
				}
				const user = ctx.users ? await ctx.users.get(userId) : null;
				if (!user) throw new RouteInputError(`User "${userId}" does not exist.`);
				const { groups, assignments } = await loadPolicy(ctx);
				const actor: Actor = { id: user.id, role: user.role };
				const decision =
					action === "save"
						? decideSave(actor, collection, groups, assignments)
						: decidePublish(action as PublishAction, actor, collection, groups, assignments);
				return { decision };
			},
		},
	},
};

export default plugin;
