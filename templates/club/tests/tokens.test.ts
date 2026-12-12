// The design tokens: text keeps at least 4.5:1 contrast on its background in
// light and dark, and components use tokens rather than literal colours.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { contrast } from "../src/lib/kit";
import { zoneColour } from "../src/lib/zones";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const tokensCss = readFileSync(join(src, "styles/tokens.css"), "utf8");

/** The custom properties set in one block of CSS (later values win). */
function declarations(css: string): Map<string, string> {
	const out = new Map<string, string>();
	for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1] as string, (m[2] as string).trim());
	return out;
}

const darkStart = tokensCss.indexOf("@media (prefers-color-scheme: dark)");
const light = declarations(tokensCss.slice(0, darkStart));
const dark = new Map([...light, ...declarations(tokensCss.slice(darkStart))]);

/** Text token on background token: every pair the components use for text. */
const PAIRS: Array<[string, string]> = [
	["--foreground", "--background"],
	["--card-foreground", "--card"],
	["--muted-foreground", "--card"],
	["--muted-foreground", "--muted"],
	["--muted-foreground", "--background"],
	["--accent-foreground", "--accent"],
	["--foreground", "--muted"],
	["--hero-foreground", "--hero"],
	["--hero-muted", "--hero"],
	["--hero-muted", "--hero-accent"],
	["--hero-foreground", "--hero-accent"],
	["--hero-live", "--hero"],
	["--on-status", "--win"],
	["--on-status", "--loss"],
	["--on-status", "--draw"],
	["--on-status", "--live"],
	["--warning-foreground", "--warning"],
	["--notice-foreground", "--notice"],
	["--on-club", "--club"],
];

describe("design tokens", () => {
	for (const [scheme, tokens] of [
		["light", light],
		["dark", dark],
	] as const) {
		for (const [text, bg] of PAIRS) {
			it(`${scheme}: ${text} on ${bg} is at least 4.5:1`, () => {
				const fg = tokens.get(text);
				const back = tokens.get(bg);
				expect(fg, text).toMatch(/^#[0-9a-f]{6}$/i);
				expect(back, bg).toMatch(/^#[0-9a-f]{6}$/i);
				expect(contrast(fg as string, back as string)).toBeGreaterThanOrEqual(4.5);
			});
		}
	}

	it("gives every zone tone a token", () => {
		for (const tone of ["first", "second", "third", "danger"] as const) {
			const name = zoneColour(tone).match(/var\((--[\w-]+)\)/)?.[1];
			expect(light.has(name ?? "")).toBe(true);
		}
	});
});

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : [path];
	});
}

describe("component styles", () => {
	const astro = files(src).filter((f) => f.endsWith(".astro"));

	it("use no literal colours", () => {
		for (const file of astro) {
			const styles = [...readFileSync(file, "utf8").matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
			expect(styles, file).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b(white|black)\b(?!-)/i);
		}
	});

	it("sit in the components layer", () => {
		for (const file of astro) {
			for (const m of readFileSync(file, "utf8").matchAll(/<style>([\s\S]*?)<\/style>/g)) {
				expect((m[1] as string).trim().startsWith("@layer components {"), file).toBe(true);
			}
		}
	});

	it("leave no global stylesheet behind", () => {
		expect(files(join(src, "styles")).map((f) => f.slice(src.length)).sort()).toEqual([
			"styles/base.css",
			"styles/theme.css",
			"styles/tokens.css",
		]);
	});
});
