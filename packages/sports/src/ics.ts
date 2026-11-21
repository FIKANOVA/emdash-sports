// ics.ts — ICS/webcal calendar feed generation (BUILD_PLAN.md M3 item 6).
//
// Pure functions, no EmDash/plugin-context dependency, so they're trivial
// to unit test and reusable outside the plugin's route handlers.

export interface IcsEvent {
	/** Stable unique id -- becomes part of the UID, must not change once published. */
	id: string;
	title: string;
	/** ISO 8601 kickoff/start time. */
	start: string;
	/** ISO 8601 end time. Defaults to start + 2 hours (a typical match duration incl. pre/post) when omitted. */
	end?: string;
	location?: string | null;
	description?: string | null;
	url?: string | null;
}

function foldLine(line: string): string {
	// RFC 5545 line folding: lines longer than 75 octets are split with a
	// leading space/tab on the continuation. Kept simple (char-based, not
	// byte-based) -- acceptable for the ASCII-heavy content this feed emits.
	if (line.length <= 75) return line;
	const parts: string[] = [];
	let rest = line;
	while (rest.length > 75) {
		parts.push(rest.slice(0, 75));
		rest = " " + rest.slice(75);
	}
	parts.push(rest);
	return parts.join("\r\n");
}

function escapeIcsText(text: string): string {
	return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function toIcsDate(iso: string): string {
	const d = new Date(iso);
	return d
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}Z$/, "Z");
}

/**
 * Build a complete .ics feed (VCALENDAR with one VEVENT per entry).
 * `calName`/`calDesc` populate X-WR-CALNAME / X-WR-CALDESC, which most
 * calendar clients use as the subscription's display name.
 */
export function buildIcsFeed(events: IcsEvent[], opts: { calName: string; calDesc?: string; prodId?: string }): string {
	const now = toIcsDate(new Date().toISOString());
	const lines: string[] = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		`PRODID:${opts.prodId ?? "-//emdash-sports//ICS Feed//EN"}`,
		"CALSCALE:GREGORIAN",
		"METHOD:PUBLISH",
		`X-WR-CALNAME:${escapeIcsText(opts.calName)}`,
	];
	if (opts.calDesc) lines.push(`X-WR-CALDESC:${escapeIcsText(opts.calDesc)}`);

	for (const ev of events) {
		const start = toIcsDate(ev.start);
		const end = toIcsDate(ev.end ?? new Date(new Date(ev.start).getTime() + 2 * 60 * 60 * 1000).toISOString());
		lines.push(
			"BEGIN:VEVENT",
			`UID:${ev.id}@emdash-sports`,
			`DTSTAMP:${now}`,
			`DTSTART:${start}`,
			`DTEND:${end}`,
			foldLine(`SUMMARY:${escapeIcsText(ev.title)}`),
		);
		if (ev.location) lines.push(foldLine(`LOCATION:${escapeIcsText(ev.location)}`));
		if (ev.description) lines.push(foldLine(`DESCRIPTION:${escapeIcsText(ev.description)}`));
		if (ev.url) lines.push(foldLine(`URL:${ev.url}`));
		lines.push("END:VEVENT");
	}

	lines.push("END:VCALENDAR");
	return lines.join("\r\n") + "\r\n";
}

/** Build a single-event .ics for a per-fixture download (not a subscription feed). */
export function buildIcsSingleEvent(event: IcsEvent, prodId?: string): string {
	return buildIcsFeed([event], { calName: event.title, prodId });
}
