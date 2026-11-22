// Unit tests for the pure policy engine. All names are fictional.
import { describe, expect, it } from "vitest";
import {
	MAX_REASON_LENGTH,
	ROLE,
	assignmentKey,
	clampReason,
	decidePublish,
	decideSave,
	groupWarnings,
	groupsForUser,
	parseCollectionList,
	parseGroup,
	type Actor,
	type Assignment,
	type RoleGroup,
} from "../src/policy";

const academy: RoleGroup = { id: "academy", label: "Academy", write: ["academy", "events"], publish: ["academy"] };
const newsDesk: RoleGroup = { id: "news-desk", label: "News desk", write: ["news"], publish: ["news"] };
const groups = [academy, newsDesk];
const assignments: Assignment[] = [
	{ userId: "u-academy", groupId: "academy" },
	{ userId: "u-both", groupId: "academy" },
	{ userId: "u-both", groupId: "news-desk" },
	{ userId: "u-ghost", groupId: "deleted-group" },
];

const contributor = (id: string): Actor => ({ id, role: ROLE.CONTRIBUTOR, source: "api" });

describe("decideSave", () => {
	it("passes a save with no actor as internal", () => {
		expect(decideSave(undefined, "news", groups, assignments)).toEqual({ kind: "internal" });
	});

	it("lets an Admin save anywhere, with or without groups", () => {
		expect(decideSave({ id: "u-admin", role: ROLE.ADMIN }, "news", groups, assignments)).toEqual({ kind: "admin" });
		expect(decideSave({ id: "u-academy", role: 60 }, "news", groups, assignments)).toEqual({ kind: "admin" });
	});

	it("does not treat an Editor as an Admin", () => {
		const decision = decideSave({ id: "u-academy", role: ROLE.EDITOR }, "news", groups, assignments);
		expect(decision.kind).toBe("deny");
	});

	it("allows a save in one of the actor's write collections", () => {
		expect(decideSave(contributor("u-academy"), "academy", groups, assignments)).toEqual({ kind: "allow", groupId: "academy" });
		expect(decideSave(contributor("u-academy"), "events", groups, assignments)).toEqual({ kind: "allow", groupId: "academy" });
	});

	it("rejects a save outside the actor's groups with a readable reason", () => {
		const decision = decideSave(contributor("u-academy"), "news", groups, assignments);
		expect(decision.kind).toBe("deny");
		if (decision.kind !== "deny") return;
		expect(decision.reason).toContain('cannot save entries in "news"');
		expect(decision.reason).toContain("Academy");
		expect(decision.reason).toContain("academy, events");
	});

	it("rejects a non-admin who is in no group", () => {
		const decision = decideSave(contributor("u-nobody"), "academy", groups, assignments);
		expect(decision.kind).toBe("deny");
		if (decision.kind === "deny") expect(decision.reason).toContain("not in any group");
	});

	it("ignores assignments to groups that no longer exist", () => {
		expect(decideSave(contributor("u-ghost"), "academy", groups, assignments).kind).toBe("deny");
	});

	it("gives a member of several groups the union of their collections", () => {
		expect(decideSave(contributor("u-both"), "news", groups, assignments)).toEqual({ kind: "allow", groupId: "news-desk" });
		expect(decideSave(contributor("u-both"), "academy", groups, assignments)).toEqual({ kind: "allow", groupId: "academy" });
	});

	it("does not let publish rights imply save rights", () => {
		const publishOnly: RoleGroup = { id: "pub", label: "Publisher", write: [], publish: ["news"] };
		const decision = decideSave(contributor("u-pub"), "news", [publishOnly], [{ userId: "u-pub", groupId: "pub" }]);
		expect(decision.kind).toBe("deny");
		if (decision.kind === "deny") expect(decision.reason).toContain("no collections");
	});

	it("matches collection slugs exactly", () => {
		expect(decideSave(contributor("u-academy"), "Academy", groups, assignments).kind).toBe("deny");
		expect(decideSave(contributor("u-academy"), "academy-news", groups, assignments).kind).toBe("deny");
	});
});

