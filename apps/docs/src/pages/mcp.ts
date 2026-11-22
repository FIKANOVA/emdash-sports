/**
 * Kept on demand so Astro emits the server bundle and the Cloudflare adapter
 * deploys the custom Worker entry in wrangler.jsonc. The Worker answers /mcp
 * before requests reach Astro; this handler only runs under `astro dev`.
 */
import type { APIRoute } from "astro";

export const prerender = false;

export const ALL: APIRoute = () =>
	new Response("The docs MCP server runs in the Cloudflare Worker. Use `wrangler dev` after `astro build` to try it locally.\n", {
		status: 501,
		headers: { "Content-Type": "text/plain; charset=utf-8" },
	});
