// Storage access for groups, assignments and the audit log.
// Collections are declared in emdash-plugin.jsonc; this file is the only
// place that knows their names.
import type { PluginContext } from "emdash/plugin";
import { assignmentKey, type Assignment, type RoleGroup } from "./policy";

/** Safety stop for paginated reads: 100 rows a page, so up to 5,000 rows. */
const MAX_PAGES = 50;

async function readAll<T>(ctx: PluginContext, collection: "groups" | "assignments"): Promise<T[]> {
	const out: T[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const result = await ctx.storage[collection].query({ limit: 100, cursor });
		for (const item of result.items) out.push(item.data as T);
		if (!result.hasMore || !result.cursor) break;
		cursor = result.cursor;
	}
	return out;
}

export function loadGroups(ctx: PluginContext): Promise<RoleGroup[]> {
	return readAll<RoleGroup>(ctx, "groups");
}

export function loadAssignments(ctx: PluginContext): Promise<Assignment[]> {
	return readAll<Assignment>(ctx, "assignments");
}

export async function loadPolicy(ctx: PluginContext): Promise<{ groups: RoleGroup[]; assignments: Assignment[] }> {
	const [groups, assignments] = await Promise.all([loadGroups(ctx), loadAssignments(ctx)]);
	return { groups, assignments };
}

export async function saveGroup(ctx: PluginContext, group: RoleGroup): Promise<void> {
	await ctx.storage.groups.put(group.id, group);
}

/** Delete a group and every assignment that points at it. */
export async function deleteGroup(ctx: PluginContext, groupId: string): Promise<{ deleted: boolean; removedAssignments: number }> {
	const deleted = await ctx.storage.groups.delete(groupId);
	const orphaned = (await loadAssignments(ctx)).filter((a) => a.groupId === groupId);
	const removedAssignments =
		orphaned.length > 0 ? await ctx.storage.assignments.deleteMany(orphaned.map((a) => assignmentKey(a.userId, a.groupId))) : 0;
	return { deleted, removedAssignments };
}

export async function saveAssignment(ctx: PluginContext, assignment: Assignment): Promise<void> {
	await ctx.storage.assignments.put(assignmentKey(assignment.userId, assignment.groupId), assignment);
}

export function deleteAssignment(ctx: PluginContext, userId: string, groupId: string): Promise<boolean> {
	return ctx.storage.assignments.delete(assignmentKey(userId, groupId));
}

export type AuditKind = "internal-save" | "save-rejected" | "internal-publish" | "publish-cancelled";

export interface AuditEntry {
	kind: AuditKind;
	collection: string;
	/** Entry ID when EmDash supplied one (updates, publication changes). */
	entryId?: string;
	action: "save" | "publish" | "unpublish" | "schedule";
	userId?: string;
	role?: number;
	source?: string;
	reason?: string;
	createdAt: string;
}

export async function recordAudit(ctx: PluginContext, entry: Omit<AuditEntry, "createdAt">): Promise<void> {
	const createdAt = new Date().toISOString();
	const record: AuditEntry = { ...entry, createdAt };
	await ctx.storage.audit.put(`${createdAt}-${crypto.randomUUID()}`, record);
}

export async function recentAudit(
	ctx: PluginContext,
	options: { kind?: AuditKind; collection?: string; limit?: number } = {},
): Promise<Array<AuditEntry & { id: string }>> {
	const where: Record<string, string> = {};
	if (options.kind) where.kind = options.kind;
	if (options.collection) where.collection = options.collection;
	const result = await ctx.storage.audit.query({
		where: Object.keys(where).length > 0 ? where : undefined,
		orderBy: { createdAt: "desc" },
		limit: Math.min(Math.max(options.limit ?? 50, 1), 100),
	});
	return result.items.map((item) => ({ id: item.id, ...(item.data as AuditEntry) }));
}
