// zones.ts: table zones from a competition's "zones" field, such as
// "1-4: Semi-finals; 6: Relegation play-off".

export type ZoneTone = "first" | "second" | "third" | "danger";

export interface Zone {
	from: number;
	to: number;
	label: string;
	tone: ZoneTone;
}

const TONES: ZoneTone[] = ["first", "second", "third"];
const DANGER = /releg|drop|bottom|wooden/i;

/** Parse the zones field. Malformed parts are skipped, not fatal. */
export function parseZones(raw: unknown): Zone[] {
	if (typeof raw !== "string") return [];
	const zones: Zone[] = [];
	for (const part of raw.split(/[;\n]/)) {
		const m = part.trim().match(/^(\d{1,3})\s*(?:[-–]\s*(\d{1,3}))?\s*:\s*(.{1,60})$/);
		if (!m) continue;
		const from = Number(m[1]);
		const to = m[2] ? Number(m[2]) : from;
		const label = (m[3] ?? "").trim();
		if (from < 1 || to < from || !label) continue;
		const tone = DANGER.test(label) ? "danger" : (TONES[zones.filter((z) => z.tone !== "danger").length] ?? "third");
		zones.push({ from, to, label, tone });
	}
	return zones;
}

/** The zone a table position (1-based) falls in, if any. */
export function zoneFor(zones: readonly Zone[], position: number): Zone | null {
	return zones.find((z) => position >= z.from && position <= z.to) ?? null;
}

/** The CSS colour of a zone: one of the --zone-* tokens in tokens.css. */
export function zoneColour(tone: ZoneTone): string {
	return `var(--zone-${tone})`;
}
