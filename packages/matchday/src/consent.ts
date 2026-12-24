/**
 * Append-only consent audit trail (Kenya DPA 2019).
 *
 * `consent_log` is tamper-evident by construction: this module is the
 * ONLY place that touches `ctx.storage.consent_log`, and it exposes a
 * single `logConsent` function that only ever writes brand-new rows
 * keyed by fresh ids. There is no update/delete path — callers cannot
 * mutate or remove a previously logged row through this module.
 */

import type { PluginContext } from "emdash/plugin";
import { generateToken } from "./tokens";
import type { Channel, ConsentAction, ConsentLogRow, Topic } from "./topics";

export interface LogConsentInput {
	fanId: string;
	action: ConsentAction;
	topic?: Topic;
	channel?: Channel;
	at?: string;
}

/** Appends one row per input, in a single write (budget.ts). */
export async function logConsent(ctx: PluginContext, ...inputs: LogConsentInput[]): Promise<ConsentLogRow[]> {
	const rows = inputs.map(
		(input): ConsentLogRow => ({
			id: generateToken(16),
			fanId: input.fanId,
			action: input.action,
			topic: input.topic,
			channel: input.channel,
			at: input.at ?? new Date().toISOString(),
		}),
	);
	const store = (ctx.storage as unknown as { consent_log: { putMany(items: Array<{ id: string; data: ConsentLogRow }>): Promise<void> } }).consent_log;
	if (rows.length > 0) await store.putMany(rows.map((row) => ({ id: row.id, data: row })));
	return rows;
}
