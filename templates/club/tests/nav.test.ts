// The header navigation: an icon per menu item, and the current page.
import { describe, expect, it } from "vitest";

import { ICONS, isIconName } from "../src/lib/icons";
import { isCurrentPath, navIcon } from "../src/lib/nav";

describe("navIcon", () => {
	it("picks an icon from the menu item's path", () => {
		expect(navIcon("/")).toBe("home");
		expect(navIcon("/fixtures")).toBe("fixtures");
		expect(navIcon("/results?all=1")).toBe("results");
		expect(navIcon("/table")).toBe("table");
		expect(navIcon("/news/")).toBe("news");
		expect(navIcon("/teams/kestrelmoor-senior")).toBe("team");
		expect(navIcon("/calendar")).toBe("calendar");
		expect(navIcon("/events")).toBe("events");
	});

	it("does not match a prefix that is only part of a word", () => {
		expect(navIcon("/newsletter")).toBe("link");
	});

	it("gives external and unknown links the link icon", () => {
		expect(navIcon("https://example.com/fixtures")).toBe("link");
		expect(navIcon("/about")).toBe("link");
	});

	it("only ever returns icons that exist", () => {
		for (const url of ["/", "/fixtures", "/x", "https://example.com"]) expect(isIconName(navIcon(url))).toBe(true);
	});
});

describe("isCurrentPath", () => {
	it("marks the page and the pages below it", () => {
		expect(isCurrentPath("/news", "/news")).toBe(true);
		expect(isCurrentPath("/news", "/news/round-six")).toBe(true);
		expect(isCurrentPath("/news/", "/news")).toBe(true);
		expect(isCurrentPath("/news", "/newsletter")).toBe(false);
	});

	it("marks home only on the home page", () => {
		expect(isCurrentPath("/", "/")).toBe(true);
		expect(isCurrentPath("/", "/fixtures")).toBe(false);
	});

	it("ignores the query string and external links", () => {
		expect(isCurrentPath("/fixtures?all=1", "/fixtures")).toBe(true);
		expect(isCurrentPath("https://example.com/fixtures", "/fixtures")).toBe(false);
	});
});

describe("icon registry", () => {
	it("draws every icon with currentColor and no literal colours", () => {
		for (const [name, svg] of Object.entries(ICONS)) {
			expect(svg, name).toContain("currentColor");
			expect(svg, name).not.toMatch(/#[0-9a-f]{3,6}\b/i);
		}
	});

	it("knows its own names", () => {
		expect(isIconName("try")).toBe(true);
		expect(isIconName("toString")).toBe(false);
	});
});
