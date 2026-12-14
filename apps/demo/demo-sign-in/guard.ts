/// <reference types="emdash/locals" />
// Middleware (added by provider.mjs's integration, after EmDash's own). For
// requests signed in as the demo account it applies limits.ts: no session
// without the sign-in route's marker, no blocked routes, small images only,
// and caps on drafts and uploads. Everyone else passes straight through.
import { defineMiddleware } from "astro:middleware";

import { DEMO_COLLECTIONS, DEMO_EMAIL, DEMO_MARKER_KEY, SESSION_TTL_SECONDS } from "./core";
import { decideDemoRequest, SESSION_CREATES_KEY, SESSION_UPLOADS_KEY } from "./limits";
import { countDemoContent, countDemoMedia } from "./store";

declare global {
	namespace App {
		interface SessionData {
			demoSignInAt: number;
			demoCreates: number;
			demoUploads: number;
		}
	}
}

function json(status: number, code: string, message: string): Response {
	return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

export const onRequest = defineMiddleware(async (context, next) => {
	const user = context.locals.user;
	if (!user || user.email.toLowerCase() !== DEMO_EMAIL) return next();
	const { session } = context;
	const db = context.locals.emdash?.db;

	const [marker, creates, uploads] = session
		? await Promise.all([session.get(DEMO_MARKER_KEY), session.get(SESSION_CREATES_KEY), session.get(SESSION_UPLOADS_KEY)])
		: [undefined, 0, 0];
	const decision = await decideDemoRequest({
		pathname: context.url.pathname,
		method: context.request.method,
		request: context.request,
		marker,
		now: Date.now(),
		sessionCounts: { create: creates ?? 0, upload: uploads ?? 0 },
		accountCount: async (action) => {
			if (!db) throw new Error("no database");
			return action === "create" ? countDemoContent(db, user.id, DEMO_COLLECTIONS) : countDemoMedia(db, user.id);
		},
	});

	if (decision.kind === "sign-out") {
		// A demo session that did not come through the sign-in route, or has
		// outlived it: end it.
		session?.destroy();
		const isPage = context.request.method === "GET" && context.url.pathname.startsWith("/_emdash/admin");
		return isPage ? context.redirect("/try-the-demo") : json(401, "NOT_AUTHENTICATED", "Your demo session has ended. Sign in again.");
	}
	if (decision.kind === "refuse") return json(decision.status, decision.code, decision.message);
	if (decision.count && session) {
		const key = decision.count === "create" ? SESSION_CREATES_KEY : SESSION_UPLOADS_KEY;
		const current = decision.count === "create" ? (creates ?? 0) : (uploads ?? 0);
		session.set(key, current + 1, { ttl: SESSION_TTL_SECONDS });
	}
	return next();
});
