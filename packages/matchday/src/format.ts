// format.ts: dates and times for email text, in the club's time zone.
//
// Web APIs only (Intl), so it runs in the plugin sandbox. The time zone
// comes from the `timeZone` setting (settings.ts): EmDash 1.7 keeps a site
// time zone in its own settings but does not expose it to plugins.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** True when `timeZone` is an IANA name this runtime knows. */
export function isTimeZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat("en-GB", { timeZone });
		return true;
	} catch {
		return false;
	}
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
	return parts.find((p) => p.type === type)?.value ?? "";
}

/** "Tuesday 15 December 2026" for the instant `ms` in `timeZone`. */
export function formatDate(ms: number, timeZone: string): string {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone,
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric",
	}).formatToParts(new Date(ms));
	return `${part(parts, "weekday")} ${part(parts, "day")} ${part(parts, "month")} ${part(parts, "year")}`;
}

/** "14:00" (24-hour clock) for the instant `ms` in `timeZone`. */
export function formatTime(ms: number, timeZone: string): string {
	const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(
		new Date(ms),
	);
	return `${part(parts, "hour")}:${part(parts, "minute")}`;
}

/**
 * When something happens, as it reads after "kicks off" or "starts":
 * "on Tuesday 15 December 2026 at 14:00". A date with no time
 * ("2026-12-15") gives the date alone, since it names a calendar day rather
 * than an instant. Text that does not parse is shown as entered.
 */
export function formatWhen(text: string | null, ms: number | null, timeZone: string): string {
	if (ms === null) return `at ${text ?? "a time to be confirmed"}`;
	if (text && DATE_ONLY.test(text)) return `on ${formatDate(ms, "UTC")}`;
	return `on ${formatDate(ms, timeZone)} at ${formatTime(ms, timeZone)}`;
}
