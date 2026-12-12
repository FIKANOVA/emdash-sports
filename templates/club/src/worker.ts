// Worker entry point (wrangler.jsonc `main`). EmDashWorker serves the Astro
// site and runs the Cron Trigger: scheduled publishing and plugin cron tasks.
// Exporting it as the default entrypoint lets those cron runs purge cached
// pages when an entry goes live (EmDash 1.7). PluginBridge is how the
// sandboxed MatchSheet plugins reach content, storage and email.
export {
	EmDashWorker as default,
	EmDashRoom,
	EmDashRoomSite,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";
