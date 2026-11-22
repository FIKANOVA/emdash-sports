// The demo is the club starter with a different seed and Worker. Pages,
// layouts and styles are read straight from templates/club/src (srcDir), so
// the demo always shows exactly what a new club site gets.
import { fileURLToPath } from "node:url";

import { clubSiteConfig } from "../../templates/club/club-config.mjs";

export default clubSiteConfig({
	srcDir: fileURLToPath(new URL("../../templates/club/src/", import.meta.url)),
	demoNotice:
		'Demo site with fictional data, reset every night at 03:00 UTC. <a href="/about-this-demo">About this demo</a>.',
});
