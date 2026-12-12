// apply-roles.mjs: load config/roles.json into MatchSheet Roles on a demo
// site, through the plugin's admin routes. Prints the plan unless --apply is
// given. Creates no accounts: the demo account must already exist.
//
//   node scripts/apply-roles.mjs                     print the requests
//   MATCHSHEET_DEMO_URL=https://... \
//   EMDASH_TOKEN=<admin API token> \
//   DEMO_USER_ID=<EmDash user id of the demo account> \
//   node scripts/apply-roles.mjs --apply             send them
//
// The token needs an Admin (plugins:manage). Pass it in the environment,
// never on the command line or in a file in the repository.

import { readFileSync } from "node:fs";

import { rolesRequests } from "./roles-plan.mjs";

const config = JSON.parse(readFileSync(new URL("../config/roles.json", import.meta.url), "utf8"));
const apply = process.argv.includes("--apply");
const base = process.env.MATCHSHEET_DEMO_URL ?? "https://matchsheet.templates.fikanova.com";
const token = process.env.EMDASH_TOKEN ?? "";
const demoUserId = process.env.DEMO_USER_ID ?? "<DEMO_USER_ID>";

const requests = rolesRequests(config, demoUserId);

if (!apply) {
	console.log(`Plan for ${base} (dry run; add --apply to send):`);
	for (const r of requests) {
		console.log(`POST /_emdash/api/plugins/roles/${r.route} ${JSON.stringify(r.body)}${r.expect ? `  -> expect ${r.expect}` : ""}`);
	}
	process.exit(0);
}

if (!token || demoUserId.startsWith("<")) {
	console.error("Set EMDASH_TOKEN and DEMO_USER_ID to apply.");
	process.exit(1);
}

let failed = false;
for (const r of requests) {
	const response = await fetch(new URL(`/_emdash/api/plugins/roles/${r.route}`, base), {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/json",
			"X-EmDash-Request": "1",
		},
		body: JSON.stringify(r.body),
	});
	const text = await response.text();
	const ok = response.ok && (!r.expect || text.includes(`"${r.expect}"`));
	if (!ok) failed = true;
	console.log(`${ok ? "ok  " : "FAIL"} ${r.route} ${response.status} ${text.slice(0, 300)}`);
}
process.exit(failed ? 1 : 0);
