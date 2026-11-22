// Cron expressions for the demo Worker. Keep them in step with
// `triggers.crons` in wrangler.jsonc (tests/demo.test.ts checks this).

/** EmDash's general maintenance: scheduled publishing, plugin cron tasks. */
export const GENERAL_CRON = "* * * * *";

/** Nightly reset of the demo content from seed/seed.json, at 03:00 UTC. */
export const RESET_CRON = "0 3 * * *";
