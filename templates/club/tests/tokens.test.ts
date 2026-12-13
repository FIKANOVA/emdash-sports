// The design tokens and theme presets: text keeps at least 4.5:1 contrast on
// its background in light and dark, in every preset and for any club
// colour, and components use tokens rather than literal colours.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { clubPanel, contrast, DEFAULT_PRIMARY, inkOn } from "../src/lib/kit";
import { zoneColour } from "../src/lib/zones";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const tokensCss = readFileSync(join(src, "styles/tokens.css"), "utf8");
const themeCss = readFileSync(join(src, "styles/theme.css"), "utf8");
const PRESETS = ["scoreboard", "light", "club"] as const;
const presetCss = (name: string) => readFileSync(join(src, `styles/presets/${name}.css`), "utf8");

/** CSS without comments. */
const code = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The custom properties set in one block of CSS (later values win). */
function declarations(css: string): Map<string, string> {
	const out = new Map<string, string>();
	for (const m of code(css).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1] as string, (m[2] as string).trim());
	return out;
}

/** A stylesheet's light declarations and its dark-mode ones. */
function schemes(css: string): { light: Map<string, string>; dark: Map<string, string> } {
	const at = code(css).indexOf("@media (prefers-color-scheme: dark)");
	const body = code(css);
	return at < 0
		? { light: declarations(body), dark: new Map() }
		: { light: declarations(body.slice(0, at)), dark: declarations(body.slice(at)) };
}

/** Replace var(--x) with x's value until only literal values are left. */
function resolve(tokens: Map<string, string>): Map<string, string> {
	const out = new Map<string, string>();
	const valueOf = (name: string, seen: string[] = []): string => {
		const raw = tokens.get(name) ?? "";
		return raw.replace(/var\((--[\w-]+)\)/g, (_, ref: string) => (seen.includes(ref) ? "" : valueOf(ref, [...seen, name])));
	};
	for (const name of tokens.keys()) out.set(name, valueOf(name));
	return out;
}

/** What siteStyle puts on <html> for a club colour (inline, so it wins). */
function clubTokens(primary: string): Map<string, string> {
	const p = clubPanel(primary);
	return new Map([
		["--club", primary],
		["--on-club", inkOn(primary)],
		["--club-panel", p.panel],
		["--on-club-panel", p.ink],
		["--on-club-panel-muted", p.muted],
		["--club-panel-accent", p.accent],
	]);
}

const base = schemes(tokensCss);

/**
 * The tokens a page ends up with. A preset comes after tokens.css in the
 * same layer, so in dark mode its light block also beats tokens.css's dark
 * block; the club's colours are inline on <html> and beat both.
 */
function effective(preset: string, scheme: "light" | "dark", club?: string): Map<string, string> {
	const p = schemes(presetCss(preset));
	const layers = scheme === "light" ? [base.light, p.light] : [base.light, base.dark, p.light, p.dark];
	const merged = new Map(layers.flatMap((m) => [...m]));
	for (const [k, v] of club ? clubTokens(club) : []) merged.set(k, v);
	return resolve(merged);
}

const light = effective("scoreboard", "light");
const dark = effective("scoreboard", "dark");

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
	["--header-foreground", "--header"],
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

	it("keeps the club colour defaults in step with lib/kit.ts", () => {
		for (const [name, value] of clubTokens(DEFAULT_PRIMARY)) {
			expect(light.get(name)?.toLowerCase(), name).toBe(value.toLowerCase());
		}
	});

	it("gives every zone tone a token", () => {
		for (const tone of ["first", "second", "third", "danger"] as const) {
			const name = zoneColour(tone).match(/var\((--[\w-]+)\)/)?.[1];
			expect(light.has(name ?? "")).toBe(true);
		}
	});
});

