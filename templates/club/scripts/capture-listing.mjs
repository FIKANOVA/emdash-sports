// Retake the EmDash registry listing screenshots for the three MatchSheet
// plugins from the club starter's fictional sample club (Kestrelmoor RFC).
//
// Local only. It drives a running `astro dev` server and writes to the local
// D1 database in .wrangler/state; it never calls Cloudflare.
//
//   rm -rf .wrangler/state                     # start from the seed
//   pnpm exec astro dev --port 4455 --host 127.0.0.1 --ignore-lock
//   node scripts/capture-listing.mjs           # in a second terminal
//
// Site pages are captured first, because later steps change local content:
// they add three example.com users and save settings. Delete .wrangler/state
// afterwards.
//
// No screenshot may show raw links, codes or tokens. The registry checks
// listing images with an AI model, and an emailed "open this link to confirm"
// held Matchday 0.2.1 as possible phishing (21 December 2026).
//
// Output: packages/<plugin>/images/*.png at 1600×1000 (device scale 1).
// Optimise with `oxipng` or similar if a file nears the registry's 1 MiB cap.

import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PACKAGES = join(ROOT, "..", "..", "packages");
const BASE = process.env.CAPTURE_BASE || "http://127.0.0.1:4455";
// Site pages through a *.localhost name (Chromium sends it to 127.0.0.1).
const SITE_BASE = process.env.CAPTURE_SITE_BASE || BASE.replace("127.0.0.1", "kestrelmoor.localhost");
const VIEWPORT = { width: 1600, height: 1000 };
const SITE = "https://kestrelmoor.example.com";

/** Fictional staff accounts for the Roles shots (EmDash role 30, Author). */
const STAFF = [
	{ id: "01SHOTUSERACADEMY000000000", email: "academy@example.com", name: "Academy coordinator" },
	{ id: "01SHOTUSERNEWSDESK00000000", email: "newsdesk@example.com", name: "News desk" },
	{ id: "01SHOTUSERFIXTURES00000000", email: "fixtures@example.com", name: "Fixtures secretary" },
];

const GROUPS = [
	{ id: "academy", label: "Academy", write: "teams, players", publish: "teams, players", description: "Junior and academy squads." },
	{ id: "news_desk", label: "News desk", write: "news, events", publish: "news, events", description: "Match reports and club notices." },
	{ id: "fixtures", label: "Fixtures", write: "fixtures_results, competitions, clubs", publish: "fixtures_results", description: "Fixtures, scores and opponents." },
];

const log = (/** @type {string} */ msg) => console.log(`[capture] ${msg}`);
const out = (/** @type {string} */ plugin, /** @type {string} */ name) => {
	const dir = join(PACKAGES, plugin, "images");
	mkdirSync(dir, { recursive: true });
	return join(dir, `${name}.png`);
};

/** Run SQL against the local D1 database (never --remote). */
function localSql(/** @type {string} */ sql) {
	execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", ".wrangler/state", "--command", sql], {
		cwd: ROOT,
		stdio: "pipe",
		env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
	});
}

const browser = await chromium.launch();

async function newContext() {
	return browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "light" });
}

/** Wait for the admin SPA to finish loading and settle. */
async function adminReady(/** @type {import("@playwright/test").Page} */ page) {
	await page.waitForFunction(() => document.querySelectorAll("a").length > 5, null, { timeout: 180_000 });
	await page.waitForLoadState("networkidle");
	await page.waitForTimeout(1500);
	// EmDash greets a user on first sign-in; close the dialog.
	const close = page.getByRole("dialog").getByRole("button", { name: "Close" });
	if (await close.isVisible().catch(() => false)) {
		await close.click();
		await page.waitForTimeout(500);
	}
}

