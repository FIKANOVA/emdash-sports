// Render an Astro component with the container API and parse the HTML, so
// render tests can assert on structure (roles, headings, table semantics)
// rather than snapshot whole pages.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import type { AstroComponentFactory } from "astro/runtime/server/index.js";
import { parseHTML } from "linkedom";

let container: AstroContainer | undefined;

export interface Rendered {
	html: string;
	document: Document;
	/** Every element matching `selector`. */
	all(selector: string): Element[];
	/** The first match; fails the test when there is none. */
	one(selector: string): Element;
}

export async function render(
	component: AstroComponentFactory,
	props: Record<string, unknown> = {},
	options: { path?: string; page?: boolean } = {},
): Promise<Rendered> {
	container ??= await AstroContainer.create();
	const html = await container.renderToString(component, {
		props,
		request: new Request(`http://club.test${options.path ?? "/"}`),
		partial: !options.page,
	});
	const { document } = parseHTML(options.page ? html : `<!doctype html><html><body>${html}</body></html>`);
	const all = (selector: string) => [...document.querySelectorAll(selector)];
	return {
		html,
		document: document as unknown as Document,
		all,
		one(selector) {
			const found = document.querySelector(selector);
			if (!found) throw new Error(`No element matches ${selector}`);
			return found;
		},
	};
}

/** Text with whitespace collapsed. */
export const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * Colours written into the markup itself, outside custom properties. Club
 * colours reach components as data in `--team`, `--crest-bg` and the like;
 * anything else would be a hard-coded colour.
 */
export function literalColours(rendered: Rendered): string[] {
	const found: string[] = [];
	for (const el of rendered.all("[style]")) {
		for (const decl of (el.getAttribute("style") ?? "").split(";")) {
			const [prop = "", ...rest] = decl.split(":");
			if (prop.trim() && !prop.trim().startsWith("--")) found.push(`${prop.trim()}:${rest.join(":")}`);
		}
	}
	// In-page links ("#timeline") are not colours.
	const markup = rendered.html.replace(/\s(?:style|href)="[^"]*"/g, "");
	for (const m of markup.matchAll(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/gi)) found.push(m[0]);
	return found;
}
