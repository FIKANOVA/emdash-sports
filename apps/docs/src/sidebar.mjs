// @ts-check
// The sidebar, kept separate so tests and llms.txt read the same list.

/** @type {import("@astrojs/starlight/types").StarlightUserConfig["sidebar"]} */
export const sidebar = [
	{
		label: "Start here",
		items: [
			{ label: "What is MatchSheet?", slug: "index" },
			{ label: "Getting started", slug: "getting-started" },
			{ label: "Docs MCP for AI tools", slug: "docs-mcp" },
		],
	},
	{
		label: "Plugins",
		items: [
			{ label: "Installing from the registry", slug: "plugins/installing" },
			{ label: "Sports", slug: "plugins/sports" },
			{ label: "Matchday", slug: "plugins/matchday" },
			{ label: "Roles", slug: "plugins/roles" },
		],
	},
	{
		label: "Sports",
		items: [
			{ label: "Settings", slug: "sports/settings" },
			{ label: "Sport packs", slug: "sports/sport-packs" },
			{ label: "Routes", slug: "sports/routes" },
			{ label: "Writing a sport pack", slug: "sports/writing-a-sport-pack" },
		],
	},
	{
		label: "Guides",
		items: [
			{ label: "Make it your club's", slug: "guides/make-it-your-clubs" },
			{ label: "Connect email", slug: "guides/email" },
			{ label: "Running matchday", slug: "guides/matchday" },
			{ label: "Giving staff and volunteers access", slug: "guides/roles" },
			{ label: "Live scores (planned)", slug: "guides/live-scores" },
			{ label: "Upgrading", slug: "guides/upgrading" },
		],
	},
	{
		label: "Project",
		items: [
			{ label: "Roadmap", slug: "project/roadmap" },
			{ label: "Contributing", slug: "project/contributing" },
			{ label: "Security", slug: "project/security" },
		],
	},
];
