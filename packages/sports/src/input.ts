// input.ts: validation for route input. Public routes are internet-facing,
// so every value is checked here before it reaches content or storage.
// Sandboxed routes receive a parsed JSON body or query-string record; a
// query value may be an array when a parameter repeats.

import { isRecord } from "./fixtures";
import type { SliceQuery } from "./tables";

const MAX_LEN = 200;
// Printable characters only; no control characters in keys or ICS output.
const SAFE = /^[^\u0000-\u001f\u007f]+$/;

export class InputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InputError";
	}
}

function field(raw: Record<string, unknown>, name: string, required: boolean): string | null {
	let value = raw[name];
	if (Array.isArray(value)) value = value[0];
	if (value === undefined || value === null || value === "") {
		if (required) throw new InputError(`${name} is required.`);
		return null;
	}
	if (typeof value === "number" && Number.isFinite(value)) value = String(value);
	if (typeof value !== "string") throw new InputError(`${name} must be text.`);
	const s = value.trim();
	if (s.length === 0) {
		if (required) throw new InputError(`${name} is required.`);
		return null;
	}
	if (s.length > MAX_LEN || !SAFE.test(s)) throw new InputError(`${name} is not valid.`);
	return s;
}

function record(raw: unknown): Record<string, unknown> {
	if (raw === undefined || raw === null) return {};
	if (!isRecord(raw)) throw new InputError("Input must be an object.");
	return raw;
}

/** `{ competition, season?, group? }` for standings and calendar feeds. */
export function parseSlice(raw: unknown): SliceQuery {
	const r = record(raw);
	return {
		competition: field(r, "competition", true) as string,
		season: field(r, "season", false),
		group: field(r, "group", false) ?? field(r, "pool", false),
	};
}

/** `{ id }` for one fixture. */
export function parseId(raw: unknown): string {
	return field(record(raw), "id", true) as string;
}

/** The calendar route accepts either a fixture id or a competition slice. */
export function parseCalendar(raw: unknown): { id: string } | { slice: SliceQuery } {
	const r = record(raw);
	const id = field(r, "id", false);
	return id ? { id } : { slice: parseSlice(r) };
}
