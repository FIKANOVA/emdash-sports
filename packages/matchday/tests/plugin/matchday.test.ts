// Plugin-level test (SPEC MS-15, short of the demo site): the built plugin
// runs in workerd through EmDash's production sandbox runner, with real
// collections, real routes and the test host's captured email transport.
// All clubs and addresses are fictional.
import { afterEach, describe, expect, it } from "vitest";
import { createPluginRuntimeTestHost, type PluginRuntimeTestHost } from "@emdash-cms/plugin-test";

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

const SECRET = "test-only-cron-value";
const hours = (h: number) => new Date(Date.now() + h * 60 * 60 * 1000).toISOString();

async function call(h: PluginRuntimeTestHost, route: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
	const response = await h.actions.routes.request(route, { method: "POST", body });
	const json = (await response.json()) as Record<string, unknown>;
	if (!response.ok) throw new Error(`${route} failed (${response.status}): ${JSON.stringify(json)}`);
	// Plugin route responses are wrapped in { data }.
	return (json.data ?? json) as Record<string, unknown>;
}

async function setUpSite(): Promise<PluginRuntimeTestHost> {
	const h = await createPluginRuntimeTestHost({ site: { name: "Riverside RFC", url: "https://riverside.example" } });
	host = h;
	await h.fixtures.collection({
		slug: "fixtures_results",
		label: "Fixtures",
		fields: [
			{ slug: "date", label: "Kick-off", type: "string" },
			{ slug: "competition", label: "Competition", type: "string" },
			{ slug: "venue", label: "Venue", type: "string" },
			{ slug: "home_team", label: "Home team", type: "string" },
			{ slug: "away_team", label: "Away team", type: "string" },
			{ slug: "home_score", label: "Home score", type: "number" },
			{ slug: "away_score", label: "Away score", type: "number" },
			{ slug: "match_status", label: "Status", type: "string" },
		],
	});
	// An empty events collection, so the sweep reads it without an error.
	await h.fixtures.collection({
		slug: "events",
		label: "Events",
		fields: [
			{ slug: "title", label: "Title", type: "string" },
			{ slug: "event_date", label: "Starts", type: "string" },
		],
	});
	await h.fixtures.collection({
		slug: "clubs",
		label: "Clubs",
		fields: [{ slug: "name", label: "Name", type: "string" }],
	});
	// Fixtures name the competition by slug; the email uses its name.
	await h.fixtures.collection({
		slug: "competitions",
		label: "Competitions",
		fields: [{ slug: "name", label: "Name", type: "string" }],
	});
	await h.fixtures.content("competitions", { slug: "fictional-league", status: "published", data: { name: "Fictional League" } });
	await h.fixtures.content("clubs", { slug: "riverside", status: "published", data: { name: "Riverside RFC" } });
	await h.fixtures.content("clubs", { slug: "hillcrest", status: "published", data: { name: "Hillcrest Hawks" } });
	await h.fixtures.content("fixtures_results", {
		status: "published",
		data: {
			date: hours(3),
			competition: "fictional-league",
			venue: "Riverside Park",
			home_team: "riverside",
			away_team: "hillcrest",
			match_status: "upcoming",
		},
	});
	await h.fixtures.content("fixtures_results", {
		status: "published",
		data: {
			date: hours(-2),
			competition: "fictional-league",
			home_team: "hillcrest",
			away_team: "riverside",
			home_score: 10,
			away_score: 27,
			match_status: "ft",
		},
	});
	await h.fixtures.plugin.setting("cronSecret", SECRET);
	await h.fixtures.plugin.setting("timeZone", "Europe/London");
	return h;
}

type Email = { to?: unknown; subject?: unknown; text?: unknown; message?: { to?: unknown; subject?: unknown } };
const recipient = (m: Email) => String(m.to ?? m.message?.to ?? "");
const subject = (m: Email) => String(m.subject ?? m.message?.subject ?? "");
const body = (m: Email) => String(m.text ?? (m.message as { text?: unknown } | undefined)?.text ?? "");

