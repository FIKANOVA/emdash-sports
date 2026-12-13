// Serve the starter's production build locally for the browser and
// Lighthouse checks: the same Worker `wrangler deploy` would upload, run by
// `wrangler dev` (workerd) on 127.0.0.1 with local D1, R2 and KV. Nothing
// here touches Cloudflare's network.
//
//   pnpm build            # first: builds dist/server
//   node e2e/serve.mjs    # serves http://127.0.0.1:8788 until stopped
//
// The first run seeds the local database: `wrangler dev` cannot run EmDash's
// dev-only setup route, so this starts `astro dev` once on a spare port,
// lets scripts/dev-seed.mjs apply seed/seed.json, and stops it. Both share
// .wrangler/state, so the built Worker then sees the sample club. Delete
// .wrangler/state to seed again from nothing.

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = process.env.E2E_PORT || "8788";
const SEED_PORT = process.env.E2E_SEED_PORT || "4399";
const STATE = join(ROOT, ".wrangler", "state");
const BUILT = join(ROOT, "dist", "server", "wrangler.json");

/** @param {string} msg */
const log = (msg) => console.log(`[e2e:serve] ${msg}`);
/** @param {number} ms */
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** True once a local D1 database file exists (any earlier dev run or seed). */
function hasLocalDatabase() {
	const dir = join(STATE, "v3", "d1", "miniflare-D1DatabaseObject");
	return existsSync(dir) && readdirSync(dir).some((name) => name.endsWith(".sqlite"));
}

/**
 * Start a command. `own` puts it in its own process group, so stop() ends
 * its children too (astro dev's workerd). The Worker stays in this script's
 * group instead, so whoever stops this script (Playwright, CI) stops it too.
 */
function start(command, args, { own = false, env = {} } = {}) {
	return spawn(command, args, {
		cwd: ROOT,
		stdio: "inherit",
		detached: own,
		env: { ...process.env, WRANGLER_SEND_METRICS: "false", ...env },
	});
}

/** @param {import("node:child_process").ChildProcess} child */
function stop(child) {
	if (child.exitCode !== null || child.pid === undefined) return;
	try {
		process.kill(-child.pid, "SIGTERM");
	} catch {
		// Already gone.
	}
}

async function seed() {
	log(`No local database yet: seeding through astro dev on port ${SEED_PORT}.`);
	// --ignore-lock keeps astro dev in the foreground (it backgrounds itself
	// when it detects a coding agent) and away from any dev server the
	// developer has running.
	const dev = start("pnpm", ["exec", "astro", "dev", "--port", SEED_PORT, "--host", "127.0.0.1", "--ignore-lock"], {
		own: true,
		env: { MATCHSHEET_DEV_SEED: "1" },
	});
	const status = `http://127.0.0.1:${SEED_PORT}/_emdash/api/setup/status`;
	try {
		for (let i = 0; i < 120; i++) {
			if (dev.exitCode !== null) throw new Error(`astro dev exited with code ${dev.exitCode} before seeding`);
			try {
				const res = await fetch(status);
				if (res.ok) {
					const body = /** @type {{ data?: { needsSetup?: boolean } }} */ (await res.json());
					if (body.data?.needsSetup === false) {
						log("Seed applied.");
						return;
					}
				}
			} catch {
				// Still starting.
			}
			await pause(2000);
		}
		throw new Error("timed out waiting for the seed");
	} finally {
		stop(dev);
		await pause(1500);
	}
}

if (!existsSync(BUILT)) {
	console.error(`[e2e:serve] ${BUILT} is missing: run \`pnpm build\` first.`);
	process.exit(1);
}

if (!hasLocalDatabase()) await seed();

log(`Serving the production build on http://127.0.0.1:${PORT}`);
const worker = start("pnpm", [
	"exec",
	"wrangler",
	"dev",
	"--config",
	BUILT,
	"--ip",
	"127.0.0.1",
	"--port",
	PORT,
	"--persist-to",
	STATE,
	"--show-interactive-dev-session=false",
]);

for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) {
	process.on(signal, () => {
		worker.kill(signal);
		process.exit(0);
	});
}
worker.on("exit", (code) => process.exit(code ?? 1));
