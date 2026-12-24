// Block Kit admin page for MatchSheet Roles: groups, assignments and the
// recent audit log. The host renders the JSON; no plugin code runs in the
// browser. Shapes follow @emdash-cms/blocks 1.5 (not a dependency here, so
// the few shapes used are typed loosely below and validated by the host).
import type { PluginContext } from "emdash/plugin";
import { groupWarnings, parseGroup, type RoleGroup } from "./policy";
import {
	deleteAssignment,
	deleteGroup,
	loadPolicy,
	recentAudit,
	saveAssignment,
	saveGroup,
	type AuditEntry,
} from "./store";

/** A Block Kit block. Left open: the host validates every response. */
type Block = { type: string } & Record<string, unknown>;

interface BlockResponse {
	blocks: Block[];
	toast?: { message: string; type: "success" | "error" | "info" };
}

type Interaction =
	| { type: "page_load" }
	| { type: "block_action"; action_id: string; value?: unknown }
	| { type: "form_submit"; action_id: string; values: Record<string, unknown> };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate the untrusted interaction the admin route receives. */
export function parseInteraction(input: unknown): Interaction | null {
	if (!isRecord(input) || typeof input.type !== "string") return null;
	if (input.type === "page_load") return { type: "page_load" };
	if (typeof input.action_id !== "string") return null;
	if (input.type === "block_action") return { type: "block_action", action_id: input.action_id, value: input.value };
	if (input.type === "form_submit" && isRecord(input.values)) {
		return { type: "form_submit", action_id: input.action_id, values: input.values };
	}
	return null;
}

const LIMITS_TEXT =
	"This plugin limits who can save and publish in each collection. It does not hide content: every editor can still see every collection. It does not scope deletes: EmDash gives plugins no way to know who is deleting. Give scoped volunteers the Contributor or Author role, which cannot delete other people's entries.";

/** Accounts are read 100 at a time, up to this many pages. */
const MAX_USER_PAGES = 10;

/**
 * Names for the people in groups, by user ID. Accounts are read in pages, not
 * one by one: on Cloudflare EmDash stops a sandboxed plugin after 30 calls.
 */
async function userLabels(ctx: PluginContext, ids: ReadonlySet<string>): Promise<Map<string, string>> {
	const labels = new Map<string, string>();
	let cursor: string | undefined;
	let complete = false;
	for (let page = 0; ctx.users && page < MAX_USER_PAGES && labels.size < ids.size && !complete; page += 1) {
		const result = await ctx.users.list({ limit: 100, cursor });
		for (const user of result.items) {
			if (ids.has(user.id)) labels.set(user.id, user.name ? `${user.name} <${user.email}>` : user.email);
		}
		cursor = result.nextCursor;
		complete = !cursor;
	}
	// Only say an account is gone when every account was read.
	for (const id of ids) if (!labels.has(id)) labels.set(id, complete ? `${id} (not found)` : id);
	return labels;
}

function auditRow(entry: AuditEntry & { id: string }): Record<string, unknown> {
	return {
		when: entry.createdAt,
		kind: entry.kind,
		action: entry.action,
		collection: entry.collection,
		user: entry.userId ?? "(none)",
		reason: entry.reason ?? "",
	};
}

