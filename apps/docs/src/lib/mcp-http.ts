// Serves the docs MCP server over streamable HTTP, statelessly: a fresh
// server and transport for every request, JSON responses, open CORS so
// browser-based MCP clients can call it. Read-only, so no auth is needed.

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import type { DocsIndex } from "./docs-index";
import { buildMcpServer, type AiSearchLike } from "./mcp";

const CORS: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
	"Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
	"Access-Control-Max-Age": "86400",
};

function withCors(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function handleMcpRequest(
	request: Request,
	loadIndex: () => Promise<DocsIndex>,
	aiSearch?: AiSearchLike,
): Promise<Response> {
	if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

	const server = buildMcpServer(loadIndex, aiSearch);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	try {
		await server.connect(transport);
		return withCors(await transport.handleRequest(request));
	} catch (error) {
		console.error("docs MCP error:", error);
		return withCors(
			Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null }, { status: 500 }),
		);
	}
}
