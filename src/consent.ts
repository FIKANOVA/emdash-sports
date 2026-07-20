/**
 * Append-only consent audit trail (Kenya DPA 2019).
 *
 * `consent_log` is tamper-evident by construction: this module is the
 * ONLY place that touches `ctx.storage.consent_log`, and it exposes a
 * single `logConsent` function that always `put`s a brand-new row
 * keyed by a fresh id. There is no update/delete path — callers cannot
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

export async function logConsent(ctx: PluginContext, input: LogConsentInput): Promise<ConsentLogRow> {
	const id = generateToken(16);
	const row: ConsentLogRow = {
		id,
		fanId: input.fanId,
		action: input.action,
		topic: input.topic,
		channel: input.channel,
		at: input.at ?? new Date().toISOString(),
	};
	await (ctx.storage as unknown as { consent_log: { put(id: string, data: ConsentLogRow): Promise<void> } }).consent_log.put(
		id,
		row,
	);
	return row;
}
