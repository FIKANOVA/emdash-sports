import { describe, expect, it } from "vitest";
import { listAll, listAllOptional, PAGE_SIZE } from "../../src/content";
import { fakeContent, fixtureRow } from "./helpers";

const rows = (n: number, status = "published") => Array.from({ length: n }, (_, i) => fixtureRow({ n: i }, status));

describe("listAll", () => {
	it("follows cursors past the host's 100-item page cap (0.1.x read at most 100)", async () => {
		const content = fakeContent({ fixtures: rows(250) });
		const { items, truncated } = await listAll(content.reader, "fixtures");
		expect(items).toHaveLength(250);
		expect(truncated).toBe(false);
		expect(content.calls).toHaveLength(3);
		expect(content.calls.every((c) => c.limit === PAGE_SIZE)).toBe(true);
		expect(content.calls.map((c) => c.cursor)).toEqual([undefined, "100", "200"]);
	});

	it("filters to published rows when asked", async () => {
		const content = fakeContent({ fixtures: [...rows(3), ...rows(2, "draft")] });
		expect((await listAll(content.reader, "fixtures", { publishedOnly: true })).items).toHaveLength(3);
		expect((await listAll(content.reader, "fixtures")).items).toHaveLength(5);
	});

	it("stops at the page limit and says so", async () => {
		const content = fakeContent({ fixtures: rows(250) });
		const result = await listAll(content.reader, "fixtures", { maxPages: 2 });
		expect(result.items).toHaveLength(200);
		expect(result.truncated).toBe(true);
	});

	it("throws for a missing collection; listAllOptional returns nothing", async () => {
		const content = fakeContent({});
		await expect(listAll(content.reader, "nope")).rejects.toThrow();
		await expect(listAllOptional(content.reader, "nope")).resolves.toEqual({ items: [], truncated: false });
	});
});