/** The code from the newest captured email to an address with this subject. */
async function codeFromEmail(h: PluginRuntimeTestHost, to: string, wanted: string): Promise<string> {
	const mail = ((await h.inspect.email()) as Email[]).filter((m) => recipient(m) === to && subject(m) === wanted).at(-1);
	if (!mail) throw new Error(`No "${wanted}" email to ${to}`);
	const match = /(?:^|\n)(?:Unsubscribe code|Code): (\S+)/.exec(body(mail));
	if (!match) throw new Error(`No code in the "${wanted}" email`);
	return match[1]!;
}

describe("MS-15: reminders through the sandbox", () => {
	it("sends a pre-match reminder and a full-time result to a confirmed address, and none to an unconfirmed one", async () => {
		const h = await setUpSite();

		const confirmed = await call(h, "subscribe", {
			email: "confirmed@example.test",
			topics: ["competitions"],
			channels: ["email"],
		});
		// The public answer never carries the confirmation code.
		expect(confirmed).toEqual({ sent: true });
		const token = await codeFromEmail(h, "confirmed@example.test", "Confirm your subscription");
		await call(h, "verify", { token });

		const pending = await call(h, "subscribe", {
			email: "unconfirmed@example.test",
			topics: ["competitions"],
			channels: ["email"],
		});
		expect(pending).toEqual({ sent: true });

		const first = await call(h, "cron-trigger", { secret: SECRET });
		expect(first.remindersSent).toBe(2);

		const mail = (await h.inspect.email()) as Email[];
		const toConfirmed = mail.filter((m) => recipient(m) === "confirmed@example.test").map(subject);
		const toPending = mail.filter((m) => recipient(m) === "unconfirmed@example.test").map(subject);
		expect(toConfirmed).toEqual(
			expect.arrayContaining([
				"Confirm your subscription",
				"Coming up: Riverside RFC v Hillcrest Hawks (Fictional League)",
				"Full time: Hillcrest Hawks v Riverside RFC (Fictional League)",
			]),
		);
		expect(toConfirmed).toHaveLength(3);
		// Readable text: the competition's name, not its slug, and a local date and time.
		const toFan = mail.filter((m) => recipient(m) === "confirmed@example.test");
		const reminderBody = body(toFan.find((m) => subject(m).startsWith("Coming up:"))!);
		expect(reminderBody).toMatch(
			/^Riverside RFC v Hillcrest Hawks \(Fictional League\) kicks off at Riverside Park on [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+ \d{4} at \d{2}:\d{2}\./,
		);
		expect(body(toFan.find((m) => subject(m).startsWith("Full time:"))!)).toMatch(
			/^Full time: Hillcrest Hawks 10, Riverside RFC 27 \(Fictional League\)\./,
		);
		expect(mail.map(body).join("\n")).not.toContain("fictional-league");
		expect(toPending).toEqual(["Confirm your subscription"]);

		// A second sweep sends nothing new.
		const second = await call(h, "cron-trigger", { secret: SECRET });
		expect(second.remindersSent).toBe(0);
		expect(((await h.inspect.email()) as Email[]).length).toBe(mail.length);

		// The reminder's own unsubscribe code works through the public route.
		const stop = await codeFromEmail(h, "confirmed@example.test", "Coming up: Riverside RFC v Hillcrest Hawks (Fictional League)");
		expect(await call(h, "unsubscribe", { token: stop })).toEqual({ unsubscribed: true });
	});

	it("rejects cron-trigger with the wrong secret", async () => {
		const h = await setUpSite();
		const response = await h.actions.routes.request("cron-trigger", { method: "POST", body: { secret: "wrong-secret-value" } });
		expect(response.ok).toBe(false);
	});

	it("schedules the sweep when the plugin is activated", async () => {
		const h = await setUpSite();
		await h.actions.plugin.activate();
		const tasks = await h.inspect.scheduledTasks();
		expect(JSON.stringify(tasks)).toContain("reminder-sweep");
	});
});
