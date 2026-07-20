// reminders.test.ts -- the reminder-sweep dedup gate (this milestone's
// core acceptance criterion): calling the sweep twice for the same
// event/fixture within its window sends the reminder only once. Mirrors
// the rigor of dashcommerce's tickets/scan.test.ts exactly-once test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeCtx } from "./test-support";
import { handleSubscribe, handleVerify } from "./plugin";
import { runReminderSweep } from "./reminders";

async function subscribedFan(ctx: any, email: string, topic: string) {
	const sub = await handleSubscribe({ email, topics: [topic as any], channels: ["email"] }, ctx);
	await handleVerify({ token: (sub as any).verificationToken }, ctx);
	return sub.fanId;
}

/** Only the reminder emails, excluding the double-opt-in "Confirm your
 * subscription" email sent during test setup -- so assertions on
 * `reminderEmails(email)` count exactly what the sweep produced. */
function reminderEmails(email: { sent: Array<{ to: string; subject: string; text: string }> }) {
	return email.sent.filter((m) => m.subject !== "Confirm your subscription");
}

test("reminder sweep: pre-kickoff reminder sent only once across two sweep runs (events collection)", async () => {
	const soonIso = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1h from now
	const { ctx, email } = fakeCtx({
		contentByCollection: {
			events: [{ id: "event-1", data: { title: "Cup Final", event_date: soonIso, venue: "Nyayo Stadium" } }],
			fixtures_results: [],
		},
	});
	await subscribedFan(ctx, "fan@example.com", "events");

	const firstCount = await runReminderSweep(ctx);
	assert.equal(firstCount, 1, "first sweep sends exactly one reminder");
	assert.equal(reminderEmails(email).length, 1);

	const secondCount = await runReminderSweep(ctx);
	assert.equal(secondCount, 0, "second sweep sends nothing new (deduped)");
	assert.equal(reminderEmails(email).length, 1, "no additional reminder email was sent");

	// Exactly one reminder_sends row exists for this (fan, event, kind).
	const rows = Array.from((ctx.storage as any).reminder_sends._rows.values());
	assert.equal(rows.length, 1);
	assert.equal((rows[0] as any).kind, "pre-kickoff");
	assert.equal((rows[0] as any).refId, "event-1");
});

test("reminder sweep: pre-kickoff reminder sent only once across two sweep runs (fixtures_results collection)", async () => {
	const soonIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2h from now
	const { ctx, email } = fakeCtx({
		contentByCollection: {
			events: [],
			fixtures_results: [
				{
					id: "fixture-1",
					data: {
						date: soonIso,
						competition: "Kenya Cup",
						venue: "RFUEA Ground",
						home_team: { name: "Nondescripts" },
						away_team: { name: "Kabras Sugar" },
						match_status: "upcoming",
					},
				},
			],
		},
	});
	await subscribedFan(ctx, "fan@example.com", "competitions");

	const firstCount = await runReminderSweep(ctx);
	assert.equal(firstCount, 1);

	const secondCount = await runReminderSweep(ctx);
	assert.equal(secondCount, 0);
	assert.equal(reminderEmails(email).length, 1);
});

test("reminder sweep: full-time-result sent only once, and independently of pre-kickoff dedup", async () => {
	const pastIso = new Date(Date.now() - 60 * 60 * 1000).toISOString(); // kicked off 1h ago
	const { ctx, email } = fakeCtx({
		contentByCollection: {
			events: [],
			fixtures_results: [
				{
					id: "fixture-2",
					data: {
						date: pastIso,
						competition: "Kenya Cup",
						home_team: { name: "Nondescripts" },
						away_team: { name: "Impala" },
						home_score: 24,
						away_score: 17,
						match_status: "ft",
					},
				},
			],
		},
	});
	await subscribedFan(ctx, "fan@example.com", "competitions");

	// Past kickoff -- outside the pre-kickoff window, so only the
	// full-time-result reminder should fire.
	const firstCount = await runReminderSweep(ctx);
	assert.equal(firstCount, 1);
	const reminders = reminderEmails(email);
	assert.equal(reminders.length, 1);
	assert.match(reminders[0]!.subject, /Full time/);

	const secondCount = await runReminderSweep(ctx);
	assert.equal(secondCount, 0, "second sweep does not re-send the full-time result");
	assert.equal(reminderEmails(email).length, 1);
});

test("reminder sweep: fixture outside the 24h window is not reminded", async () => {
	const farIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(); // 72h out
	const { ctx, email } = fakeCtx({
		contentByCollection: {
			events: [],
			fixtures_results: [
				{
					id: "fixture-3",
					data: {
						date: farIso,
						competition: "Kenya Cup",
						home_team: { name: "Nondescripts" },
						away_team: { name: "Mwamba" },
						match_status: "upcoming",
					},
				},
			],
		},
	});
	await subscribedFan(ctx, "fan@example.com", "competitions");

	const count = await runReminderSweep(ctx);
	assert.equal(count, 0);
	assert.equal(reminderEmails(email).length, 0);
});

test("reminder sweep: only email-channel subscribers of the matching topic are notified", async () => {
	const soonIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
	const { ctx, email } = fakeCtx({
		contentByCollection: {
			events: [{ id: "event-9", data: { title: "Sevens Day", event_date: soonIso } }],
			fixtures_results: [],
		},
	});
	// Subscribed to a different topic -- should NOT receive the "events" reminder.
	await subscribedFan(ctx, "wrong-topic@example.com", "news");
	// Subscribed to the right topic -- SHOULD receive it.
	await subscribedFan(ctx, "right-topic@example.com", "events");

	const count = await runReminderSweep(ctx);
	assert.equal(count, 1);
	const reminders = reminderEmails(email);
	assert.equal(reminders.length, 1);
	assert.equal(reminders[0]!.to, "right-topic@example.com");
});
