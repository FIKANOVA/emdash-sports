// Every main page, in each project (360 and 1440px, light and dark): it
// answers 200, logs no console error and throws no page error, does not
// scroll sideways, has a <table> where it should, and has no serious or
// critical accessibility violations (axe-core, WCAG 2.2 A and AA rules).
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { PAGES } from "./pages.mjs";

for (const page of PAGES) {
	test(`${page.name} (${page.path})`, async ({ page: tab }) => {
		const problems: string[] = [];
		tab.on("console", (msg) => {
			if (msg.type() === "error") problems.push(`console: ${msg.text()} (${msg.location().url})`);
		});
		tab.on("pageerror", (error) => problems.push(`page error: ${error.message}`));

		const response = await tab.goto(page.path, { waitUntil: "load" });
		expect(response?.status(), "status").toBe(200);
		// Let web fonts settle and the nav script re-measure before measuring.
		await tab.evaluate(() => document.fonts.ready);

		const overflow = await tab.evaluate(() => {
			const root = document.scrollingElement ?? document.documentElement;
			return { scrollWidth: root.scrollWidth, innerWidth: window.innerWidth };
		});
		expect(overflow.scrollWidth, "page scrolls sideways").toBeLessThanOrEqual(overflow.innerWidth);

		if (page.table) await expect(tab.locator("main table").first(), "table").toBeVisible();

		const axe = await new AxeBuilder({ page: tab }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
		const serious = axe.violations
			.filter((v) => v.impact === "serious" || v.impact === "critical")
			.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `    ${n.target.join(" ")}`).join("\n")}`);
		expect(serious, "serious or critical accessibility violations").toEqual([]);

		expect(problems, "console or page errors").toEqual([]);
	});
}
