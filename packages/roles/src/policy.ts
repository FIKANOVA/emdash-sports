// policy.ts — pure, framework-free policy engine for emdash-roles.
//
// This is deliberately isolated from src/plugin.ts (the EmDash wiring) so it
// can be unit-tested without any sandbox/host context, and so the "what does
// this config actually allow" question has one unambiguous answer that both
// the plugin's own routes and its hook-based enforcement call into.
//
// BUILD_PLAN.md M4 / SPEC.md §4.5: "collection- and taxonomy-scoped roles
// layered on top of EmDash's global Admin/Editor/Author/Contributor... config
// maps role/group to collections it can read/write/publish, e.g. Academy Lead
// -> squads/players/events filtered to the academy section."
//
// IMPORTANT — read before assuming this closes every gap: this engine can
// only be *consulted* by code that actually runs it. EmDash's own admin UI,
// REST API and MCP server dispatch content mutations through core middleware
// that has no plugin extension point for authorization -- confirmed against
// docs.emdashcms.com (hooks reference, capabilities reference, admin-panel
// architecture notes) during M4 research: the only fixed gate is EmDash's
// five built-in global roles (Subscriber/Contributor/Author/Editor/Admin),
// and content:beforeSave/beforeDelete hook events carry no actor/user field.
// See README.md's "What this plugin cannot do" section for the full,
// deliberately blunt writeup of the enforcement boundary and the
// operational mitigation (assign faction leads EmDash's own narrowest
// matching global role, then use this plugin to scope which of *their own*
// content shows up in group-aware surfaces and to police the routes/tools
// that do call into it).

export type Action = "read" | "write" | "publish" | "delete";

/** A named permission group -- the thing an editor is assigned to, not an
 * EmDash user account itself. Mirrors SPEC.md's "Academy Lead", "Legends
 * Editor", "Store Manager" examples. */
export interface RoleGroup {
	/** Stable id (slug), e.g. "academy-lead". Used as the storage key. */
	id: string;
	/** Human label shown in the admin UI, e.g. "Academy Lead". */
	label: string;
	/** Collections this group may act on. Empty array = no collections
	 * (a group with only a taxonomy filter and no collections is inert by
	 * design -- there is nothing to scope without at least one collection). */
	collections: string[];
	/** Highest action this group may perform on its collections. Actions
	 * below the ceiling in the ACTION_ORDER below are also implied (write
	 * implies read; publish implies write+read; delete implies all three
	 * below it) -- but nothing below a "delete" ceiling ever grants delete
	 * itself (see actionAllowed's comment for the exact asymmetry). */
	maxAction: Action;
	/** Optional taxonomy-term scoping: if set, the group may only act on
	 * entries carrying at least one of these terms in the named taxonomy.
	 * Entries with no terms in this taxonomy at all are NOT scoped by this
	 * group (fail-closed -- see entryInScope). */
	taxonomyFilter?: {
		taxonomy: string;
		termIds: string[];
	};
	/** Free-text note for the admin UI (why this group exists). */
	description?: string;
}

/** An editor's membership in a group. One user can belong to multiple
 * groups; effective permission is the union across all their groups
 * (a user assigned to both "Academy Lead" and "Legends Editor" can act on
 * either scope). */
export interface Assignment {
	userId: string;
	groupId: string;
}

/** The minimal shape of a content entry this engine needs to decide
 * taxonomy-filtered scope. Kept narrow on purpose -- callers pass in
 * whatever they already fetched, no re-fetch inside the engine. */
export interface ScopableEntry {
	collection: string;
	/** Term ids attached to this entry in the group's configured taxonomy,
	 * if any were resolved by the caller. Absent/empty = entry carries no
	 * terms in that taxonomy. */
	termIds?: string[];
}

const ACTION_ORDER: Record<Action, number> = {
	read: 0,
	write: 1,
	publish: 2,
	delete: 3,
};

