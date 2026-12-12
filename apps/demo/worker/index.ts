// Demo Worker entry point (wrangler.jsonc `main`). The same as the club
// starter's, plus a nightly reset: the RESET_CRON trigger restores the
// demo content from seed/seed.json; every other trigger is EmDash's general
// maintenance. Extending EmDashWorker keeps it the default entrypoint, so
// scheduled publishing can purge cached pages (EmDash 1.7).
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

async function nightlyReset(): Promise<void> {
	try {
		const [{ withEmDashRuntime }, { resetDemo }] = await Promise.all([
			import("emdash/middleware"),
			import("./reset"),
		]);
		const report = await withEmDashRuntime((runtime) => resetDemo(runtime));
		const level = report.errors.length > 0 ? "error" : "log";
		console[level](`[demo-reset] ${JSON.stringify(report)}`);
	} catch (error) {
		console.error("[demo-reset] failed:", error);
	}
}

export default class DemoWorker extends EmDashWorker {
	override scheduled(controller: ScheduledController): void | Promise<void> {
		if (controller.cron === RESET_CRON) {
			this.ctx.waitUntil(nightlyReset());
			return;
		}
		return maintenance(controller, this.env, this.ctx);
	}
}
