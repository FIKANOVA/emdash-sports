// template-seed.mjs: the starter site's sample content (one fictional club).
// Run `node scripts/write-seed.mjs` after changing it, then commit
// seed/seed.json. The test suite fails if the two drift apart.

import { buildSeed, HOME_TEAM_SLUG, LEAGUE } from "./seed-model.mjs";

export function templateSeed() {
	return buildSeed({
		meta: {
			name: "MatchSheet club",
			description:
				"A club website with fixtures, results, a league table, teams, news and events. Sample content is one fictional rugby union club in a fictional six-club league.",
			author: "MatchSheet",
		},
		settings: {
			title: "Kestrelmoor RFC",
			tagline: "Fictional sample club: replace with your own",
			timezone: "Africa/Nairobi",
			dateFormat: "d MMMM yyyy",
			postsPerPage: 10,
		},
		firstRound: "2026-09-05T13:00:00.000Z",
		playedRounds: 6,
		sevens: { start: "2026-11-21T06:00:00.000Z", playedRounds: 2 },
		news: [
			{
				id: "news-welcome",
				slug: "welcome-to-your-club-site",
				title: "Welcome to your club site",
				excerpt: "This sample story shows how news appears. Edit it or delete it, then write your own.",
				body: [
					"This site was created from the MatchSheet club starter. Everything you see is fictional sample content.",
					"## What to change first",
					"Open the admin, then Clubs. Rename the club marked as yours, add your opponents, and set up your competitions.",
					"Then add fixtures. Enter results as a final score, as match events, or both, and the table updates itself.",
				],
			},
			{
				id: "news-round-six",
				slug: "senior-xv-round-six-report",
				title: "Senior XV keep pace at the top",
				excerpt: "A sample match report from round six of the fictional Westmere Premiership.",
				body: [
					`This is a sample report from round six of the ${LEAGUE.name}. Match reports can sit on the match itself or in the news.`,
					"Write about the game, thank the volunteers, and tell fans when the next home match is.",
				],
			},
		],
		events: [
			{
				id: "event-open-training",
				slug: "open-training-night",
				title: "Open training night",
				event_date: "2026-12-03T16:00:00.000Z",
				venue: "Heathside Park",
				summary: "New and returning players welcome. Boots and a water bottle are all you need.",
				body: ["Come along to an open session with the Senior XV coaches. All abilities welcome."],
			},
		],
		pages: [
			{
				id: "page-about",
				slug: "about",
				title: "About the club",
				summary: "Who we are and where we play.",
				body: [
					"Kestrelmoor RFC is a fictional rugby union club used as sample content for MatchSheet.",
					"Replace this page with your club's history, ground details and how to get involved.",
				],
			},
			{
				id: "page-join",
				slug: "join",
				title: "Join us",
				summary: "Playing, coaching and volunteering.",
				body: [
					"Players, coaches and volunteers are always welcome. Tell people when training is, who to contact, and what it costs.",
					`See the team page for training times: /teams/${HOME_TEAM_SLUG}.`,
				],
			},
		],
	});
}
