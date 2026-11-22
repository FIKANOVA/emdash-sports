// Flattens the sidebar into ordered pages with their section, so llms.txt
// and the docs index list every page in the same order as the site.

export interface SidebarLink {
	label: string;
	slug: string;
	section: string;
}

interface Item {
	label?: string;
	slug?: string;
	items?: Item[];
}

export function flattenSidebar(items: readonly unknown[], section = ""): SidebarLink[] {
	const out: SidebarLink[] = [];
	for (const raw of items) {
		if (typeof raw === "string") {
			out.push({ label: raw, slug: raw, section });
			continue;
		}
		const item = raw as Item;
		if (item.slug !== undefined) out.push({ label: item.label ?? item.slug, slug: item.slug, section });
		if (item.items) out.push(...flattenSidebar(item.items, item.label ?? section));
	}
	return out;
}
