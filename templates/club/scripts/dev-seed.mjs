// dev-seed.mjs: apply seed/seed.json automatically the first time `pnpm dev`
// starts against an empty local database, so a fresh clone needs no visit to
// the setup wizard or the dev-bypass address.
//
// How: an Astro integration waits for the dev server to listen, asks
// EmDash's setup status route whether setup is still needed, and only then
// calls EmDash's own dev-bypass route (GET /_emdash/api/setup/dev-bypass).
// That route works only under `astro dev`; it applies the seed with
// onConflict "skip", creates the local admin dev@emdash.local and marks
// setup complete. Once setup is complete this does nothing, so content you
// delete locally does not come back on the next start.
//
// Turn it off with MATCHSHEET_DEV_SEED=0 (for example to try the setup
// wizard yourself).

const STATUS_PATH = "/_emdash/api/setup/status";
const BYPASS_PATH = "/_emdash/api/setup/dev-bypass";

/**
 * @typedef {{ status: number, json(): Promise<unknown> }} MinimalResponse
 * @typedef {(url: string, init?: { method?: string, redirect?: "manual" }) => Promise<MinimalResponse>} MinimalFetch
 * @typedef {"seeded" | "already-set-up" | "failed"} DevSeedOutcome
 */

/** @param {number} ms */
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Seed the local site if EmDash says setup is still needed.
 *
 * @param {string} baseUrl  The dev server's origin, e.g. http://localhost:4321
 * @param {{ fetch?: MinimalFetch, attempts?: number, delayMs?: number, log?: (msg: string) => void }} [options]
 * @returns {Promise<{ outcome: DevSeedOutcome, detail?: string }>}
 */
export async function ensureDevSeed(baseUrl, options = {}) {
	const doFetch = options.fetch ?? /** @type {MinimalFetch} */ (/** @type {unknown} */ (globalThis.fetch));
	const attempts = options.attempts ?? 10;
	const delayMs = options.delayMs ?? 1000;
	const log = options.log ?? (() => {});
	const origin = baseUrl.replace(/\/+$/, "");

	let lastError = "";
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			const status = await doFetch(`${origin}${STATUS_PATH}`);
			if (status.status !== 200) throw new Error(`setup status answered ${status.status}`);
			const body = /** @type {{ data?: { needsSetup?: unknown } }} */ (await status.json());
			if (body?.data?.needsSetup !== true) return { outcome: "already-set-up" };

			log("Empty local database: applying seed/seed.json through EmDash's dev setup route…");
			const bypass = await doFetch(`${origin}${BYPASS_PATH}`);
			if (bypass.status !== 200) throw new Error(`dev setup answered ${bypass.status}`);
			return { outcome: "seeded" };
		} catch (error) {
			// The first requests can fail while Vite and workerd are still starting.
			lastError = error instanceof Error ? error.message : String(error);
			if (attempt < attempts) await pause(delayMs);
		}
	}
	return { outcome: "failed", detail: lastError };
}

/**
 * Astro integration: run ensureDevSeed once the dev server is listening.
 * Does nothing for `astro build` or `astro preview`.
 *
 * @returns {import("astro").AstroIntegration}
 */
export function devSeed() {
	return {
		name: "matchsheet:dev-seed",
		hooks: {
			"astro:server:start": ({ address, logger }) => {
				if (process.env.MATCHSHEET_DEV_SEED === "0") return;
				const host = address.family === "IPv6" ? `[${address.address}]` : address.address;
				// "::" and "0.0.0.0" mean every interface; ask on loopback.
				const loopback = host === "[::]" || host === "0.0.0.0" ? "localhost" : host;
				const baseUrl = `http://${loopback}:${address.port}`;
				// Not awaited: the server must keep starting while this waits on it.
				void ensureDevSeed(baseUrl, { log: (msg) => logger.info(msg) }).then((result) => {
					if (result.outcome === "seeded") {
						logger.info(`Seed applied. Sign in at ${baseUrl}/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`);
					} else if (result.outcome === "failed") {
						logger.warn(
							`Could not seed automatically (${result.detail}). Open ${baseUrl}${BYPASS_PATH}?redirect=/ once instead.`,
						);
					}
				});
			},
		},
	};
}
