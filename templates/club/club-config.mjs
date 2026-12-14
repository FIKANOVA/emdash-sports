// club-config.mjs: the Astro configuration for a MatchSheet club site, as a
// function. templates/club/astro.config.mjs calls it with no options;
// apps/demo calls it with the template's src directory and a demo notice, so
// the demo reuses every page, layout and style without copying them.

import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import matchday from "@matchsheet/matchday";
import roles from "@matchsheet/roles";
import sports from "@matchsheet/sports";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";

import { devSeed } from "./scripts/dev-seed.mjs";
import { ROUTE_RULES } from "./src/lib/cache.ts";

// The EmDash admin is a React app, so @astrojs/react must be registered.
// It and react/react-dom are peer dependencies of emdash; pnpm installs them
// next to emdash but does not link them into this package. Until they are
// listed in package.json, load the copies emdash itself resolves, and teach
// Vite to resolve those imports from emdash's location (keeping each
// package's export conditions, such as the workerd build of react-dom).
// TODO(matchsheet): add "@astrojs/react", "react" and "react-dom" to
// package.json, then use `import react from "@astrojs/react"` and drop
// `emdashPeers()`.
const emdashEntry = import.meta.resolve("emdash/astro");
const fromEmdash = createRequire(emdashEntry);
const { default: react } = await import(pathToFileURL(fromEmdash.resolve("@astrojs/react")).href);

const PEER = /^(?:react|react-dom|@astrojs\/react)(?:\/|$)/;

/**
 * Dev only: Vite's dependency optimiser resolves `optimizeDeps.include`
 * through aliases, not plugins, and React is CommonJS, so without these the
 * dev server fails with "module is not defined".
 */
function peerAliases() {
	return ["react-dom", "react"].map((name) => {
		const dir = dirname(fromEmdash.resolve(`${name}/package.json`));
		const escaped = name.replace(/[/.]/g, (c) => `\\${c}`);
		return { find: new RegExp(`^${escaped}(?=/|$)`), replacement: dir };
	});
}

const isDev = process.argv.includes("dev");

/** Vite plugin: resolve React and the Astro React integration as emdash does. */
function emdashPeers() {
	const anchor = fileURLToPath(emdashEntry);
	return {
		name: "matchsheet:emdash-peers",
		enforce: /** @type {const} */ ("pre"),
		/** @param {string} id @param {string | undefined} _importer @param {Record<string, unknown>} options */
		async resolveId(id, _importer, options) {
			if (!PEER.test(id)) return null;
			// @ts-expect-error -- `this` is Vite's plugin context.
			return this.resolve(id, anchor, { ...options, skipSelf: true });
		},
	};
}

/**
 * @param {{
 *   srcDir?: string,
 *   demoNotice?: string,
 *   integrations?: import("astro").AstroIntegration[],
 *   authProviders?: import("emdash").AuthProviderDescriptor[],
 *   cache?: boolean,
 * }} [options]
 *   srcDir: where pages, layouts and styles live (absolute path or URL).
 *   demoNotice: text for a banner on every page; empty for a real club site.
 *   integrations: extra Astro integrations, such as the demo's reset tools.
 *   authProviders: extra EmDash sign-in methods (none for a club site).
 *   cache: false turns off caching public pages in Cloudflare (default on).
 */
export function clubSiteConfig(options = {}) {
	return defineConfig({
		output: "server",
		adapter: cloudflare(),
		...(options.srcDir ? { srcDir: options.srcDir } : {}),
		image: { layout: "constrained", responsiveStyles: true },
		// Scoped component styles add no specificity (`:where(.astro-…)`), so
		// the unlayered src/styles/theme.css always wins over them.
		scopedStyleStrategy: "where",
		devToolbar: { enabled: false },
		// Public pages are cached in Cloudflare's Workers cache, tagged with
		// what they show; publishing in EmDash purges those tags. Lifetimes
		// and the one rule per public route are in src/lib/cache.ts. The
		// admin and every /_emdash route have no rule and are never cached.
		...(options.cache === false ? {} : { cache: { provider: cacheCloudflare() }, routeRules: ROUTE_RULES }),
		// One clean variable sans for all text, with even-width (tabular)
		// digits for scores and tables. Downloaded at build time and served
		// from the site (latin only): one file for every weight.
		fonts: [
			{
				provider: fontProviders.google(),
				name: "Geist",
				cssVariable: "--font-display",
				weights: ["300 500"],
				styles: ["normal"],
				subsets: ["latin"],
				fallbacks: ["system-ui", "sans-serif"],
			},
		],
		vite: {
			plugins: [emdashPeers()],
			...(isDev ? { resolve: { alias: peerAliases() } } : {}),
			define: {
				"import.meta.env.PUBLIC_DEMO_NOTICE": JSON.stringify(options.demoNotice ?? ""),
			},
		},
		integrations: [
			react(),
			emdash({
				database: d1({ binding: "DB" }),
				storage: r2({ binding: "MEDIA" }),
				// The three MatchSheet plugins run sandboxed, each in its own
				// Dynamic Worker through the LOADER Worker Loader binding
				// (Workers Paid). Their settings default to this template's
				// collection names, so nothing needs configuring.
				sandboxed: [sports, matchday, roles],
				sandboxRunner: sandbox(),
				// The same HTML for every visitor, so cached pages stay cached:
				// signed-in editors get an "Edit" button that reloads the page
				// with ?_edit, which is never cached and shows the full toolbar.
				toolbar: "client",
				...(options.authProviders?.length ? { authProviders: options.authProviders } : {}),
			}),
			// `astro dev` only: seed an empty local database on first start.
			devSeed(),
			...(options.integrations ?? []),
		],
	});
}
