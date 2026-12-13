// Pure policy engine for MatchSheet Roles (SPEC M5).
//
// No EmDash imports: everything here is plain data in, decision out, so the
// rules can be unit-tested without a sandbox and the hooks, routes and admin
// page all share one answer to "may this person do this?".
//
// What the rules cover, and what they cannot:
// - Saves (`content:beforeSave`) and publication changes
//   (`content:beforePublish`, `beforeUnpublish`, `beforeSchedule`) carry the
//   acting user in EmDash 1.5, so they can be scoped per group.
// - Deletes (`content:beforeDelete`) carry no actor, so they cannot be scoped
//   per person. Reading has no hook at all, so nothing here hides content.

/** EmDash's built-in role levels (from @emdash-cms/auth). */
export const ROLE = {
	SUBSCRIBER: 10,
	CONTRIBUTOR: 20,
	AUTHOR: 30,
	EDITOR: 40,
	ADMIN: 50,
} as const;

/** Longest reason EmDash accepts from a sandboxed plugin, in code points. */
export const MAX_REASON_LENGTH = 500;

/** A named group of people (staff or volunteers) and the collections they may touch. */
export interface RoleGroup {
	/** Stable slug, e.g. "academy". Used as the storage key. */
	id: string;
	/** Name shown to editors, e.g. "Academy". */
	label: string;
	/** Collections members may create and edit entries in. */
	write: string[];
	/** Collections members may publish, unpublish and schedule. */
	publish: string[];
	/** Optional note for admins: why the group exists. */
	description?: string;
}

/** One user's membership of one group, keyed by EmDash user ID. */
export interface Assignment {
	userId: string;
	groupId: string;
}

/** The acting user as EmDash passes it to content hooks. */
export interface Actor {
	id: string;
	role: number;
	source?: string;
}

export type PublishAction = "publish" | "unpublish" | "schedule";

export type Decision =
	/** No actor: an internal write (seed, import, scheduler, another plugin). */
	| { kind: "internal" }
	/** EmDash Admin (role 50 or above): never restricted. */
	| { kind: "admin" }
	| { kind: "allow"; groupId: string }
	| { kind: "deny"; reason: string };

const SLUG_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;

/** Groups the user belongs to, in the order the groups are stored. */
export function groupsForUser(groups: RoleGroup[], assignments: Assignment[], userId: string): RoleGroup[] {
	const ids = new Set(assignments.filter((a) => a.userId === userId).map((a) => a.groupId));
	return groups.filter((g) => ids.has(g.id));
}

function decide(
	actor: Actor | undefined,
	collection: string,
	groups: RoleGroup[],
	assignments: Assignment[],
	pick: (g: RoleGroup) => string[],
	describe: (labels: string, allowed: string[]) => string,
): Decision {
	if (!actor) return { kind: "internal" };
	if (actor.role >= ROLE.ADMIN) return { kind: "admin" };
	const mine = groupsForUser(groups, assignments, actor.id);
	const granting = mine.find((g) => pick(g).includes(collection));
	if (granting) return { kind: "allow", groupId: granting.id };
	if (mine.length === 0) {
		return {
			kind: "deny",
			reason: clampReason(
				`MatchSheet Roles: you are not in any group, so you cannot change "${collection}". Ask a site admin to add you to a group.`,
			),
		};
	}
	const labels = mine.map((g) => g.label).join(", ");
	const allowed = [...new Set(mine.flatMap(pick))].sort();
	return { kind: "deny", reason: clampReason(describe(labels, allowed)) };
}

/** May this actor create or edit an entry in `collection`? */
export function decideSave(
	actor: Actor | undefined,
	collection: string,
	groups: RoleGroup[],
	assignments: Assignment[],
): Decision {
	return decide(actor, collection, groups, assignments, (g) => g.write, (labels, allowed) =>
		`MatchSheet Roles: you cannot save entries in "${collection}". Your groups (${labels}) can save in: ${
			allowed.length > 0 ? allowed.join(", ") : "no collections"
		}. Ask a site admin if you need access.`,
	);
}

