// Worker entry point (wrangler.jsonc `main`). EmDash's handler serves the
// Astro site; PluginBridge is how the sandboxed MatchSheet plugins reach
// content, storage and email; the scheduled handler runs scheduled
// publishing and plugin cron tasks from the Cron Trigger.
import handler, {
	createScheduledHandler,
	EmDashRoom,
	EmDashRoomSite,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";

export { EmDashRoom, EmDashRoomSite, PluginBridge };

export default {
	...handler,
	scheduled: createScheduledHandler(),
} satisfies ExportedHandler;
