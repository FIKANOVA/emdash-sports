// kit.ts: a club's colours as CSS. Colours are validated hex values (see
// hexColour in content.ts), so these strings are safe in style attributes.

import type { Club } from "./content";

export const DEFAULT_PRIMARY = "#17603F";
export const DEFAULT_SECONDARY = "#FFFFFF";

/** Relative luminance (WCAG) of a #rrggbb colour. */
function luminance(hex: string): number {
	const channel = (i: number) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio between two #rrggbb colours (1 to 21). */
export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
}

/**
 * White or near-black text, whichever reads better on `bg`. For the few
 * mid-tone colours where neither reaches 4.5:1, pure black does (any colour
 * that white fails on gives black at least 4.6:1), so the text always keeps
 * at least 4.5:1.
 */
export function inkOn(bg: string): string {
	const ink = contrast(bg, "#FFFFFF") >= contrast(bg, "#142229") ? "#FFFFFF" : "#142229";
	return contrast(bg, ink) >= 4.5 ? ink : "#000000";
}

/** `a` mixed with `b` in sRGB: share 0 gives `a`, 1 gives `b`. Returns #RRGGBB. */
export function mix(a: string, b: string, share: number): string {
	const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
	const channel = (i: number) =>
		Math.round(at(a, i) * (1 - share) + at(b, i) * share)
			.toString(16)
			.padStart(2, "0");
	return `#${channel(1)}${channel(3)}${channel(5)}`.toUpperCase();
}

export interface ClubPanel {
	/** The club's main colour, deepened towards the dark match panel. */
	panel: string;
	/** Text on the panel: at least 4.5:1. */
	ink: string;
	/** Quieter text on the panel: at least 4.5:1 on the panel and its accent. */
	muted: string;
	/** Countdown boxes and borders inside the panel. */
	accent: string;
}

/**
 * The match panel in a club's own colour (the `club` theme preset). The
 * colour is deepened (mixed towards the starter's dark panel) so the club's
 * kit still stands out against it and white text reads well, and
 * every text colour is checked to keep at least 4.5:1, whatever the club's
 * colour is.
 */
export function clubPanel(primary: string): ClubPanel {
	// Deepen the colour by at least a third, so the club's own kit block in
	// the panel stays distinct, and further until white text reaches 7:1,
	// which leaves room for the quieter text colour too.
	let share = 0.4;
	let panel = mix(primary, "#0B1114", share);
	while (contrast(panel, "#FFFFFF") < 7 && share < 1) {
		share = Math.min(1, share + 0.05);
		panel = mix(primary, "#0B1114", share);
	}
	const ink = inkOn(panel);
	const tinted = mix(panel, ink, 0.08);
	const accent = contrast(ink, tinted) >= 4.5 ? tinted : panel;
	let muted = ink;
	for (let share = 0.45; share > 0; share -= 0.05) {
		const candidate = mix(ink, panel, share);
		if (contrast(candidate, panel) >= 4.5 && contrast(candidate, accent) >= 4.5) {
			muted = candidate;
			break;
		}
	}
	return { panel, ink, muted, accent };
}

export interface Kit {
	primary: string;
	secondary: string;
	pattern: "plain" | "hoops" | "stripes" | "halves";
	/** Text colour on the primary colour. */
	ink: string;
}

export function kitOf(club: Club | null | undefined): Kit {
	const primary = club?.primary ?? DEFAULT_PRIMARY;
	const secondary = club?.secondary ?? DEFAULT_SECONDARY;
	const p = club?.kit;
	const pattern = p === "hoops" || p === "stripes" || p === "halves" ? p : "plain";
	return { primary, secondary, pattern, ink: inkOn(primary) };
}

/**
 * The kit as a CSS background. `scale` is the hoop or stripe width.
 * Hoops run across, stripes run down, halves split left and right.
 */
export function kitBackground(kit: Kit, scale = "0.5rem"): string {
	const { primary: a, secondary: b } = kit;
	switch (kit.pattern) {
		case "hoops":
			return `repeating-linear-gradient(180deg, ${a} 0 ${scale}, ${b} ${scale} calc(${scale} * 2))`;
		case "stripes":
			return `repeating-linear-gradient(90deg, ${a} 0 ${scale}, ${b} ${scale} calc(${scale} * 2))`;
		case "halves":
			return `linear-gradient(90deg, ${a} 0 50%, ${b} 50% 100%)`;
		default:
			return a;
	}
}

/** Up to three letters for a crest without an image: "Larkspur Vale RFC" gives "LV". */
export function monogram(name: string): string {
	const words = name
		.replace(/\b(RFC|RUFC|FC|AFC|CF|RC|SC|Club|The)\b/gi, " ")
		.split(/[\s-]+/)
		.filter(Boolean);
	if (words.length === 0) return name.slice(0, 2).toUpperCase();
	if (words.length === 1) return (words[0] ?? "").slice(0, 2).toUpperCase();
	return words
		.slice(0, 3)
		.map((w) => w[0])
		.join("")
		.toUpperCase();
}
