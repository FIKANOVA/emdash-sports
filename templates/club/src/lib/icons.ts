// icons.ts: the starter's one set of icons, as SVG markup on a 24 by 24 grid.
// Drawn with `currentColor`, so an icon takes the colour of its text.
// Rendered by components/ui/Icon.astro; nothing else draws inline SVG.

const stroke = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export const ICONS = {
	home: stroke("M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9"),
	fixtures:
		'<rect x="3.5" y="5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>' +
		stroke("M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"),
	results: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>' + stroke("M8.5 12.5l2.5 2.5 4.5-5"),
	table: stroke("M4 5h16M4 10h16M4 15h16M4 20h16M9 5v15"),
	news: stroke("M5 4h11a1 1 0 0 1 1 1v14a1 1 0 0 0 2 0V8h1v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1zM8 8h6M8 12h6M8 16h4"),
	team: stroke("M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2A6.5 6.5 0 0 1 21.5 20"),
	calendar:
		'<rect x="3.5" y="5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>' +
		stroke("M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4"),
	events: stroke("M4 8a2 2 0 0 0 0 4v5h16v-5a2 2 0 0 0 0-4V5H4zM14 5v3M14 11v1.5M14 16v1"),
	trophy: stroke("M7 4h10v4a5 5 0 0 1-10 0zM5 5H3v2a3 3 0 0 0 3 3M19 5h2v2a3 3 0 0 1-3 3M12 13v4M8 20h8"),
	pin: stroke("M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z") + '<circle cx="12" cy="10" r="2.3" fill="currentColor"/>',
	clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>' + stroke("M12 7.5V12l3 2"),
	download: stroke("M12 4v11M7 10.5l5 5 5-5M5 20h14"),
	arrow: stroke("M5 12h14M13 6l6 6-6 6"),
	link: stroke("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
	try:
		'<ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-35 12 12)" fill="none" stroke="currentColor" stroke-width="2"/>' +
		stroke("M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2"),
	kick: stroke("M6 3v18M18 3v18M6 13h12"),
	goal: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5l3.8 2.8-1.5 4.4H9.7l-1.5-4.4z" fill="currentColor"/>',
	sub: stroke("M8 20V6m0 0L4.5 9.5M8 6l3.5 3.5M16 4v14m0 0-3.5-3.5M16 18l3.5-3.5"),
	card: '<rect x="7" y="4" width="10" height="16" rx="2" fill="currentColor"/>',
	dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
	check: '<path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
	cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
	dash: '<path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function isIconName(name: string): name is IconName {
	return Object.hasOwn(ICONS, name);
}
