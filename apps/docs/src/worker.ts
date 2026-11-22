// Worker entry: /mcp is the docs MCP server; everything else is Astro.
import { handle } from "@astrojs/cloudflare/handler";

import type { DocsIndex } from "./lib/docs-index";
import type { AiSearchLike } from "./lib/mcp";
import { handleMcpRequest } from "./lib/mcp-http";

let cachedIndex: Promise<DocsIndex> | undefined;

/** The prerendered /docs-index.json, read once per isolate from static assets. */
function loadIndex(env: Env, requestUrl: string): Promise<DocsIndex> {
	cachedIndex ??= env.ASSETS.fetch(new URL("/docs-index.json", requestUrl)).then(async (res) => {
		if (!res.ok) {
			cachedIndex = undefined;
			throw new Error(`docs index unavailable (${res.status})`);
		}
		return (await res.json()) as DocsIndex;
	});
	return cachedIndex;
}

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);

		if (url.pathname === "/mcp") {
			// AI_SEARCH is optional and absent from the generated Env until the binding is added to wrangler.jsonc.
			const aiSearch = (env as unknown as { AI_SEARCH?: AiSearchLike }).AI_SEARCH;
			return handleMcpRequest(request, () => loadIndex(env, request.url), aiSearch);
		}

		return handle(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;