/** May this actor publish, unpublish or schedule an entry in `collection`? */
export function decidePublish(
	action: PublishAction,
	actor: Actor | undefined,
	collection: string,
	groups: RoleGroup[],
	assignments: Assignment[],
): Decision {
	return decide(actor, collection, groups, assignments, (g) => g.publish, (labels, allowed) =>
		`MatchSheet Roles: you cannot ${action} entries in "${collection}". Your groups (${labels}) can ${action} in: ${
			allowed.length > 0 ? allowed.join(", ") : "no collections"
		}. Ask a site admin if you need access.`,
	);
}

/**
 * Make a reason safe for EmDash: no control characters, trimmed, and at most
 * 500 code points (EmDash counts code points and rejects anything longer).
 */
export function clampReason(text: string): string {
	let cleaned = "";
	for (const ch of text) {
		const code = ch.codePointAt(0) ?? 0;
		cleaned += code < 32 || code === 127 ? " " : ch;
	}
	const points = [...cleaned.trim()];
	if (points.length <= MAX_REASON_LENGTH) return points.join("");
	return `${points.slice(0, MAX_REASON_LENGTH - 1).join("").trimEnd()}…`;
}

/** Split "news, Events ,academy" into unique, lower-case collection slugs. */
export function parseCollectionList(value: unknown): string[] {
	if (typeof value !== "string") return [];
	const out = new Set<string>();
	for (const part of value.split(",")) {
		const slug = part.trim().toLowerCase();
		if (slug) out.add(slug);
	}
	return [...out];
}

export type GroupInput = {
	id?: unknown;
	label?: unknown;
	write?: unknown;
	publish?: unknown;
	description?: unknown;
};

/**
 * Validate and normalise untrusted group input (from a route or a Block Kit
 * form). Collection lists may be arrays or comma-separated strings.
 */
export function parseGroup(input: GroupInput): { ok: true; group: RoleGroup } | { ok: false; errors: string[] } {
	const errors: string[] = [];
	const id = typeof input.id === "string" ? input.id.trim().toLowerCase() : "";
	const label = typeof input.label === "string" ? input.label.trim() : "";
	const toList = (v: unknown): string[] =>
		Array.isArray(v) ? parseCollectionList(v.filter((x) => typeof x === "string").join(",")) : parseCollectionList(v);
	const write = toList(input.write);
	const publish = toList(input.publish);
	const description = typeof input.description === "string" ? input.description.trim() : "";

	if (!SLUG_PATTERN.test(id)) {
		errors.push("Group ID must start with a letter and use only lower-case letters, digits, - or _ (up to 64).");
	}
	if (label.length === 0 || label.length > 80) errors.push("Group name must be 1 to 80 characters.");
	for (const slug of [...write, ...publish]) {
		if (!SLUG_PATTERN.test(slug)) errors.push(`"${slug}" is not a valid collection slug.`);
	}
	if (write.length === 0 && publish.length === 0) {
		errors.push("Give the group at least one collection to save or publish in.");
	}
	if (description.length > 500) errors.push("Description must be 500 characters or fewer.");
	if (errors.length > 0) return { ok: false, errors };

	const group: RoleGroup = { id, label, write, publish };
	if (description) group.description = description;
	return { ok: true, group };
}

/**
 * Warnings for a valid but probably mistaken group. Publishing a collection
 * the group cannot save in is allowed, but it is rarely what an admin means.
 */
export function groupWarnings(group: RoleGroup): string[] {
	const warnings: string[] = [];
	const notWritable = group.publish.filter((c) => !group.write.includes(c));
	if (notWritable.length > 0) {
		warnings.push(`Members can publish but not save in: ${notWritable.join(", ")}.`);
	}
	return warnings;
}

/** Storage key for an assignment. User IDs are opaque, so join with a separator they cannot contain in practice. */
export function assignmentKey(userId: string, groupId: string): string {
	return `${groupId}::${userId}`;
}