export async function renderPage(ctx: PluginContext): Promise<Block[]> {
	const { groups, assignments } = await loadPolicy(ctx);
	const audit = await recentAudit(ctx, { limit: 20 });
	const users = await userLabels(ctx, new Set(assignments.map((a) => a.userId)));
	const groupLabel = new Map(groups.map((g) => [g.id, g.label]));

	const assignmentRows: Record<string, unknown>[] = [];
	for (const a of assignments) {
		assignmentRows.push({
			user: users.get(a.userId) ?? a.userId,
			group: groupLabel.get(a.groupId) ?? `${a.groupId} (deleted)`,
			action: {
				type: "button",
				action_id: "remove_assignment",
				label: "Remove",
				style: "danger",
				value: { userId: a.userId, groupId: a.groupId },
			},
		});
	}

	const blocks: Block[] = [
		{ type: "header", text: "MatchSheet Roles" },
		{ type: "banner", title: "What this plugin does not do", description: LIMITS_TEXT, variant: "alert" },
		{ type: "header", text: "Groups" },
		{
			type: "table",
			block_id: "groups",
			page_action_id: "groups_page",
			empty_text: "No groups yet. Add one below.",
			columns: [
				{ key: "label", label: "Group" },
				{ key: "id", label: "ID", format: "code" },
				{ key: "write", label: "Can save in" },
				{ key: "publish", label: "Can publish in" },
				{ key: "action", label: "", format: "element" },
			],
			rows: groups.map((g: RoleGroup) => ({
				label: g.label,
				id: g.id,
				write: g.write.join(", ") || "(none)",
				publish: g.publish.join(", ") || "(none)",
				action: {
					type: "button",
					action_id: "delete_group",
					label: "Delete",
					style: "danger",
					value: g.id,
					confirm: {
						title: `Delete "${g.label}"?`,
						text: "Its members lose the access this group gave them.",
						confirm: "Delete",
						deny: "Cancel",
						style: "danger",
					},
				},
			})),
		},
		{
			type: "form",
			block_id: "group_form",
			fields: [
				{ type: "text_input", action_id: "id", label: "Group ID (for example: academy)" },
				{ type: "text_input", action_id: "label", label: "Group name (for example: Academy)" },
				{ type: "text_input", action_id: "write", label: "Collections members can save in (comma-separated)" },
				{ type: "text_input", action_id: "publish", label: "Collections members can publish in (comma-separated)" },
				{ type: "text_input", action_id: "description", label: "Note (optional)", multiline: true },
			],
			submit: { label: "Save group", action_id: "save_group" },
		},
		{ type: "context", text: "Saving a group with an existing ID replaces it." },
		{ type: "header", text: "Members" },
		{
			type: "table",
			block_id: "assignments",
			page_action_id: "assignments_page",
			empty_text: "Nobody is in a group yet.",
			columns: [
				{ key: "user", label: "User" },
				{ key: "group", label: "Group" },
				{ key: "action", label: "", format: "element" },
			],
			rows: assignmentRows,
		},
	];

	if (groups.length > 0) {
		blocks.push({
			type: "form",
			block_id: "assign_form",
			fields: [
				{ type: "text_input", action_id: "user", label: "User email or EmDash user ID" },
				{
					type: "select",
					action_id: "groupId",
					label: "Group",
					options: groups.map((g) => ({ label: g.label, value: g.id })),
					initial_value: groups[0]?.id,
				},
			],
			submit: { label: "Add to group", action_id: "assign_user" },
		});
	} else {
		blocks.push({ type: "context", text: "Create a group before adding members." });
	}

	blocks.push(
		{ type: "header", text: "Recent audit entries" },
		{
			type: "context",
			text: "Saves and publication changes with no signed-in user (seeding, imports, the scheduler) pass and are logged here, as are rejected saves and cancelled publication changes.",
		},
		{
			type: "table",
			block_id: "audit",
			page_action_id: "audit_page",
			empty_text: "Nothing logged yet.",
			columns: [
				{ key: "when", label: "When", format: "relative_time" },
				{ key: "kind", label: "Kind", format: "badge" },
				{ key: "action", label: "Action" },
				{ key: "collection", label: "Collection" },
				{ key: "user", label: "User ID" },
				{ key: "reason", label: "Reason" },
			],
			rows: audit.map(auditRow),
		},
	);
	return blocks;
}

async function respond(ctx: PluginContext, toast?: BlockResponse["toast"]): Promise<BlockResponse> {
	const blocks = await renderPage(ctx);
	return toast ? { blocks, toast } : { blocks };
}

/** Resolve "email or ID" to an EmDash user ID, using users:read. */
async function resolveUserId(ctx: PluginContext, raw: string): Promise<string | null> {
	const value = raw.trim();
	if (!value || !ctx.users) return null;
	const user = value.includes("@") ? await ctx.users.getByEmail(value) : await ctx.users.get(value);
	return user?.id ?? null;
}

export async function handleAdmin(input: unknown, ctx: PluginContext): Promise<BlockResponse> {
	const interaction = parseInteraction(input);
	if (!interaction || interaction.type === "page_load") return respond(ctx);

	if (interaction.type === "form_submit" && interaction.action_id === "save_group") {
		const parsed = parseGroup(interaction.values);
		if (!parsed.ok) return respond(ctx, { type: "error", message: parsed.errors.join(" ") });
		await saveGroup(ctx, parsed.group);
		const warnings = groupWarnings(parsed.group);
		return respond(
			ctx,
			warnings.length > 0
				? { type: "info", message: `Saved "${parsed.group.label}". ${warnings.join(" ")}` }
				: { type: "success", message: `Saved "${parsed.group.label}".` },
		);
	}

	if (interaction.type === "form_submit" && interaction.action_id === "assign_user") {
		const groupId = typeof interaction.values.groupId === "string" ? interaction.values.groupId : "";
		const { groups } = await loadPolicy(ctx);
		const group = groups.find((g) => g.id === groupId);
		if (!group) return respond(ctx, { type: "error", message: "Pick a group that exists." });
		const userId = await resolveUserId(ctx, typeof interaction.values.user === "string" ? interaction.values.user : "");
		if (!userId) return respond(ctx, { type: "error", message: "No EmDash user has that email or ID." });
		await saveAssignment(ctx, { userId, groupId });
		return respond(ctx, { type: "success", message: `Added to "${group.label}".` });
	}

	if (interaction.type === "block_action" && interaction.action_id === "delete_group") {
		if (typeof interaction.value !== "string") return respond(ctx, { type: "error", message: "Unknown group." });
		const result = await deleteGroup(ctx, interaction.value);
		return respond(ctx, {
			type: result.deleted ? "success" : "error",
			message: result.deleted ? `Group deleted; ${result.removedAssignments} membership(s) removed.` : "That group no longer exists.",
		});
	}

	if (interaction.type === "block_action" && interaction.action_id === "remove_assignment") {
		const value = interaction.value;
		if (!isRecord(value) || typeof value.userId !== "string" || typeof value.groupId !== "string") {
			return respond(ctx, { type: "error", message: "Unknown membership." });
		}
		const removed = await deleteAssignment(ctx, value.userId, value.groupId);
		return respond(ctx, removed ? { type: "success", message: "Membership removed." } : { type: "error", message: "That membership no longer exists." });
	}

	return respond(ctx);
}