/** Every 17th step of each channel (4,096 colours), plus the sample clubs'. */
const SWEEP = (() => {
	const steps = Array.from({ length: 16 }, (_, i) => (i * 17).toString(16).padStart(2, "0"));
	const all = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`.toUpperCase())));
	return [...all, "#17603F", "#1B2A4A", "#B3261E", "#3D8FC7", "#A85A2E", "#6E1E33", "#FFD400", "#777777", "#757575"];
})();

describe("club colours", () => {
	it("give header text at least 4.5:1 on any main colour", () => {
		for (const c of SWEEP) expect(contrast(inkOn(c), c), c).toBeGreaterThanOrEqual(4.5);
	});

	it("give the club match panel at least 4.5:1 text on any main colour", () => {
		for (const c of SWEEP) {
			const p = clubPanel(c);
			for (const [fg, bg] of [
				[p.ink, p.panel],
				[p.ink, p.accent],
				[p.muted, p.panel],
				[p.muted, p.accent],
			] as const) {
				expect(contrast(fg, bg), `${c}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
			}
		}
	});
});

describe("theme presets", () => {
	it("are chosen by one @import at the top of theme.css, scoreboard by default", () => {
		const imports = [...code(themeCss).matchAll(/@import\s+"\.\/presets\/([\w-]+)\.css"\s*;/g)];
		expect(imports.map((m) => m[1])).toEqual(["scoreboard"]);
		expect(code(themeCss).trim().startsWith("@import")).toBe(true);
		expect(code(themeCss)).not.toMatch(/@layer/);
	});

	it("are exactly the documented ones", () => {
		expect(
			readdirSync(join(src, "styles/presets"))
				.map((f) => f.replace(/\.css$/, ""))
				.sort(),
		).toEqual([...PRESETS].sort());
	});

	for (const preset of PRESETS) {
		const css = code(presetCss(preset));

		it(`${preset}: only sets known tokens, inside the tokens layer`, () => {
			expect(css.trim().startsWith("@layer tokens {")).toBe(true);
			expect(css.match(/@layer/g)?.length).toBe(1);
			expect(css).not.toMatch(/!important/);
			// Only :root rules and the dark-mode media query; no component selectors.
			for (const m of css.matchAll(/([^{};]+)\{/g)) {
				expect(["@layer tokens", ":root", "@media (prefers-color-scheme: dark)"], m[1]).toContain((m[1] as string).trim());
			}
			// Every declaration is a custom property tokens.css already defines.
			for (const m of css.matchAll(/([\w-]+)\s*:\s*[^;{}]+;/g)) {
				expect(m[1], m[0]).toMatch(/^--/);
				expect(base.light.has(m[1] as string), m[1]).toBe(true);
			}
		});

		for (const scheme of ["light", "dark"] as const) {
			it(`${preset}, ${scheme}: every text pair is at least 4.5:1 for any club colour`, () => {
				for (const club of preset === "club" ? SWEEP : [undefined, ...SWEEP.filter((_, i) => i % 64 === 0)]) {
					const tokens = effective(preset, scheme, club);
					for (const [text, bg] of PAIRS) {
						const fg = tokens.get(text) ?? "";
						const back = tokens.get(bg) ?? "";
						expect(fg, `${club} ${text}`).toMatch(/^#[0-9a-f]{6}$/i);
						expect(back, `${club} ${bg}`).toMatch(/^#[0-9a-f]{6}$/i);
						expect(contrast(fg, back), `${club ?? "default"}: ${text} ${fg} on ${bg} ${back}`).toBeGreaterThanOrEqual(4.5);
					}
				}
			});
		}
	}

	it("change only what they say: scoreboard is the tokens.css look", () => {
		expect(declarations(presetCss("scoreboard")).size).toBe(0);
	});
});

describe("token reference", () => {
	const readme = readFileSync(fileURLToPath(new URL("../README.md", import.meta.url)), "utf8");

	it("lists every token in the README", () => {
		for (const name of base.light.keys()) expect(readme, name).toContain(`\`${name}\``);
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
			...PRESETS.map((p) => `styles/presets/${p}.css`).sort(),
			"styles/theme.css",
			"styles/tokens.css",
		]);
	});
});
