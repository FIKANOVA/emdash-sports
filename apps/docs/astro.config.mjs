// @ts-check
// MatchSheet documentation. The structure follows EmDash's own docs
// (github.com/emdash-cms/emdash/tree/main/docs, MIT): Starlight with a custom
// stylesheet and overridden Head and PageFrame. Name, logo and colours are
// MatchSheet's own.
import cloudflare from "@astrojs/cloudflare";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

import { sidebar } from "./src/sidebar.mjs";

export default defineConfig({
	site: "https://matchsheet.fikanova.com",
	// No Astro sessions, so the adapter does not ask for a KV namespace.
	session: false,
	integrations: [
		starlight({
			title: "MatchSheet",
			description:
				"Open-source sports plugins for EmDash: fixtures, results, league tables, match reminders and access roles for staff and volunteers, for any club.",
			components: {
				Head: "./src/components/Head.astro",
				SkipLink: "./src/components/SkipLink.astro",
				PageFrame: "./src/components/PageFrame.astro",
				PageTitle: "./src/components/PageTitle.astro",
				Search: "./src/components/Search.astro",
			},
			logo: {
				light: "./src/assets/logo-light.svg",
				dark: "./src/assets/logo-dark.svg",
				replacesTitle: true,
			},
			favicon: "/favicon.svg",
			locales: { root: { label: "English", lang: "en-GB" } },
			social: [
				{
					icon: "github",
					label: "GitHub",
					href: "https://github.com/FIKANOVA/emdash-sports",
				},
			],
			editLink: {
				baseUrl: "https://github.com/FIKANOVA/emdash-sports/tree/main/apps/docs",
			},
			lastUpdated: false,
			customCss: ["./src/styles/custom.css"],
			sidebar,
		}),
	],
	adapter: cloudflare({
		remoteBindings: false,
		prerenderEnvironment: "node",
		// Images are optimised with sharp at build time; no Images binding needed.
		imageService: "compile",
	}),
});
