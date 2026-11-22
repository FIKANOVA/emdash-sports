import { docsLoader, i18nLoader } from "@astrojs/starlight/loaders";
import { docsSchema, i18nSchema } from "@astrojs/starlight/schema";
import { defineCollection } from "astro:content";
import { z } from "astro/zod";

export const collections = {
	docs: defineCollection({
		loader: docsLoader(),
		// `draft` marks pages that describe settled behaviour from SPEC.md
		// before the code behind them is finished. Shown as a banner.
		schema: docsSchema({
			extend: z.object({ status: z.enum(["draft", "stable", "planned"]).default("stable") }),
		}),
	}),
	// UI strings; empty, so Starlight's English defaults apply.
	i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
};
