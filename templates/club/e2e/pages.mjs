// The pages the browser and Lighthouse checks load. Slugs are from the
// fictional sample content in seed/seed.json; change them here if the seed
// changes. `table: true` marks pages that must contain a <table>.

/** @type {Array<{ name: string, path: string, table?: boolean }>} */
export const PAGES = [
	{ name: "home", path: "/" },
	{ name: "fixtures", path: "/fixtures" },
	{ name: "results", path: "/results" },
	{ name: "table", path: "/table", table: true },
	{ name: "calendar", path: "/calendar" },
	{ name: "reminders", path: "/reminders" },
	{ name: "confirm sign-up", path: "/reminders/confirm" },
	{ name: "unsubscribe", path: "/reminders/unsubscribe" },
	{ name: "match", path: "/matches/2026-27-r6-brackenridge-v-kestrelmoor" },
	{ name: "club", path: "/clubs/kestrelmoor" },
	{ name: "competition", path: "/competitions/westmere-premiership", table: true },
	{ name: "pool competition", path: "/competitions/westmere-sevens", table: true },
	{ name: "team", path: "/teams/kestrelmoor-senior" },
	{ name: "player", path: "/players/arlo-fenwick" },
	{ name: "news", path: "/news" },
	{ name: "story", path: "/news/senior-xv-round-six-report" },
	{ name: "events", path: "/events" },
	{ name: "event", path: "/events/open-training-night" },
];

/** Pages held to the LCP budget (SPEC: under 2 s on a throttled mobile connection). */
export const LIGHTHOUSE_PAGES = ["/", "/table", "/matches/2026-27-r6-brackenridge-v-kestrelmoor"];

/**
 * Where the site under test runs. Unset: the local production build that
 * e2e/serve.mjs starts. Set BASE_URL to check a deployed preview instead.
 */
export const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8788").replace(/\/+$/, "");
