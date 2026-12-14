// Demo Worker entry point (wrangler.jsonc `main`). The same as the club
// starter's, plus a nightly reset: the RESET_CRON trigger restores the
// demo content from seed/seed.json and removes the shared demo account (and
// with it every demo session); every other trigger is EmDash's general
// maintenance. Extending EmDashWorker keeps it the default entrypoint, so
// scheduled publishing can purge cached pages (EmDash 1.7), and so can the
// reset.
import {
	createScheduledHandler,
	EmDashRoom,
	EmDashRoomSite,
	EmDashWorker,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";

import { GENERAL_CRON, RESET_CRON } from "./schedule";

export { EmDashRoom, EmDashRoomSite, PluginBridge };

const maintenance = createScheduledHandler({
	generalCron: GENERAL_CRON,
	invalidateViaDefaultEntrypoint: true,
});

/**
 * Restore the seed, then purge the cached pages that showed the old content.
 * `purge` is the Worker's own emdashInvalidateCache, called through its
 * loopback binding, as EmDash's scheduled publishing does: a cron run purges
 * through the default entrypoint.
 */
async function nightlyReset(purge: (tags: string[]) => Promise<void>): Promise<void> {
	try {
		const [{ withEmDashRuntime }, { resetDemo }, { removeDemoVisitors }, { kyselyVisitorStore }] = await Promise.all([
			import("emdash/middleware"),
			import("./reset"),
			import("../demo-sign-in/cleanup"),
			import("../demo-sign-in/store"),
		]);
		// Content first (reset.ts), then the demo account's uploads, Roles
		// assignments and the account itself, which signs every visitor out.
		const report = await withEmDashRuntime(async (runtime) => {
			const content = await resetDemo(runtime);
			const visitors = await removeDemoVisitors(kyselyVisitorStore(runtime.db), runtime);
			return { ...content, visitors, errors: [...content.errors, ...visitors.errors] };
		});
		const level = report.errors.length > 0 ? "error" : "log";
		console[level](`[demo-reset] ${JSON.stringify(report)}`);
		if (report.purgeTags.length > 0) {
			await purge(report.purgeTags);
			console.log(`[demo-reset] purged cached pages tagged ${report.purgeTags.join(", ")}`);
		}
	} catch (error) {
		console.error("[demo-reset] failed:", error);
	}
}

export default class DemoWorker extends EmDashWorker {
	override scheduled(controller: ScheduledController): void | Promise<void> {
		if (controller.cron === RESET_CRON) {
			this.ctx.waitUntil(nightlyReset((tags) => this.ctx.exports.default.emdashInvalidateCache(tags)));
			return;
		}
		return maintenance(controller, this.env, this.ctx);
	}
}
