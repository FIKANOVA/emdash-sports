// nav.ts: the site navigation's icons and current-page logic.

import type { IconName } from "./icons";

/** Path prefixes and the icon each gets. The first match wins. */
const NAV_ICONS: ReadonlyArray<readonly [string, IconName]> = [
	["/fixtures", "fixtures"],
	["/results", "results"],
	["/table", "table"],
	["/competitions", "table"],
	["/news", "news"],
	["/teams", "team"],
	["/players", "team"],
	["/clubs", "team"],
	["/calendar", "calendar"],
	["/events", "events"],
];

/** The path of a menu URL, ignoring the site's own origin, query and hash. */
function pathOf(url: string): string | null {
	try {
		const parsed = new URL(url, "http://site.invalid");
		return parsed.origin === "http://site.invalid" ? parsed.pathname : null;
	} catch {
		return null;
	}
}

/** The icon for a menu item, from its URL. External and unknown links get a link icon. */
export function navIcon(url: string): IconName {
	const path = pathOf(url);
	if (path === null) return "link";
	if (path === "/") return "home";
	for (const [prefix, icon] of NAV_ICONS) {
		if (path === prefix || path.startsWith(`${prefix}/`)) return icon;
	}
	return "link";
}

/** Whether a menu URL is the page at `current` (or a page below it). */
export function isCurrentPath(url: string, current: string): boolean {
	const path = pathOf(url);
	if (path === null) return false;
	const here = current.length > 1 ? current.replace(/\/+$/, "") : current;
	const target = path.length > 1 ? path.replace(/\/+$/, "") : path;
	if (target === "/") return here === "/";
	return here === target || here.startsWith(`${target}/`);
}
