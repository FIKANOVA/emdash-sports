// Lighthouse budget for the club starter: Largest Contentful Paint at most
// 2 s on a throttled phone (SPEC standing criteria), for the home page, the
// table and a match page.
//
//   pnpm build && pnpm test:lh          # local production build
//   BASE_URL=https://… pnpm test:lh     # a deployed preview instead
//
// Lighthouse's default mobile settings: a mid-range phone's screen, 4x CPU
// slowdown and simulated "slow 4G" (150 ms round trip, about 1.6 Mbit/s
// down). The throttling is simulated from a fast local load, so the result
// reflects what the page asks for (HTML, CSS, fonts, images and their
// order), not Cloudflare's real response times. Each page runs three times
// and the median counts, to smooth out noise on shared CI machines.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";

import { BASE_URL, LIGHTHOUSE_PAGES } from "./pages.mjs";

const BUDGET_MS = 2000;
const RUNS = 3;
const DEBUG_PORT = 9223;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REPORT_DIR = fileURLToPath(new URL("../lighthouse-report/", import.meta.url));

/** @param {number} ms */
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function isUp() {
	try {
		return (await fetch(`${BASE_URL}/`)).ok;
	} catch {
		return false;
	}
}

/** Start e2e/serve.mjs when nothing answers at BASE_URL (local runs only). */
async function ensureServer() {
	if (await isUp()) return null;
	if (process.env.BASE_URL) throw new Error(`${BASE_URL} does not answer`);
	console.log("[lighthouse] Starting the local production build (e2e/serve.mjs)…");
	const server = spawn(process.execPath, ["e2e/serve.mjs"], { cwd: ROOT, stdio: "inherit", detached: true });
	for (let i = 0; i < 150; i++) {
		if (server.exitCode !== null) throw new Error("e2e/serve.mjs exited before the site answered");
		if (await isUp()) return server;
		await pause(2000);
	}
	throw new Error("timed out waiting for the local build");
}

/** @param {number[]} values */
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;

const server = await ensureServer();
const browser = await chromium.launch({ channel: "chromium", args: [`--remote-debugging-port=${DEBUG_PORT}`] });
const results = [];
try {
	// One request first, so the Worker's start-up is not counted on the home page.
	await fetch(`${BASE_URL}/`);
	for (const path of LIGHTHOUSE_PAGES) {
		const runs = [];
		for (let i = 0; i < RUNS; i++) {
			const result = await lighthouse(`${BASE_URL}${path}`, { port: DEBUG_PORT, output: "json", logLevel: "error", onlyCategories: ["performance"] });
			const lcp = result?.lhr.audits["largest-contentful-paint"]?.numericValue;
			if (typeof lcp !== "number") throw new Error(`No LCP for ${path}: ${result?.lhr.runtimeError?.message ?? "unknown error"}`);
			runs.push(Math.round(lcp));
		}
		const lcp = median(runs);
		results.push({ path, lcp, runs, pass: lcp <= BUDGET_MS });
		console.log(`[lighthouse] ${path}: LCP ${lcp} ms (runs ${runs.join(", ")} ms) ${lcp <= BUDGET_MS ? "ok" : `over the ${BUDGET_MS} ms budget`}`);
	}
} finally {
	await browser.close();
	if (server?.pid) process.kill(-server.pid, "SIGTERM");
}

mkdirSync(REPORT_DIR, { recursive: true });
writeFileSync(`${REPORT_DIR}summary.json`, `${JSON.stringify({ baseUrl: BASE_URL, budgetMs: BUDGET_MS, results }, null, "\t")}\n`);

const over = results.filter((r) => !r.pass);
if (over.length > 0) {
	console.error(`[lighthouse] Over budget: ${over.map((r) => `${r.path} (${r.lcp} ms)`).join(", ")}`);
	process.exit(1);
}
console.log(`[lighthouse] All ${results.length} pages within the ${BUDGET_MS} ms LCP budget.`);
