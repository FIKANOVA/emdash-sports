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
// they add three example.com users, move two fixtures so a reminder and a
// result are due, and save settings. Delete .wrangler/state afterwards.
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
// Site pages through a *.localhost name (Chromium sends it to 127.0.0.1), so
// the calendar feed addresses read as a site address rather than an IP.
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
			["sports", "calendar-feeds", "/calendar"],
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

	// 3. Matchday: link templates, then a confirmed fan and a sweep.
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
	await page.screenshot({ path: out("matchday", "admin-settings-reminder-timing-and-links") });
	log("matchday/admin-settings-*");

	await api("DELETE", "/_emdash/api/dev/emails");
	await api("POST", "/_emdash/api/plugins/matchday/subscribe", { email: "fan@example.com", topics: ["competitions", "news"], channels: ["email"] });
	const emails = async () => /** @type {{ message: { to: string; subject: string; text: string }; source: string }[]} */ ((await api("GET", "/_emdash/api/dev/emails")).data.items);
	const confirmation = (await emails()).find((e) => e.message.subject.startsWith("Confirm"));
	if (!confirmation) throw new Error("no confirmation email captured");
	const token = /token=([A-Za-z0-9_-]+)/.exec(confirmation.message.text)?.[1];
	if (!token) throw new Error("no token in the confirmation email");
	await api("POST", "/_emdash/api/plugins/matchday/verify", { token });

	// Make one match due for a reminder and another for a full-time result.
	// Whole hours, so the emails show a tidy kick-off time.
	const hours = (/** @type {number} */ h) => new Date(Math.ceil(Date.now() / 3_600_000 + h) * 3_600_000).toISOString();
	localSql(
		`UPDATE ec_fixtures_results SET date='${hours(20)}' WHERE slug='2026-27-r8-larkspur-vale-v-kestrelmoor';` +
			`UPDATE ec_fixtures_results SET date='${hours(-3)}', match_status='ft', home_score=31, away_score=17 WHERE slug='2026-27-r7-kestrelmoor-v-copperfold';`,
	);
	// Make the plugin's reminder sweep due now and let EmDash's dev bridge
	// run it, as its cron would every 15 minutes.
	// Forgetting earlier sends lets a second run capture the emails again.
	localSql(
		`DELETE FROM _plugin_storage WHERE plugin_id='matchday' AND collection='reminder_sends';` +
			`UPDATE _emdash_cron_tasks SET next_run_at='${hours(-1)}' WHERE plugin_id='matchday';`,
	);
	await admin.request.post(`${BASE}/_emdash/api/dev/scheduled-tasks`);
	let sent = [];
	for (let i = 0; i < 30 && sent.length < 3; i++) {
		await page.waitForTimeout(1000);
		sent = (await emails()).filter((e) => e.message.to === "fan@example.com");
	}
	const pick = (/** @type {string} */ prefix) => sent.find((e) => e.message.subject.startsWith(prefix));
	const reminder = pick("Coming up:");
	const result = pick("Full time:");
	if (!reminder || !result) throw new Error(`sweep sent: ${sent.map((e) => e.message.subject).join(" | ")}`);

	// Show the plain-text emails exactly as Matchday sent them.
	const escape = (/** @type {string} */ s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
	const card = (/** @type {{ message: { to: string; subject: string; text: string } }} */ e) => `
		<article><dl><dt>From</dt><dd>Kestrelmoor RFC (MatchSheet Matchday)</dd><dt>To</dt><dd>${escape(e.message.to)}</dd>
		<dt>Subject</dt><dd><strong>${escape(e.message.subject)}</strong></dd></dl><pre>${escape(e.message.text)}</pre></article>`;
	const emailPage = (/** @type {string} */ title, /** @type {string} */ cards) => `<!doctype html><html><head><style>
		body{margin:0;min-height:100vh;box-sizing:border-box;padding:56px 64px;background:#eef1ef;font:16px/1.5 system-ui,sans-serif;color:#1d2420}
		h1{font-size:28px;font-weight:600;margin:0 0 6px} p.lede{margin:0 0 32px;color:#4b5650}
		.row{display:flex;gap:32px;align-items:flex-start}
		article{flex:1;background:#fff;border:1px solid #d6ddd9;border-radius:12px;overflow:hidden}
		dl{display:grid;grid-template-columns:90px 1fr;margin:0;padding:18px 24px;border-bottom:1px solid #e3e8e5;row-gap:4px}
		dt{color:#6a756f} dd{margin:0}
		pre{margin:0;padding:24px;white-space:pre-wrap;word-break:break-word;font:15px/1.6 ui-monospace,monospace}
	</style></head><body><h1>${title}</h1><p class="lede">Plain text exactly as MatchSheet Matchday sent it, captured from EmDash's local email console.</p><div class="row">${cards}</div></body></html>`;
	const preview = await admin.newPage();
	await preview.setContent(emailPage("Pre-match reminder and full-time result", card(reminder) + card(result)));
	await preview.screenshot({ path: out("matchday", "reminder-and-result-emails") });
	await preview.setContent(emailPage("Double opt-in confirmation", card(confirmation)));
	await preview.screenshot({ path: out("matchday", "double-opt-in-confirmation-email") });
	await preview.close();
	log("matchday/emails");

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