/** Does `maxAction` cover `requested`? Delete sits above publish as the top
 * rung, but granting it is asymmetric on purpose: requesting "delete" is
 * only satisfied by a maxAction of exactly "delete" (a group ceilinged at
 * "publish" cannot delete, matching SPEC.md's implied caution around scoped
 * groups getting delete rights -- deletion is the one EmDash core action
 * with no undo path for the plugin to audit after the fact) -- but a group
 * that IS ceilinged at "delete" still implies read/write/publish below it,
 * same as any other rung ("this group can delete" obviously also means
 * "this group can view/edit/publish"). So the only asymmetry is: nothing
 * below "delete" ever grants "delete"; "delete" grants everything below it. */
export function actionAllowed(maxAction: Action, requested: Action): boolean {
	if (requested === "delete") return maxAction === "delete";
	return ACTION_ORDER[maxAction] >= ACTION_ORDER[requested];
}

/** Is `entry` inside `group`'s taxonomy scope? Fail-closed: if the group
 * declares a taxonomyFilter, an entry with no resolved terms in that
 * taxonomy is OUT of scope, not in. A group with no taxonomyFilter at all
 * scopes its whole collection list unconditionally. */
export function entryInScope(group: RoleGroup, entry: ScopableEntry): boolean {
	if (!group.collections.includes(entry.collection)) return false;
	if (!group.taxonomyFilter) return true;
	const entryTerms = entry.termIds ?? [];
	if (entryTerms.length === 0) return false;
	return entryTerms.some((t) => group.taxonomyFilter?.termIds.includes(t));
}

export interface PolicyDecision {
	allowed: boolean;
	/** Which group (if any) granted the decision -- useful for audit
	 * logging and for the admin UI's "why was this denied" explanation. */
	grantedBy?: string;
	reason?: string;
}

/** Core decision function: given a user's group memberships and a requested
 * action on an entry, decide allow/deny. Denies by default (no group, or no
 * group covers the entry/action, = deny) -- fail-closed, matching
 * SPEC.md §4.5's "riskiest plugin to get right, ships with tests for every
 * deny path." */
export function evaluate(
	groups: RoleGroup[],
	assignments: Assignment[],
	userId: string,
	entry: ScopableEntry,
	action: Action,
): PolicyDecision {
	const userGroupIds = new Set(assignments.filter((a) => a.userId === userId).map((a) => a.groupId));
	if (userGroupIds.size === 0) {
		return { allowed: false, reason: "user has no emdash-roles group assignment" };
	}

	for (const group of groups) {
		if (!userGroupIds.has(group.id)) continue;
		if (!entryInScope(group, entry)) continue;
		if (!actionAllowed(group.maxAction, action)) continue;
		return { allowed: true, grantedBy: group.id };
	}

	return { allowed: false, reason: "no assigned group covers this collection/scope/action" };
}

/** Convenience: every collection a user's groups grant *any* access to,
 * union across groups. Used to drive "which collections should this group's
 * admin surface show" without re-deriving the set inline everywhere. */
export function collectionsForUser(groups: RoleGroup[], assignments: Assignment[], userId: string): string[] {
	const userGroupIds = new Set(assignments.filter((a) => a.userId === userId).map((a) => a.groupId));
	const out = new Set<string>();
	for (const group of groups) {
		if (!userGroupIds.has(group.id)) continue;
		for (const c of group.collections) out.add(c);
	}
	return [...out];
}

/** Validates a RoleGroup shape beyond what a Zod schema alone would catch --
 * e.g. an empty collections list combined with a taxonomyFilter is
 * ALWAYS-DENY (entryInScope's first check requires collections.includes),
 * which is very likely an editor mistake, not intent. Returns a list of
 * human-readable problems; empty = valid. Used by the admin route before
 * accepting a group edit, so misconfigured groups don't silently grant
 * nothing while looking configured. */
export function lintGroup(group: RoleGroup): string[] {
	const problems: string[] = [];
	if (group.collections.length === 0) {
		problems.push("Group has no collections -- it will never match any entry.");
	}
	if (group.taxonomyFilter && group.taxonomyFilter.termIds.length === 0) {
		problems.push("Taxonomy filter is set but has no term ids -- this group will match nothing (fail-closed).");
	}
	if (!group.label.trim()) {
		problems.push("Group label is empty.");
	}
	return problems;
}
