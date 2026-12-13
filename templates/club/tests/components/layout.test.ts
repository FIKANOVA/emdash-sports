// Render test: the layout's document head and header navigation.
import { describe, expect, it } from "vitest";

import Base from "../../src/layouts/Base.astro";
import type { SiteContext } from "../../src/lib/request";
import { CLUBS } from "../fakes";
import { literalColours, render, text } from "./render";

const SITE: SiteContext = {
	title: "Kestrelmoor RFC",
	tagline: "Fictional sample club",
	timeZone: "Europe/London",
	nav: [
		{ label: "Home", url: "/" },
		{ label: "Fixtures", url: "/fixtures" },
		{ label: "Results", url: "/results" },
		{ label: "Table", url: "/table" },
	],
	clubs: CLUBS,
	home: CLUBS.get("kestrelmoor") ?? null,
	hints: [],
};

describe("Base layout", () => {
	it("writes the title, language and a skip link", async () => {
		const r = await render(Base, { title: "Fixtures", site: SITE }, { path: "/fixtures", page: true });
		expect(text(r.one("head title"))).toBe("Fixtures | Kestrelmoor RFC");
		expect(r.one("html").getAttribute("lang")).toBe("en-GB");
		expect(r.one("a.skip-link").getAttribute("href")).toBe("#main");
		expect(r.one("main").id).toBe("main");
	});

	it("marks the current page in the main navigation", async () => {
		const r = await render(Base, { title: "Fixtures", site: SITE }, { path: "/fixtures", page: true });
		const nav = r.one('nav[aria-label="Main"]');
		const links = [...nav.querySelectorAll("a")];
		expect(links.map((a) => [text(a), a.getAttribute("href")])).toEqual([
			["Home", "/"],
			["Fixtures", "/fixtures"],
			["Results", "/results"],
			["Table", "/table"],
		]);
		expect(links.filter((a) => a.getAttribute("aria-current") === "page").map((a) => text(a))).toEqual(["Fixtures"]);
		// Icons are decorative; the label is the link text.
		expect([...nav.querySelectorAll("svg")].every((svg) => svg.getAttribute("aria-hidden") === "true")).toBe(true);
	});

	it("takes the club colours from data, as custom properties only", async () => {
		const r = await render(Base, { title: "Kestrelmoor RFC", site: SITE }, { path: "/", page: true });
		expect(text(r.one("head title"))).toBe("Kestrelmoor RFC");
		expect(r.one("html").getAttribute("style")).toContain("--club:#17603F");
		// The theme-color meta repeats the club's main colour; nothing else is literal.
		expect(r.one('meta[name="theme-color"]').getAttribute("content")).toBe("#17603F");
		const fromData = ["#17603F", "#FFFFFF"];
		expect(literalColours(r).filter((c) => !fromData.includes(c.toUpperCase()))).toEqual([]);
	});

	it("re-measures the nav once web fonts have loaded", async () => {
		const r = await render(Base, { title: "Results", site: SITE }, { path: "/results", page: true });
		const script = r.all("header script").map((s) => s.textContent ?? "").join("\n");
		expect(script).toContain("document.fonts.ready.then(reveal)");
	});
});
