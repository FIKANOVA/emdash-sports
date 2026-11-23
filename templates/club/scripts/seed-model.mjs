// seed-model.mjs: the MatchSheet club content model and a fictional sample
// league, as plain data. `write-seed.mjs` turns it into seed/seed.json, and
// apps/demo builds its own seed from the same functions, so the collections
// are defined once.
//
// Everything here is fictional. No real club, player or person appears.
//
// Collection slugs match the MatchSheet plugins' settings defaults, so a site
// created from this template needs no plugin settings:
//   sports:   fixturesCollection "fixtures_results", teamsCollection "clubs",
//             competitionsCollection "competitions"
//   matchday: fixturesCollection "fixtures_results", eventsCollection "events",
//             newsCollection "news", teamsCollection "clubs"
// Team and competition references inside fixtures are stored as slugs in
// plain string fields: the sports and matchday plugins look entries up by id,
// slug or name, and plain strings stay readable through `content:read`.

/** Collection slugs, in one place for the pages and the tests. */
export const COLLECTIONS = /** @type {const} */ ({
	clubs: "clubs",
	teams: "teams",
	competitions: "competitions",
	fixtures: "fixtures_results",
	players: "players",
	news: "news",
	events: "events",
	pages: "pages",
});

/** Values the sports plugin understands (`ft` counts in tables). */
export const MATCH_STATUSES = ["upcoming", "live", "ft", "postponed", "cancelled", "abandoned"];

/** Sport-pack ids built into MatchSheet Sports. */
export const SPORT_PACKS = ["rugby-union-15s", "rugby-sevens", "football"];

/** How a club's kit pattern is drawn in the site header and crest fallback. */
export const KIT_PATTERNS = ["plain", "hoops", "stripes", "halves"];

