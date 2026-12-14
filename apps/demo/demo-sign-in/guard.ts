/// <reference types="emdash/locals" />
// Middleware (added by integration.mjs, after EmDash's own): while signed in
// as the demo account, refuse the few admin features that would keep a
// visitor signed in beyond the four-hour session or the nightly reset
// (passkeys, API tokens, OAuth and device authorisation). See core.ts.
import { defineMiddleware } from "astro:middleware";

import { DEMO_EMAIL, isBlockedForDemo } from "./core";

export const onRequest = defineMiddleware((context, next) => {
	const email = context.locals.user?.email;
	if (typeof email === "string" && email.toLowerCase() === DEMO_EMAIL && isBlockedForDemo(context.url.pathname)) {
		return Response.json(
			{ error: { code: "FORBIDDEN", message: "Not available to the shared demo account." } },
			{ status: 403, headers: { "Cache-Control": "no-store" } },
		);
	}
	return next();
});
