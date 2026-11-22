// Demo Worker entry point (wrangler.jsonc `main`). The same as the club
// starter's, plus a nightly reset: the RESET_CRON trigger restores the
// demo content from seed/seed.json; every other trigger is EmDash's general
// maintenance.
import handler, {
	createScheduledHandler,
	EmDashRoom,
	EmDashRoomSite,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";

import { GENERAL_CRON, RESET_CRON } from "./schedule";

export { EmDashRoom, EmDashRoomSite, PluginBridge };

const maintenance = createScheduledHandler({ generalCron: GENERAL_CRON });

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

export default {
	...handler,
	scheduled(controller, env, ctx) {
		if (controller.cron === RESET_CRON) {
			ctx.waitUntil(nightlyReset());
			return;
		}
		return maintenance(controller, env, ctx);
	},
} satisfies ExportedHandler;
