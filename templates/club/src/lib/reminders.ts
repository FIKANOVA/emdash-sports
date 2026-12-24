// reminders.ts: the sign-up pages' side of the MatchSheet Matchday plugin.
//
// Pages call Matchday's public routes in-process, as standings.ts does for
// Sports. Matchday checks every field again, mails the confirmation and keeps
// the list; nothing about a supporter is stored or logged in site code.

export const MATCHDAY_PLUGIN_ID = "matchday";

export interface SignupTopic {
	id: string;
	label: string;
}

export interface Signup {
	/** The club turned on "Open email sign-up" in Matchday's settings. */
	open: boolean;
	topics: SignupTopic[];
}

const CLOSED: Signup = { open: false, topics: [] };

type RouteResult = { success: boolean; data?: unknown; error?: { message: string } };

interface PublicPluginRoutes {
	handlePublicPluginApiRoute?: (pluginId: string, method: string, path: string, request: Request) => Promise<RouteResult>;
}

type Answer = { ok: true; data: Record<string, unknown> } | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function callMatchday(locals: unknown, origin: URL, route: string, body: Record<string, unknown> = {}): Promise<Answer> {
	const handler = (locals as { emdash?: PublicPluginRoutes } | null)?.emdash?.handlePublicPluginApiRoute;
	if (!handler) return { ok: false, message: "unavailable" };
	const request = new Request(new URL(`/_emdash/api/plugins/${MATCHDAY_PLUGIN_ID}/${route}`, origin), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	try {
		const result = await handler(MATCHDAY_PLUGIN_ID, "POST", route, request);
		if (!result.success) return { ok: false, message: result.error?.message ?? "" };
		// Plugin routes may wrap their value in { data }.
		const data = isRecord(result.data) && isRecord(result.data.data) ? result.data.data : result.data;
		return isRecord(data) ? { ok: true, data } : { ok: false, message: "unexpected answer" };
	} catch {
		// No details: they could hold the address or code that was sent.
		console.error(`[matchsheet] matchday ${route} failed`);
		return { ok: false, message: "unavailable" };
	}
}

/** Whether sign-up is open and what it offers. Closed when Matchday is missing or older than 0.3.0. */
export async function loadSignup(locals: unknown, origin: URL): Promise<Signup> {
	const answer = await callMatchday(locals, origin, "signup");
	if (!answer.ok || answer.data.open !== true || !Array.isArray(answer.data.topics)) return CLOSED;
	const topics = answer.data.topics.filter((t): t is SignupTopic => isRecord(t) && typeof t.id === "string" && typeof t.label === "string");
	return topics.length > 0 ? { open: true, topics } : CLOSED;
}

/** What the visitor typed, and what is wrong with it, if anything. */
export interface SignupForm {
	email: string;
	topics: string[];
	errors: { email?: string; topics?: string };
	/** The hidden field people never see was filled in, so this is a bot. */
	bot: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readSignupForm(form: FormData, offered: readonly SignupTopic[]): SignupForm {
	const email = String(form.get("email") ?? "").trim();
	const chosen = new Set(form.getAll("topics").map(String));
	const topics = offered.map((t) => t.id).filter((id) => chosen.has(id));
	const errors: SignupForm["errors"] = {};
	if (email === "") errors.email = "Enter your email address.";
	else if (email.length > 254 || !EMAIL.test(email)) errors.email = "Enter an email address like name@example.com.";
	if (topics.length === 0) errors.topics = "Choose at least one kind of update.";
	return { email, topics, errors, bot: String(form.get("website") ?? "") !== "" };
}

/** Ask Matchday to email a confirmation link. False when the email could not be sent. */
export async function requestSignup(locals: unknown, origin: URL, form: Pick<SignupForm, "email" | "topics">): Promise<boolean> {
	const answer = await callMatchday(locals, origin, "subscribe", { email: form.email, topics: form.topics, channels: ["email"] });
	return answer.ok && answer.data.sent === true;
}

/** `invalid`: the code is wrong, used or expired. `failed`: ours to fix, so worth trying again. */
export type CodeResult = "done" | "invalid" | "failed";

/** Use an emailed code to confirm an address or to unsubscribe. */
export async function useCode(locals: unknown, origin: URL, action: "verify" | "unsubscribe", token: string): Promise<CodeResult> {
	if (token === "" || token.length > 256) return "invalid";
	const answer = await callMatchday(locals, origin, action, { token });
	if (answer.ok) return "done";
	return /token|code|too long/i.test(answer.message) ? "invalid" : "failed";
}

/**
 * Whether one of our own pages posted this. EmDash turns Astro's origin check
 * off (it guards its own routes instead), so these forms check for themselves.
 */
function fromOurPage(request: Request): boolean {
	const site = request.headers.get("Sec-Fetch-Site");
	if (site !== null) return site === "same-origin";
	return request.headers.get("Origin") === new URL(request.url).origin;
}

/** A form posted from our own page; null for a page view or anything else. */
export async function postedForm(request: Request): Promise<FormData | null> {
	if (request.method !== "POST" || !fromOurPage(request)) return null;
	try {
		return await request.formData();
	} catch {
		return null;
	}
}
