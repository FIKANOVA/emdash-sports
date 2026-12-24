// budget.ts: how much work one run may do.
//
// On Cloudflare, EmDash runs a sandboxed plugin with at most 30 calls out of
// the sandbox per hook or route. Every storage, KV, settings, content, email,
// cron and log call is one, and the 31st throws. The limit is not enforced in
// local development. So: read and write in bulk, count the calls, and leave
// the rest of a long job to the next run.

import type { PluginContext } from "emdash/plugin";

export const MAX_CALLS = 30;

const GROUPS = new Set(["kv", "settings", "content", "email", "cron", "log"]);

export interface Budget {
	/** The same context, with its calls counted. */
	ctx: PluginContext;
	/** Calls that may still be made. */
	left(): number;
}

export function withBudget(ctx: PluginContext): Budget {
	let used = 0;
	const counted = <T extends object>(group: T): T =>
		new Proxy(group, {
			get(target, name) {
				const value: unknown = Reflect.get(target, name);
				if (typeof value !== "function") return value;
				return (...args: unknown[]) => {
					used += 1;
					return value.apply(target, args) as unknown;
				};
			},
		});
	const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;
	const metered = new Proxy(ctx, {
		get(target, name) {
			const value: unknown = Reflect.get(target, name);
			if (!isObject(value)) return value;
			if (name === "storage") {
				return new Proxy(value, {
					get(storage, collection) {
						const found: unknown = Reflect.get(storage, collection);
						return isObject(found) ? counted(found) : found;
					},
				});
			}
			return GROUPS.has(String(name)) ? counted(value) : value;
		},
	});
	return { ctx: metered, left: () => MAX_CALLS - used };
}
