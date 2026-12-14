// The demo is the club starter with a different seed and Worker. Pages,
// layouts and styles are read straight from templates/club/src (srcDir), so
// the demo always shows exactly what a new club site gets.
//
// Demo only: the "Try the demo" sign-in (demo-sign-in/, README "Signing in").
// It is registered here and nowhere else, and does nothing unless
// DEMO_SIGN_IN is "on".
import { fileURLToPath } from "node:url";

import { clubSiteConfig } from "../../templates/club/club-config.mjs";
import { demoSignIn, demoSignInGuard } from "./demo-sign-in/provider.mjs";

export default clubSiteConfig({
	srcDir: fileURLToPath(new URL("../../templates/club/src/", import.meta.url)),
	demoNotice:
		'Demo site with fictional data, reset every night at 03:00 UTC. <a href="/try-the-demo">Try the editor</a> · <a href="/about-this-demo">About this demo</a>.',
	authProviders: [demoSignIn()],
	integrations: [demoSignInGuard()],
});
