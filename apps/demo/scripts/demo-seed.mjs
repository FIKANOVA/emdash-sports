// demo-seed.mjs: the demo's seed is the club starter's seed with demo
// settings, a page explaining the demo, and one extra menu item. Collections
// and the fictional league come from templates/club, so nothing is copied.
//
//   node scripts/write-seed.mjs          writes seed/seed.json
//   node scripts/write-seed.mjs --check  fails if seed/seed.json is stale

import { pt } from "../../../templates/club/scripts/seed-model.mjs";
import { templateSeed } from "../../../templates/club/scripts/template-seed.mjs";

export const DEMO_RESET_TIME_UTC = "03:00";

export function demoSeed() {
	const seed = templateSeed();
	seed.meta = {
		name: "MatchSheet demo",
		description: "The MatchSheet club starter with demo settings. Fictional data, reset nightly from this seed.",
		author: "MatchSheet",
	};
	seed.settings = {
		...seed.settings,
		title: "Kestrelmoor RFC",
		tagline: "A fictional club running on MatchSheet",
	};
	seed.content.pages.push({
		id: "page-about-this-demo",
		slug: "about-this-demo",
		status: "published",
		data: {
			title: "About this demo",
			summary: "What you are looking at, and how to try editing it.",
			body: pt([
				"This is a demonstration of MatchSheet, an open-source set of sports plugins and a starter site for EmDash. The club, its league, its players and its results are all fictional.",
				"## What it shows",
				"Fixtures and results come from one collection. The table is worked out by the MatchSheet Sports plugin from the results, using the rugby union sport pack: four points for a win, two for a draw, and bonus points for four or more tries or a narrow defeat. Calendar feeds come from the same plugin.",
				"## Trying the editor",
				"Choose Try the editor in the banner, or go to /try-the-demo, pass the quick security check and select Try the demo. You are signed in to a shared demo account with the Contributor role: you can write and save drafts of news stories, events and match reports. MatchSheet Roles limits the account to those collections, and the Contributor role cannot publish or delete other people's entries. Anything you change is visible to other visitors until the nightly reset, and your session ends after four hours.",
				`## Nightly reset`,
				`Every night at ${DEMO_RESET_TIME_UTC} UTC the site is put back to its original content: drafts and uploads made with the demo account are removed, the account is deleted and everyone is signed out. Please do not enter real personal details.`,
			]),
		},
	});
	const menu = seed.menus.find((m) => m.name === "primary");
	menu?.items.push({ type: "custom", label: "About the demo", url: "/about-this-demo" });
	return seed;
}
