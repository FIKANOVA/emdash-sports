// policy.test.ts — plain node:test, same convention as emdash-sports's
// scoring.test.ts/standings.test.ts. Run with: npx tsx --test src/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	actionAllowed,
	collectionsForUser,
	entryInScope,
	evaluate,
	lintGroup,
	type Assignment,
	type RoleGroup,
} from "./policy";

// -- actionAllowed --------------------------------------------------------

test("actionAllowed: cumulative ceiling for read/write/publish", () => {
	assert.equal(actionAllowed("read", "read"), true);
	assert.equal(actionAllowed("read", "write"), false);
	assert.equal(actionAllowed("write", "read"), true);
	assert.equal(actionAllowed("write", "write"), true);
	assert.equal(actionAllowed("write", "publish"), false);
	assert.equal(actionAllowed("publish", "read"), true);
	assert.equal(actionAllowed("publish", "write"), true);
	assert.equal(actionAllowed("publish", "publish"), true);
});

test("actionAllowed: delete is NOT granted by any lower ceiling -- only a delete ceiling grants delete", () => {
	assert.equal(actionAllowed("publish", "delete"), false);
	assert.equal(actionAllowed("write", "delete"), false);
	assert.equal(actionAllowed("read", "delete"), false);
	assert.equal(actionAllowed("delete", "delete"), true);
});

test("actionAllowed: a delete ceiling still implies everything below it (delete is the top rung)", () => {
	assert.equal(actionAllowed("delete", "read"), true);
	assert.equal(actionAllowed("delete", "write"), true);
	assert.equal(actionAllowed("delete", "publish"), true);
});

// -- entryInScope ----------------------------------------------------------

const academyLead: RoleGroup = {
	id: "academy-lead",
	label: "Academy Lead",
	collections: ["squads", "players", "events"],
	maxAction: "publish",
	taxonomyFilter: { taxonomy: "section", termIds: ["academy"] },
};

const legendsEditor: RoleGroup = {
	id: "legends-editor",
	label: "Legends Editor",
	collections: ["squads", "players"],
	maxAction: "write",
	taxonomyFilter: { taxonomy: "section", termIds: ["legends"] },
};

const storeManager: RoleGroup = {
	id: "store-manager",
	label: "Store Manager",
	collections: ["products", "orders"],
	maxAction: "delete",
	// no taxonomyFilter -- unconditional scope over its collections
};

test("entryInScope: out of scope when collection not listed", () => {
	assert.equal(entryInScope(academyLead, { collection: "partners", termIds: ["academy"] }), false);
});

test("entryInScope: out of scope when entry has no terms in the filtered taxonomy (fail-closed)", () => {
	assert.equal(entryInScope(academyLead, { collection: "squads", termIds: [] }), false);
	assert.equal(entryInScope(academyLead, { collection: "squads" }), false);
});

test("entryInScope: in scope when entry carries a matching term", () => {
	assert.equal(entryInScope(academyLead, { collection: "squads", termIds: ["academy"] }), true);
});

test("entryInScope: out of scope when entry carries a DIFFERENT taxonomy term (1st XV, not academy)", () => {
	assert.equal(entryInScope(academyLead, { collection: "squads", termIds: ["first-xv"] }), false);
});

test("entryInScope: no taxonomyFilter means unconditional scope over the collection list", () => {
	assert.equal(entryInScope(storeManager, { collection: "products" }), true);
	assert.equal(entryInScope(storeManager, { collection: "products", termIds: [] }), true);
});

// -- evaluate (the actual deny-path suite SPEC.md/BUILD_PLAN.md demand) ----

const groups = [academyLead, legendsEditor, storeManager];
const assignments: Assignment[] = [
	{ userId: "user_academy", groupId: "academy-lead" },
	{ userId: "user_legends", groupId: "legends-editor" },
	{ userId: "user_multi", groupId: "academy-lead" },
	{ userId: "user_multi", groupId: "store-manager" },
];

test("DENY: user with no group assignment at all", () => {
	const decision = evaluate(groups, assignments, "user_nobody", { collection: "squads", termIds: ["academy"] }, "read");
	assert.equal(decision.allowed, false);
	assert.match(decision.reason ?? "", /no emdash-roles group assignment/);
});

