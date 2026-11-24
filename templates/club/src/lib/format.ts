// format.ts: dates and labels, rendered on the server in the club's time zone.

const FALLBACK_TZ = "UTC";

function safeZone(timeZone: string | undefined): string {
	if (!timeZone) return FALLBACK_TZ;
	try {
		new Intl.DateTimeFormat("en-GB", { timeZone });
		return timeZone;
	} catch {
		return FALLBACK_TZ;
	}
}

/** "Sat 5 Sept 2026" */
export function formatDay(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat("en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: safeZone(timeZone),
	}).format(date);
}

/** "16:00" */
export function formatTime(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat("en-GB", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: safeZone(timeZone),
	}).format(date);
}

/** "5 September 2026" */
export function formatLongDate(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: safeZone(timeZone),
	}).format(date);
}

/** "September 2026", for grouping fixture lists. */
export function formatMonth(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat("en-GB", {
		month: "long",
		year: "numeric",
		timeZone: safeZone(timeZone),
	}).format(date);
}

const EVENT_LABELS: Record<string, string> = {
	try: "Try",
	conversion: "Conversion",
	penalty: "Penalty goal",
	drop_goal: "Drop goal",
	penalty_try: "Penalty try",
	yellow_card: "Yellow card",
	red_card: "Red card",
	goal: "Goal",
	own_goal: "Own goal",
	penalty_goal: "Penalty",
};

/** A readable label for a match event type id from any built-in sport pack. */
export function eventLabel(type: string): string {
	return EVENT_LABELS[type] ?? type.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export const STATUS_LABELS: Record<string, string> = {
	upcoming: "Upcoming",
	live: "Live",
	ft: "Full time",
	postponed: "Postponed",
	cancelled: "Cancelled",
	abandoned: "Abandoned",
};

/** Plain-text excerpt from Portable Text, for meta descriptions. */
export function plainText(blocks: unknown, max = 160): string {
	if (!Array.isArray(blocks)) return "";
	const parts: string[] = [];
	for (const block of blocks) {
		if (typeof block !== "object" || block === null) continue;
		const children = (block as { children?: unknown }).children;
		if (!Array.isArray(children)) continue;
		for (const child of children) {
			const t = (child as { text?: unknown }).text;
			if (typeof t === "string") parts.push(t);
		}
	}
	const joined = parts.join(" ").replace(/\s+/g, " ").trim();
	return joined.length > max ? `${joined.slice(0, max - 1).trimEnd()}…` : joined;
}

/** "Saturday 21 November 2026", for day headings above match cards. */
export function formatLongDayHeading(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat("en-GB", {
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: safeZone(timeZone),
	}).format(date);
}