describe("decidePublish", () => {
	it("passes publication changes with no actor (scheduler, system)", () => {
		expect(decidePublish("publish", undefined, "news", groups, assignments)).toEqual({ kind: "internal" });
	});

	it("lets an Admin publish anywhere", () => {
		expect(decidePublish("unpublish", { id: "x", role: ROLE.ADMIN }, "news", groups, assignments)).toEqual({ kind: "admin" });
	});

	it("allows publishing inside the group's publish list", () => {
		expect(decidePublish("publish", contributor("u-academy"), "academy", groups, assignments).kind).toBe("allow");
	});

	it("cancels publishing in a collection the group can only save in", () => {
		const decision = decidePublish("publish", contributor("u-academy"), "events", groups, assignments);
		expect(decision.kind).toBe("deny");
		if (decision.kind === "deny") expect(decision.reason).toContain('cannot publish entries in "events"');
	});

	it("names the action in the reason for unpublish and schedule", () => {
		for (const action of ["unpublish", "schedule"] as const) {
			const decision = decidePublish(action, contributor("u-academy"), "news", groups, assignments);
			expect(decision.kind).toBe("deny");
			if (decision.kind === "deny") expect(decision.reason).toContain(`cannot ${action} entries in "news"`);
		}
	});
});

describe("clampReason", () => {
	it("keeps short reasons unchanged", () => {
		expect(clampReason("No access.")).toBe("No access.");
	});

	it("cuts long reasons to 500 code points", () => {
		const long = "é".repeat(800);
		const out = clampReason(long);
		expect([...out].length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
		expect(out.endsWith("…")).toBe(true);
	});

	it("replaces control characters, which EmDash rejects", () => {
		expect(clampReason("line one\nline\u0000two")).toBe("line one line two");
	});

	it("keeps reasons within the limit even with many long collection names", () => {
		const many: RoleGroup = {
			id: "many",
			label: "x".repeat(80),
			write: Array.from({ length: 60 }, (_, i) => `collection_${i}_with_a_long_name`),
			publish: [],
		};
		const decision = decideSave(contributor("u"), "news", [many], [{ userId: "u", groupId: "many" }]);
		expect(decision.kind).toBe("deny");
		if (decision.kind === "deny") expect([...decision.reason].length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
	});
});

describe("parseGroup", () => {
	it("normalises a valid group from form values", () => {
		const result = parseGroup({ id: " Academy ", label: " Academy ", write: "academy, Events,academy", publish: "academy" });
		expect(result).toEqual({
			ok: true,
			group: { id: "academy", label: "Academy", write: ["academy", "events"], publish: ["academy"] },
		});
	});

	it("accepts arrays from the JSON route", () => {
		const result = parseGroup({ id: "news-desk", label: "News desk", write: ["news"], publish: ["news"], description: "Match reports" });
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.group.description).toBe("Match reports");
	});

	it("rejects bad ids, empty names, bad slugs and empty groups", () => {
		const result = parseGroup({ id: "1st team!", label: "", write: "news;drop", publish: "" });
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.errors.join(" ")).toContain("Group ID");
			expect(result.errors.join(" ")).toContain("Group name");
			expect(result.errors.join(" ")).toContain('"news;drop"');
		}
		const empty = parseGroup({ id: "empty", label: "Empty", write: "", publish: [] });
		expect(empty.ok).toBe(false);
	});

	it("ignores non-string input fields", () => {
		const result = parseGroup({ id: 5, label: { x: 1 }, write: [1, "news"], publish: null });
		expect(result.ok).toBe(false);
	});
});

describe("helpers", () => {
	it("parseCollectionList trims, lower-cases and de-duplicates", () => {
		expect(parseCollectionList(" News, news ,EVENTS,, ")).toEqual(["news", "events"]);
		expect(parseCollectionList(undefined)).toEqual([]);
	});

	it("groupWarnings flags publish-without-save", () => {
		expect(groupWarnings({ id: "g", label: "G", write: ["a"], publish: ["a", "b"] })).toEqual([
			"Members can publish but not save in: b.",
		]);
		expect(groupWarnings(academy)).toEqual([]);
	});

	it("groupsForUser returns only existing groups the user is in", () => {
		expect(groupsForUser(groups, assignments, "u-both").map((g) => g.id)).toEqual(["academy", "news-desk"]);
		expect(groupsForUser(groups, assignments, "u-ghost")).toEqual([]);
	});

	it("assignmentKey is stable per user and group", () => {
		expect(assignmentKey("u1", "academy")).toBe("academy::u1");
	});
});