/** The content model shared by the template and the demo. */
export const collections = [
	{
		slug: COLLECTIONS.clubs,
		label: "Clubs",
		labelSingular: "Club",
		description: "Your club and every club you play against. Fixtures name clubs by their slug.",
		icon: "shield",
		sortOrder: 10,
		group: "Club",
		supports: ["revisions", "search"],
		urlPattern: "/clubs/{slug}",
		titleField: "name",
		admin: { listColumns: ["short_name", "home_ground"] },
		fields: [
			{ slug: "name", label: "Name", type: "string", required: true, searchable: true },
			{ slug: "short_name", label: "Short name", type: "string" },
			{ slug: "is_home_club", label: "This is our club", type: "boolean", defaultValue: false },
			{ slug: "crest", label: "Crest", type: "image" },
			{ slug: "home_ground", label: "Home ground", type: "string" },
			{ slug: "founded", label: "Founded (year)", type: "integer" },
			{ slug: "colours", label: "Colours", type: "string" },
			{ slug: "primary_colour", label: "Main colour (hex, e.g. #17603F)", type: "string" },
			{ slug: "secondary_colour", label: "Second colour (hex)", type: "string" },
			{
				slug: "kit",
				label: "Kit pattern",
				type: "select",
				defaultValue: "plain",
				validation: { options: KIT_PATTERNS },
			},
			{ slug: "website", label: "Website", type: "url" },
			{ slug: "about", label: "About", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.teams,
		label: "Teams",
		labelSingular: "Team",
		description: "Your club's own sides: senior, women's, academy and so on.",
		icon: "users-three",
		sortOrder: 11,
		group: "Club",
		supports: ["drafts", "revisions", "search", "seo"],
		urlPattern: "/teams/{slug}",
		titleField: "name",
		admin: { listColumns: ["level", "competition"] },
		fields: [
			{ slug: "name", label: "Name", type: "string", required: true, searchable: true },
			{
				slug: "level",
				label: "Level",
				type: "select",
				validation: {
					options: ["senior", "women", "reserves", "veterans", "academy", "sevens"],
				},
			},
			{ slug: "club", label: "Club (slug)", type: "string", required: true },
			{ slug: "competition", label: "Main competition (slug)", type: "string" },
			{ slug: "coach", label: "Head coach", type: "string" },
			{ slug: "captain", label: "Captain", type: "string" },
			{ slug: "training", label: "Training times", type: "string" },
			{ slug: "summary", label: "Summary", type: "text" },
			{ slug: "about", label: "About", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.competitions,
		label: "Competitions",
		labelSingular: "Competition",
		description:
			"Leagues, cups and tournaments. The sport field picks the MatchSheet Sports pack for the table, unless the plugin settings name one for this competition.",
		icon: "trophy",
		sortOrder: 12,
		group: "Club",
		supports: ["revisions", "search"],
		urlPattern: "/competitions/{slug}",
		titleField: "name",
		admin: { listColumns: ["season", "sport"] },
		fields: [
			{ slug: "name", label: "Name", type: "string", required: true, searchable: true },
			{ slug: "season", label: "Current season", type: "string" },
			{
				slug: "sport",
				label: "Sport",
				type: "select",
				defaultValue: "rugby-union-15s",
				validation: { options: SPORT_PACKS },
			},
			{ slug: "organiser", label: "Organiser", type: "string" },
			{
				slug: "zones",
				label: "Table zones",
				type: "string",
				// e.g. "1-4: Semi-finals; 6: Relegation play-off". Shown as coloured bars in the table.
			},
			{ slug: "about", label: "About", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.fixtures,
		label: "Fixtures & results",
		labelSingular: "Match",
		description:
			"One entry per match. Enter the score, the match events, or both. Clubs and the competition are named by slug.",
		icon: "calendar-blank",
		sortOrder: 1,
		group: "Matches",
		supports: ["drafts", "revisions", "search"],
		urlPattern: "/matches/{slug}",
		titleField: "title",
		dateField: "date",
		admin: { listColumns: ["date", "competition", "match_status"] },
		fields: [
			{ slug: "title", label: "Title", type: "string", required: true, searchable: true },
			{ slug: "date", label: "Kick-off", type: "datetime", required: true, indexed: true },
			{ slug: "competition", label: "Competition (slug)", type: "string", required: true, indexed: true },
			{ slug: "season", label: "Season", type: "string", indexed: true },
			{ slug: "round", label: "Round", type: "string" },
			{ slug: "team", label: "Our team (slug)", type: "string", indexed: true },
			{ slug: "home_team", label: "Home club (slug)", type: "string", required: true },
			{ slug: "away_team", label: "Away club (slug)", type: "string", required: true },
			{ slug: "venue", label: "Venue", type: "string" },
			{ slug: "pool", label: "Pool or group", type: "string", indexed: true },
			{
				slug: "match_status",
				label: "Status",
				type: "select",
				defaultValue: "upcoming",
				indexed: true,
				validation: { options: MATCH_STATUSES },
			},
			{ slug: "home_score", label: "Home score", type: "integer" },
			{ slug: "away_score", label: "Away score", type: "integer" },
			{ slug: "home_tries", label: "Home tries (when no events)", type: "integer" },
			{ slug: "away_tries", label: "Away tries (when no events)", type: "integer" },
			{
				slug: "events",
				label: "Match events",
				type: "json",
			},
			{ slug: "report", label: "Match report", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.players,
		label: "Players",
		labelSingular: "Player",
		description: "Squad members. Only publish details a player has agreed to share.",
		icon: "user",
		sortOrder: 13,
		group: "Club",
		supports: ["drafts", "revisions", "search"],
		urlPattern: "/players/{slug}",
		titleField: "name",
		admin: { listColumns: ["team", "position", "squad_number"] },
		fields: [
			{ slug: "name", label: "Name", type: "string", required: true, searchable: true },
			{ slug: "team", label: "Team (slug)", type: "string", indexed: true },
			{ slug: "position", label: "Position", type: "string" },
			{ slug: "squad_number", label: "Squad number", type: "integer" },
			{ slug: "photo", label: "Photo", type: "image" },
			{ slug: "bio", label: "Biography", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.news,
		label: "News",
		labelSingular: "News story",
		description: "Club news. Publishing a story can email subscribed fans through MatchSheet Matchday.",
		icon: "newspaper",
		sortOrder: 2,
		group: "Content",
		supports: ["drafts", "revisions", "search", "seo", "preview"],
		urlPattern: "/news/{slug}",
		titleField: "title",
		dateField: "publishedAt",
		fields: [
			{ slug: "title", label: "Title", type: "string", required: true, searchable: true },
			{ slug: "excerpt", label: "Excerpt", type: "text", searchable: true },
			{ slug: "featured_image", label: "Featured image", type: "image" },
			{ slug: "body", label: "Body", type: "portableText", searchable: true },
		],
	},
	{
		slug: COLLECTIONS.events,
		label: "Events",
		labelSingular: "Event",
		description: "Club events that are not matches: socials, open days, annual meetings.",
		icon: "calendar-star",
		sortOrder: 3,
		group: "Content",
		supports: ["drafts", "revisions", "search", "seo"],
		urlPattern: "/events/{slug}",
		titleField: "title",
		dateField: "event_date",
		admin: { listColumns: ["event_date", "venue"] },
		fields: [
			{ slug: "title", label: "Title", type: "string", required: true, searchable: true },
			{ slug: "event_date", label: "Starts", type: "datetime", required: true, indexed: true },
			{ slug: "venue", label: "Venue", type: "string" },
			{ slug: "summary", label: "Summary", type: "text" },
			{ slug: "ticket_url", label: "Tickets link", type: "url" },
			{ slug: "description", label: "Description", type: "portableText" },
		],
	},
	{
		slug: COLLECTIONS.pages,
		label: "Pages",
		labelSingular: "Page",
		description: "Standing pages such as About, Join us and Contact.",
		icon: "file-text",
		sortOrder: 4,
		group: "Content",
		supports: ["drafts", "revisions", "search", "seo", "preview"],
		urlPattern: "/{slug}",
		titleField: "title",
		fields: [
			{ slug: "title", label: "Title", type: "string", required: true, searchable: true },
			{ slug: "summary", label: "Summary", type: "text" },
			{ slug: "body", label: "Body", type: "portableText", searchable: true },
		],
	},
];

// -- Portable Text helpers ---------------------------------------------------

let keyCounter = 0;
function key() {
	keyCounter += 1;
	return `k${keyCounter.toString(36).padStart(4, "0")}`;
}

/**
 * Portable Text from plain paragraphs. Lines starting with "## " become h2.
 * @param {string[]} paragraphs
 */
export function pt(paragraphs) {
	return paragraphs.map((text) => {
		const heading = text.startsWith("## ");
		return {
			_type: "block",
			_key: key(),
			style: heading ? "h2" : "normal",
			markDefs: [],
			children: [{ _type: "span", _key: key(), text: heading ? text.slice(3) : text, marks: [] }],
		};
	});
}

// -- Deterministic pseudo-random numbers ------------------------------------

/** Mulberry32: small, fast and deterministic, so the seed is reproducible. */
export function prng(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// -- The fictional league ----------------------------------------------------

/**
 * @typedef {{ slug: string, name: string, short: string, ground: string, founded: number, colours: string, primary: string, secondary: string, kit: string }} ClubData
 * @typedef {{ name: string, position: string, number: number }} PlayerData
 */

/** Six fictional clubs. The first is "our" club. */
export const LEAGUE_CLUBS = /** @type {ClubData[]} */ ([
	{ slug: "kestrelmoor", name: "Kestrelmoor RFC", short: "Kestrelmoor", ground: "Heathside Park", founded: 1921, colours: "Green and white hoops", primary: "#17603F", secondary: "#FFFFFF", kit: "hoops" },
	{ slug: "millhaven", name: "Millhaven RFC", short: "Millhaven", ground: "The Weir Ground", founded: 1934, colours: "Navy and gold", primary: "#1B2A4A", secondary: "#E5B53A", kit: "stripes" },
	{ slug: "thornwick", name: "Thornwick Rovers", short: "Thornwick", ground: "Quarry Lane", founded: 1908, colours: "Red and black", primary: "#B3261E", secondary: "#1A1A1A", kit: "hoops" },
	{ slug: "larkspur-vale", name: "Larkspur Vale RFC", short: "Larkspur Vale", ground: "Vale Meadow", founded: 1952, colours: "Sky blue", primary: "#3D8FC7", secondary: "#FFFFFF", kit: "plain" },
	{ slug: "copperfold", name: "Copperfold RFC", short: "Copperfold", ground: "Foundry Road", founded: 1947, colours: "Copper and charcoal", primary: "#A85A2E", secondary: "#33393E", kit: "halves" },
	{ slug: "brackenridge", name: "Brackenridge RFC", short: "Brackenridge", ground: "Ridgeway Fields", founded: 1963, colours: "Maroon and white", primary: "#6E1E33", secondary: "#FFFFFF", kit: "hoops" },
]);

/** Two fictional guest clubs that enter only the sevens tournament. */
export const GUEST_CLUBS = /** @type {ClubData[]} */ ([
	{ slug: "saltmarsh", name: "Saltmarsh Wanderers", short: "Saltmarsh", ground: "The Dunes", founded: 1977, colours: "Teal and sand", primary: "#2F7F7A", secondary: "#EDE6D3", kit: "stripes" },
	{ slug: "ospreyfield", name: "Ospreyfield RFC", short: "Ospreyfield", ground: "Osprey Lane", founded: 1969, colours: "Purple", primary: "#4B3B8F", secondary: "#FFFFFF", kit: "plain" },
]);

/** A fictional one-weekend sevens tournament with two pools. */
export const SEVENS = {
	slug: "westmere-sevens",
	name: "Westmere Sevens",
	season: "2026",
	organiser: "Westmere Rugby Union (fictional)",
	venue: "Heathside Park",
	pools: {
		"Pool A": ["kestrelmoor", "thornwick", "copperfold", "saltmarsh"],
		"Pool B": ["millhaven", "larkspur-vale", "brackenridge", "ospreyfield"],
	},
};

export const LEAGUE = {
	slug: "westmere-premiership",
	name: "Westmere Premiership",
	season: "2026-27",
	organiser: "Westmere Rugby Union (fictional)",
};

export const HOME_TEAM_SLUG = "kestrelmoor-senior";

/** A fictional senior squad: 23 names invented for the sample. */
export const SQUAD = /** @type {PlayerData[]} */ ([
	{ name: "Arlo Fenwick", position: "Loosehead prop", number: 1 },
	{ name: "Dane Okoro", position: "Hooker", number: 2 },
	{ name: "Bram Vasquez", position: "Tighthead prop", number: 3 },
	{ name: "Idris Hallam", position: "Lock", number: 4 },
	{ name: "Tobias Wren", position: "Lock", number: 5 },
	{ name: "Kofi Marlowe", position: "Blindside flanker", number: 6 },
	{ name: "Ewan Castell", position: "Openside flanker", number: 7 },
	{ name: "Joel Ambrose", position: "Number eight", number: 8 },
	{ name: "Niko Pellar", position: "Scrum-half", number: 9 },
	{ name: "Rafe Delacourt", position: "Fly-half", number: 10 },
	{ name: "Sami Otieno-Hart", position: "Left wing", number: 11 },
	{ name: "Callum Bryce", position: "Inside centre", number: 12 },
	{ name: "Lenny Ashdown", position: "Outside centre", number: 13 },
	{ name: "Mateo Quill", position: "Right wing", number: 14 },
	{ name: "Owen Saltire", position: "Full-back", number: 15 },
	{ name: "Femi Lattimer", position: "Hooker", number: 16 },
	{ name: "Gus Penhallow", position: "Prop", number: 17 },
	{ name: "Victor Mbeki-Rowe", position: "Prop", number: 18 },
	{ name: "Harlan Doyle", position: "Lock", number: 19 },
	{ name: "Ziggy Northcott", position: "Back row", number: 20 },
	{ name: "Pip Calloway", position: "Scrum-half", number: 21 },
	{ name: "Theo Grantham", position: "Centre", number: 22 },
	{ name: "Ravi Kingsley", position: "Back three", number: 23 },
]);

/**
 * Double round robin for an even number of clubs (circle method).
 * @param {string[]} slugs
 * @returns {Array<Array<[string, string]>>} rounds of [home, away] pairs
 */
export function roundRobin(slugs) {
	const n = slugs.length;
	const rotating = slugs.slice(1);
	/** @type {Array<Array<[string, string]>>} */
	const firstHalf = [];
	for (let r = 0; r < n - 1; r++) {
		const order = [slugs[0], ...rotating];
		/** @type {Array<[string, string]>} */
		const pairs = [];
		for (let i = 0; i < n / 2; i++) {
			const a = /** @type {string} */ (order[i]);
			const b = /** @type {string} */ (order[n - 1 - i]);
			pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
		}
		firstHalf.push(pairs);
		rotating.unshift(/** @type {string} */ (rotating.pop()));
	}
	const secondHalf = firstHalf.map((pairs) => pairs.map(([h, a]) => /** @type {[string, string]} */ ([a, h])));
	return [...firstHalf, ...secondHalf];
}

/**
 * Match events for one side: tries, conversions, penalties, the odd drop goal.
 * @param {() => number} rand
 * @param {"home" | "away"} team
 * @param {number} strength 0..1
 * @param {PlayerData[] | null} squad names to credit, for our club only
 */
function sideEvents(rand, team, strength, squad) {
	const events = [];
	const tries = Math.floor(rand() * 3 + strength * 4);
	const pens = Math.floor(rand() * 3 + (1 - strength) * 1.5);
	const scorer = () => {
		if (!squad) return {};
		const p = squad[Math.floor(rand() * 15)];
		return p ? { playerName: p.name } : {};
	};
	const kicker = squad ? { playerName: "Rafe Delacourt" } : {};
	for (let i = 0; i < tries; i++) {
		const minute = 1 + Math.floor(rand() * 79);
		events.push({ type: "try", team, minute, period: minute <= 40 ? 1 : 2, ...scorer() });
		if (rand() < 0.68) events.push({ type: "conversion", team, minute, period: minute <= 40 ? 1 : 2, ...kicker });
	}
	for (let i = 0; i < pens; i++) {
		const minute = 1 + Math.floor(rand() * 79);
		events.push({ type: "penalty", team, minute, period: minute <= 40 ? 1 : 2, ...kicker });
	}
	if (rand() < 0.08) {
		const minute = 41 + Math.floor(rand() * 39);
		events.push({ type: "drop_goal", team, minute, period: 2, ...kicker });
	}
	return events;
}

const POINTS = { try: 5, conversion: 2, penalty: 3, drop_goal: 3, penalty_try: 7 };

/** @param {Array<{type: string, team: string}>} events @param {"home"|"away"} side */
export function scoreFor(events, side) {
	return events
		.filter((e) => e.team === side)
		.reduce((sum, e) => sum + (POINTS[/** @type {keyof typeof POINTS} */ (e.type)] ?? 0), 0);
}

/**
 * Fixtures for the league season. Rounds before `playedRounds` are results
 * with match events; the rest are upcoming.
 * @param {{ firstRound: string, playedRounds: number, seed?: number }} opts
 *   firstRound: ISO date-time of the first Saturday kick-off (UTC)
 */
export function leagueFixtures({ firstRound, playedRounds, seed = 20260905 }) {
	const rand = prng(seed);
	const clubs = Object.fromEntries(LEAGUE_CLUBS.map((c) => [c.slug, c]));
	// A fixed strength per club so the table has a believable shape.
	const strength = { kestrelmoor: 0.72, millhaven: 0.64, thornwick: 0.55, "larkspur-vale": 0.48, copperfold: 0.4, brackenridge: 0.3 };
	const start = new Date(firstRound);
	const rounds = roundRobin(LEAGUE_CLUBS.map((c) => c.slug));
	const entries = [];
	rounds.forEach((pairs, r) => {
		// One round a fortnight, with a three-week break over the year end.
		const date = new Date(start.getTime() + r * 14 * 86400000 + (r >= 7 ? 21 * 86400000 : 0));
		pairs.forEach(([home, away], i) => {
			const h = /** @type {ClubData} */ (clubs[home]);
			const a = /** @type {ClubData} */ (clubs[away]);
			const kickoff = new Date(date.getTime() + (i === 0 ? 0 : i * 30 * 60000));
			const played = r < playedRounds;
			const ours = home === "kestrelmoor" || away === "kestrelmoor";
			/** @type {Record<string, unknown>} */
			const data = {
				title: `${h.short} v ${a.short}`,
				date: kickoff.toISOString(),
				competition: LEAGUE.slug,
				season: LEAGUE.season,
				round: `Round ${r + 1}`,
				home_team: home,
				away_team: away,
				venue: h.ground,
				match_status: played ? "ft" : "upcoming",
			};
			if (ours) data.team = HOME_TEAM_SLUG;
			if (played) {
				const sh = /** @type {number} */ (strength[/** @type {keyof typeof strength} */ (home)]) + 0.08;
				const sa = /** @type {number} */ (strength[/** @type {keyof typeof strength} */ (away)]);
				const events = [
					...sideEvents(rand, "home", sh, home === "kestrelmoor" ? SQUAD : null),
					...sideEvents(rand, "away", sa, away === "kestrelmoor" ? SQUAD : null),
				].sort((x, y) => x.minute - y.minute);
				data.events = events;
				data.home_score = scoreFor(events, "home");
				data.away_score = scoreFor(events, "away");
			}
			entries.push({
				id: `fixture-r${r + 1}-${home}-${away}`,
				slug: `${LEAGUE.season}-r${r + 1}-${home}-v-${away}`,
				status: "published",
				data,
			});
		});
	});
	return entries;
}

/** Club entries for the league. */
export function clubEntries() {
	return [...LEAGUE_CLUBS, ...GUEST_CLUBS].map((c, i) => ({
		id: `club-${c.slug}`,
		slug: c.slug,
		status: "published",
		data: {
			name: c.name,
			short_name: c.short,
			is_home_club: i === 0,
			home_ground: c.ground,
			founded: c.founded,
			colours: c.colours,
			primary_colour: c.primary,
			secondary_colour: c.secondary,
			kit: c.kit,
			about: pt([
				i < LEAGUE_CLUBS.length
					? `${c.name} is a fictional club in the ${LEAGUE.name}, a sample league that ships with MatchSheet.`
					: `${c.name} is a fictional guest club in the ${SEVENS.name}, a sample tournament that ships with MatchSheet.`,
			]),
		},
	}));
}

/**
 * Pool matches for the sevens tournament: every team meets the others in its
 * pool once. Rounds before `playedRounds` are results. Kick-offs every 22
 * minutes from `start`, rounds 1 and 2 on day one, round 3 the next morning.
 * @param {{ start: string, playedRounds: number, seed?: number }} opts
 */
export function sevensFixtures({ start, playedRounds, seed = 20261121 }) {
	const rand = prng(seed);
	const all = Object.fromEntries([...LEAGUE_CLUBS, ...GUEST_CLUBS].map((c) => [c.slug, c]));
	/** @type {Record<string, number>} */
	const strength = { kestrelmoor: 0.7, thornwick: 0.55, copperfold: 0.4, saltmarsh: 0.5, millhaven: 0.65, "larkspur-vale": 0.5, brackenridge: 0.35, ospreyfield: 0.55 };
	const first = new Date(start);
	const entries = [];
	let slot = 0;
	for (let round = 0; round < 3; round++) {
		const dayStart = new Date(first.getTime() + (round === 2 ? 86400000 : 0));
		if (round === 2) slot = 0;
		for (const [pool, teams] of Object.entries(SEVENS.pools)) {
			const t = /** @type {string[]} */ (teams);
			// Circle pairings for four teams: (0v3, 1v2), (0v2, 3v1), (0v1, 2v3).
			const pairs = [
				[[t[0], t[3]], [t[1], t[2]]],
				[[t[0], t[2]], [t[3], t[1]]],
				[[t[0], t[1]], [t[2], t[3]]],
			][round] ?? [];
			for (const pair of pairs) {
				const [home, away] = /** @type {[string, string]} */ (pair);
				const h = /** @type {ClubData} */ (all[home]);
				const a = /** @type {ClubData} */ (all[away]);
				const kickoff = new Date(dayStart.getTime() + slot * 22 * 60000);
				slot++;
				const played = round < playedRounds;
				const poolSlug = pool.toLowerCase().replace(/\s+/g, "-");
				/** @type {Record<string, unknown>} */
				const data = {
					title: `${h.short} v ${a.short}`,
					date: kickoff.toISOString(),
					competition: SEVENS.slug,
					season: SEVENS.season,
					round: `${pool}, round ${round + 1}`,
					pool,
					home_team: home,
					away_team: away,
					venue: SEVENS.venue,
					match_status: played ? "ft" : "upcoming",
				};
				if (home === "kestrelmoor" || away === "kestrelmoor") data.team = HOME_TEAM_SLUG;
				if (played) {
					const events = [];
					for (const [side, slugKey] of /** @type {const} */ ([["home", home], ["away", away]])) {
						const tries = Math.floor(rand() * 3 + (strength[slugKey] ?? 0.5) * 4);
						for (let i = 0; i < tries; i++) {
							const minute = 1 + Math.floor(rand() * 14);
							events.push({ type: "try", team: side, minute, period: minute <= 7 ? 1 : 2 });
							if (rand() < 0.6) events.push({ type: "conversion", team: side, minute, period: minute <= 7 ? 1 : 2 });
						}
					}
					events.sort((x, y) => x.minute - y.minute);
					data.events = events;
					data.home_score = scoreFor(events, "home");
					data.away_score = scoreFor(events, "away");
				}
				entries.push({
					id: `fixture-7s-r${round + 1}-${home}-${away}`,
					slug: `${SEVENS.slug}-${SEVENS.season}-${poolSlug}-r${round + 1}-${home}-v-${away}`,
					status: "published",
					data,
				});
			}
		}
	}
	return entries;
}

/** Player entries for our senior team. */
export function playerEntries() {
	return SQUAD.map((p) => {
		const slug = p.name.toLowerCase().replace(/[^a-z]+/g, "-");
		return {
			id: `player-${slug}`,
			slug,
			status: "published",
			data: { name: p.name, team: HOME_TEAM_SLUG, position: p.position, squad_number: p.number },
		};
	});
}

/**
 * Build a complete seed for a club site.
 * @param {{
 *   meta: { name: string, description: string, author?: string },
 *   settings: Record<string, unknown>,
 *   firstRound: string,
 *   playedRounds: number,
 *   sevens?: { start: string, playedRounds: number },
 *   news: Array<{ id: string, slug: string, title: string, excerpt: string, body: string[], status?: string }>,
 *   events: Array<{ id: string, slug: string, title: string, event_date: string, venue: string, summary: string, body: string[] }>,
 *   pages: Array<{ id: string, slug: string, title: string, summary: string, body: string[] }>,
 *   menu?: Array<{ label: string, url: string }>,
 * }} input
 */
export function buildSeed(input) {
	keyCounter = 0;
	const home = LEAGUE_CLUBS[0];
	return {
		$schema: "https://emdashcms.com/seed.schema.json",
		version: "1",
		defaultLocale: "en",
		meta: input.meta,
		settings: input.settings,
		collections,
		content: {
			[COLLECTIONS.clubs]: clubEntries(),
			[COLLECTIONS.competitions]: [
				{
					id: `competition-${LEAGUE.slug}`,
					slug: LEAGUE.slug,
					status: "published",
					data: {
						name: LEAGUE.name,
						season: LEAGUE.season,
						sport: "rugby-union-15s",
						organiser: LEAGUE.organiser,
						zones: "1-4: Semi-finals; 6: Relegation play-off",
						about: pt([
							`The ${LEAGUE.name} is a fictional six-club rugby union league. Each club plays the others home and away.`,
							"Tables use four points for a win, two for a draw, a try bonus for four or more tries and a losing bonus for defeat by seven points or fewer.",
						]),
					},
				},
				{
					id: `competition-${SEVENS.slug}`,
					slug: SEVENS.slug,
					status: "published",
					data: {
						name: SEVENS.name,
						season: SEVENS.season,
						sport: "rugby-sevens",
						organiser: SEVENS.organiser,
						zones: "1-2: Cup quarter-finals; 3-4: Plate",
						about: pt([
							`The ${SEVENS.name} is a fictional one-weekend sevens tournament: eight clubs in two pools, then knockout rounds.`,
							"Pool tables use three points for a win, two for a draw and one for a loss, with no bonus points.",
						]),
					},
				},
			],
			[COLLECTIONS.teams]: [
				{
					id: `team-${HOME_TEAM_SLUG}`,
					slug: HOME_TEAM_SLUG,
					status: "published",
					data: {
						name: `${home?.short ?? "Our"} Senior XV`,
						level: "senior",
						club: home?.slug ?? "",
						competition: LEAGUE.slug,
						coach: "Marta Ellison",
						captain: "Joel Ambrose",
						training: "Tuesdays and Thursdays, 7pm, Heathside Park",
						summary: `The first XV, playing in the ${LEAGUE.name}.`,
						about: pt([
							`The Senior XV plays in the ${LEAGUE.name}. New players are welcome at any training session.`,
						]),
					},
				},
			],
			[COLLECTIONS.fixtures]: [
				...leagueFixtures({ firstRound: input.firstRound, playedRounds: input.playedRounds }),
				...(input.sevens ? sevensFixtures(input.sevens) : []),
			],
			[COLLECTIONS.players]: playerEntries(),
			[COLLECTIONS.news]: input.news.map((n) => ({
				id: n.id,
				slug: n.slug,
				status: n.status ?? "published",
				data: { title: n.title, excerpt: n.excerpt, body: pt(n.body) },
			})),
			[COLLECTIONS.events]: input.events.map((e) => ({
				id: e.id,
				slug: e.slug,
				status: "published",
				data: { title: e.title, event_date: e.event_date, venue: e.venue, summary: e.summary, description: pt(e.body) },
			})),
			[COLLECTIONS.pages]: input.pages.map((p) => ({
				id: p.id,
				slug: p.slug,
				status: "published",
				data: { title: p.title, summary: p.summary, body: pt(p.body) },
			})),
		},
		menus: [
			{
				name: "primary",
				label: "Primary navigation",
				items: (
					input.menu ?? [
						{ label: "Fixtures", url: "/fixtures" },
						{ label: "Results", url: "/results" },
						{ label: "Table", url: "/table" },
						{ label: "Team", url: `/teams/${HOME_TEAM_SLUG}` },
						{ label: "News", url: "/news" },
						{ label: "Calendar", url: "/calendar" },
					]
				).map((item) => ({ type: "custom", label: item.label, url: item.url })),
			},
		],
	};
}
