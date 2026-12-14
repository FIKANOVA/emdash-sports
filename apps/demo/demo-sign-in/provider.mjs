// The demo's "Try the demo" auth provider: an EmDash AuthProviderDescriptor
// (EmDash 1.7 `authProviders`). Registered only in apps/demo/astro.config.mjs;
// the club starter does not contain it. At run time it does nothing unless
// DEMO_SIGN_IN is "on" (wrangler.jsonc vars).
import { fileURLToPath } from "node:url";

const here = (/** @type {string} */ file) => fileURLToPath(new URL(file, import.meta.url));

/** @returns {import("emdash").AuthProviderDescriptor} */
export function demoSignIn() {
	return {
		id: "demo",
		label: "Try the demo",
		adminEntry: here("./admin.mjs"),
		routes: [
			{ pattern: "/_emdash/api/auth/demo/sign-in", entrypoint: here("./route.ts") },
			{ pattern: "/try-the-demo", entrypoint: here("./page.astro") },
		],
		// The sign-in route must work for signed-out visitors. EmDash still
		// applies its Origin check to POSTs on public routes.
		publicRoutes: ["/_emdash/api/auth/demo/sign-in"],
		// Ids of demo accounts whose nightly clean-up did not finish (cleanup.ts).
		storage: { leftovers: { indexes: [] } },
	};
}

/** Astro integration: the guard middleware for the demo account (guard.ts). */
export function demoSignInGuard() {
	return {
		name: "matchsheet-demo:sign-in-guard",
		hooks: {
			"astro:config:setup": (/** @type {{ addMiddleware: (m: { entrypoint: string, order: "pre" | "post" }) => void }} */ { addMiddleware }) => {
				addMiddleware({ entrypoint: here("./guard.ts"), order: "post" });
			},
		},
	};
}