/** Scroll the admin's scrolling pane so the given text is near the top. */
async function scrollTo(/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) {
	await page.getByText(text, { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
	await page.waitForTimeout(500);
}

try {
	// 1. Site pages (Sports).
	{
		const ctx = await newContext();
		const page = await ctx.newPage();
		const shots = [
			["sports", "league-table-with-zones-and-form", "/table"],
			["sports", "match-centre-timeline-and-statistics", "/matches/2026-27-r5-kestrelmoor-v-millhaven"],
			["sports", "results-list", "/results"],
		];
		for (const [plugin, name, path] of shots) {
			await page.goto(SITE_BASE + path, { waitUntil: "networkidle" });
			await page.screenshot({ path: out(plugin, name) });
			log(`${plugin}/${name}`);
		}
		await ctx.close();
	}

	// 2. Admin as EmDash's local dev admin.
	const admin = await newContext();
	const page = await admin.newPage();
	await page.goto(`${BASE}/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`);
	await adminReady(page);
	const api = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ data) => {
		const res = await admin.request.fetch(BASE + path, {
			method,
			headers: { "content-type": "application/json", "X-EmDash-Request": "1", origin: BASE },
			data: data === undefined ? undefined : JSON.stringify(data),
		});
		if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
		return /** @type {any} */ (await res.json());
	};

	await page.goto(`${BASE}/_emdash/admin/plugins-manager/sports/settings`);
	await adminReady(page);
	await page.screenshot({ path: out("sports", "admin-settings-collections-and-sport") });
	log("sports/admin-settings-collections-and-sport");

	// 3. Matchday settings.
	await api("PUT", "/_emdash/api/admin/plugins/matchday/settings", {
		values: {
			confirmUrl: `${SITE}/confirm?token={token}`,
			unsubscribeUrl: `${SITE}/unsubscribe?token={token}`,
			preferencesUrl: `${SITE}/preferences?token={token}`,
			timeZone: "Europe/London",
		},
	});
	await page.goto(`${BASE}/_emdash/admin/plugins-manager/matchday/settings`);
	await adminReady(page);
	await page.screenshot({ path: out("matchday", "admin-settings-collections-and-topics") });
	await scrollTo(page, "Topic for match reminders and results");
	// Stop above the link templates: see the note at the top of this file.
	await page.screenshot({ path: out("matchday", "admin-settings-reminder-timing"), clip: { x: 0, y: 0, width: 1600, height: 556 } });
	log("matchday/admin-settings-*");

	// 4. Roles: example.com staff, groups and members.
	localSql(
		STAFF.map(
			(u) => `INSERT OR IGNORE INTO users (id, email, name, role, email_verified) VALUES ('${u.id}', '${u.email}', '${u.name}', 30, 1);`,
		).join(""),
	);
	for (const g of GROUPS) await api("POST", "/_emdash/api/plugins/roles/groups/save", g);
	const memberships = [
		[STAFF[0].id, "academy"],
		[STAFF[1].id, "news_desk"],
		[STAFF[2].id, "fixtures"],
	];
	for (const [userId, groupId] of memberships) await api("POST", "/_emdash/api/plugins/roles/assignments/save", { userId, groupId });

	// The academy coordinator tries to save a news story: Roles refuses.
	await api("DELETE", "/_emdash/api/dev/emails");
	const staffCtx = await newContext();
	const staffReq = await staffCtx.request.post(`${BASE}/_emdash/api/auth/magic-link/send`, {
		headers: { "content-type": "application/json", "X-EmDash-Request": "1", origin: BASE },
		data: JSON.stringify({ email: STAFF[0].email }),
	});
	if (!staffReq.ok()) throw new Error(`magic link: ${staffReq.status()}`);
	const link = (await emails()).map((e) => /https?:\/\/\S+/.exec(e.message.text)?.[0]).find(Boolean);
	if (!link) throw new Error("no magic link captured");
	const staff = await staffCtx.newPage();
	await staff.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
	await staff.getByRole("button", { name: "Continue" }).click({ timeout: 120_000 });
	await adminReady(staff);
	await staff.goto(`${BASE}/_emdash/admin/content/news/new`);
	await adminReady(staff);
	await staff.getByLabel(/title/i).first().fill("Under-16s through to the county final");
	await staff.getByRole("button", { name: /^(save|create|publish)/i }).first().click();
	await staff.waitForTimeout(2500);
	await staff.screenshot({ path: out("roles", "save-refused-outside-group") });
	await staffCtx.close();
	log("roles/save-refused-outside-group");

	await page.goto(`${BASE}/_emdash/admin/plugins/roles/roles`);
	await adminReady(page);
	await page.screenshot({ path: out("roles", "groups-and-collections") });
	await scrollTo(page, "Members");
	await page.screenshot({ path: out("roles", "members-and-audit-log-with-refused-save") });
	log("roles/admin page");
	await admin.close();
} finally {
	await browser.close();
}
