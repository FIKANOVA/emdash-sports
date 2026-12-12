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

/** White or near-black text, whichever reads better on `bg`. */
export function inkOn(bg: string): string {
	return contrast(bg, "#FFFFFF") >= contrast(bg, "#142229") ? "#FFFFFF" : "#142229";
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
