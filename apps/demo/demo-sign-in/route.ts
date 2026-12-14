/// <reference types="emdash/locals" />
// POST /_emdash/api/auth/demo/sign-in: the "Try the demo" sign-in route,
// injected by the demo's auth provider (provider.mjs). All decisions are in
// core.ts; this file only wires in Cloudflare's env, EmDash's database and
// plugin routes, and the Astro session.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import { ulid } from "emdash";

import { handleDemoSignIn, readConfig, type RateLimiter } from "./core";
import { kyselyUserStore } from "./store";

export const prerender = false;

export const POST: APIRoute = async ({ request, url, locals, session }) => {
	const bindings = env as unknown as Record<string, unknown>;
	const config = readConfig(bindings);
	const emdash = locals.emdash;
	if (config.enabled && !emdash?.db) {
		return Response.json({ error: { code: "NOT_CONFIGURED", message: "EmDash is not initialised" } }, { status: 500 });
	}
	return handleDemoSignIn({
		config,
		request,
		url,
		clientIp: request.headers.get("CF-Connecting-IP"),
		limiter: bindings.DEMO_SIGN_IN_LIMITER as RateLimiter | undefined,
		fetch: (input, init) => fetch(input, init),
		users: kyselyUserStore(emdash!.db),
		plugins: {
			handlePluginApiRoute: (pluginId, method, path, req) => emdash!.handlePluginApiRoute(pluginId, method, path, req),
		},
		session,
		now: () => Date.now(),
		newId: () => ulid(),
		log: (message) => console.log(`[demo-sign-in] ${message}`),
	});
};