test("DENY: user's group exists but the collection is out of scope", () => {
	// academy lead has no access to `partners`
	const decision = evaluate(groups, assignments, "user_academy", { collection: "partners" }, "read");
	assert.equal(decision.allowed, false);
});

test("DENY: user's group covers the collection but not this entry's taxonomy term (cross-scope attempt)", () => {
	// Academy Lead trying to edit a Legends-tagged squad entry
	const decision = evaluate(groups, assignments, "user_academy", { collection: "squads", termIds: ["legends"] }, "write");
	assert.equal(decision.allowed, false);
});

test("DENY: action above the group's ceiling (Legends Editor cannot publish, only write)", () => {
	const decision = evaluate(groups, assignments, "user_legends", { collection: "squads", termIds: ["legends"] }, "publish");
	assert.equal(decision.allowed, false);
});

test("DENY: action above ceiling -- delete is never implied, even for a publish-ceilinged group", () => {
	const decision = evaluate(groups, assignments, "user_academy", { collection: "squads", termIds: ["academy"] }, "delete");
	assert.equal(decision.allowed, false);
});

test("DENY: privilege-escalation attempt -- user claims a groupId they were never assigned", () => {
	// Simulates a forged/tampered request that tries to assert membership in
	// store-manager for a user only ever assigned to academy-lead. evaluate()
	// only trusts the `assignments` table passed in by the caller (which must
	// come from storage, never from request input) -- this test locks that
	// contract: passing the real assignments table, an unassigned group
	// grants nothing no matter what the entry looks like.
	const decision = evaluate(groups, assignments, "user_academy", { collection: "products" }, "read");
	assert.equal(decision.allowed, false);
});

test("ALLOW: in-scope collection + matching taxonomy term + action at ceiling", () => {
	const decision = evaluate(groups, assignments, "user_academy", { collection: "players", termIds: ["academy"] }, "publish");
	assert.equal(decision.allowed, true);
	assert.equal(decision.grantedBy, "academy-lead");
});

test("ALLOW: action below ceiling also allowed (write when ceiling is publish)", () => {
	const decision = evaluate(groups, assignments, "user_academy", { collection: "events", termIds: ["academy"] }, "write");
	assert.equal(decision.allowed, true);
});

test("ALLOW: user in multiple groups gets the union of scopes", () => {
	const asAcademy = evaluate(groups, assignments, "user_multi", { collection: "squads", termIds: ["academy"] }, "write");
	const asStore = evaluate(groups, assignments, "user_multi", { collection: "orders" }, "delete");
	assert.equal(asAcademy.allowed, true);
	assert.equal(asStore.allowed, true);
});

test("ALLOW: store manager (no taxonomy filter) can delete within its collections", () => {
	const decision = evaluate(groups, assignments, "user_multi", { collection: "products" }, "delete");
	assert.equal(decision.allowed, true);
	assert.equal(decision.grantedBy, "store-manager");
});

// -- collectionsForUser -----------------------------------------------------

test("collectionsForUser: union across all of a user's groups, deduplicated", () => {
	const cols = collectionsForUser(groups, assignments, "user_multi");
	assert.deepEqual(
		[...cols].sort(),
		["orders", "events", "players", "products", "squads"].sort(),
	);
});

test("collectionsForUser: empty for an unassigned user", () => {
	assert.deepEqual(collectionsForUser(groups, assignments, "user_nobody"), []);
});

// -- lintGroup ---------------------------------------------------------------

test("lintGroup: flags an empty collections list", () => {
	const problems = lintGroup({ id: "x", label: "Empty", collections: [], maxAction: "read" });
	assert.ok(problems.some((p) => /never match/.test(p)));
});

test("lintGroup: flags a taxonomyFilter with zero term ids (silent always-deny)", () => {
	const problems = lintGroup({
		id: "x",
		label: "Broken",
		collections: ["squads"],
		maxAction: "write",
		taxonomyFilter: { taxonomy: "section", termIds: [] },
	});
	assert.ok(problems.some((p) => /fail-closed/.test(p)));
});

test("lintGroup: a well-formed group has no problems", () => {
	assert.deepEqual(lintGroup(academyLead), []);
});
