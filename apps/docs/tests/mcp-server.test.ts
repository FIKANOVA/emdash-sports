// End-to-end over the MCP protocol with an in-memory transport.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import type { DocsIndex } from "../src/lib/docs-index";
import { buildMcpServer, type AiSearchLike } from "../src/lib/mcp";

const index: DocsIndex = {
	site: "https://matchsheet.fikanova.com/",
	generatedAt: "2026-11-22T00:00:00.000Z",
	pages: [
		{
			slug: "plugins/roles",
			path: "/plugins/roles/",
			title: "MatchSheet Roles",
			description: "Who can save and publish",
			section: "Plugins",
			status: "draft",
			body: "Roles does not hide content and does not scope deletes.",
		},
	],
};

async function connect(aiSearch?: AiSearchLike) {
	const server = buildMcpServer(async () => index, aiSearch);
	const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "test", version: "0.0.0" });
	await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
	return client;
}

const firstText = (result: unknown): string => {
	const content = (result as { content: { type: string; text?: string }[] }).content;
	return content[0]?.text ?? "";
};

describe("docs MCP server", () => {
	it("offers exactly the three read-only tools", async () => {
		const client = await connect();
		const { tools } = await client.listTools();
		expect(tools.map((t) => t.name).sort()).toEqual(["get_page", "list_pages", "search_docs"]);
		for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
	});

	it("lists, gets and searches pages", async () => {
		const client = await connect();
		expect(firstText(await client.callTool({ name: "list_pages", arguments: {} }))).toContain("plugins/roles");
		expect(firstText(await client.callTool({ name: "get_page", arguments: { slug: "plugins/roles" } }))).toContain(
			"does not scope deletes",
		);
		expect(firstText(await client.callTool({ name: "search_docs", arguments: { query: "deletes" } }))).toContain(
			"https://matchsheet.fikanova.com/plugins/roles/",
		);
	});

	it("uses AI Search when bound, and falls back to keywords when it fails", async () => {
		const working: AiSearchLike = {
			search: async () => ({ chunks: [{ text: "From AI Search", score: 0.9, item: { key: "plugins/roles.md" } }] }),
		};
		expect(firstText(await (await connect(working)).callTool({ name: "search_docs", arguments: { query: "x" } }))).toContain(
			"From AI Search",
		);

		const failing: AiSearchLike = {
			search: async () => {
				throw new Error("unavailable");
			},
		};
		expect(
			firstText(await (await connect(failing)).callTool({ name: "search_docs", arguments: { query: "deletes" } })),
		).toContain("plugins/roles");
	});
});

describe("docs MCP over HTTP", () => {
	const post = (body: unknown) =>
		new Request("https://matchsheet.fikanova.com/mcp", {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
			body: JSON.stringify(body),
		});

	it("answers initialize and tools/list statelessly", async () => {
		const { handleMcpRequest } = await import("../src/lib/mcp-http");
		const init = await handleMcpRequest(
			post({
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
			}),
			async () => index,
		);
		expect(init.status).toBe(200);
		expect(init.headers.get("access-control-allow-origin")).toBe("*");
		expect(((await init.json()) as { result: { serverInfo: { name: string } } }).result.serverInfo.name).toBe("matchsheet-docs");

		const list = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }), async () => index);
		const tools = ((await list.json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
		expect(tools.sort()).toEqual(["get_page", "list_pages", "search_docs"]);
	});

	it("answers CORS preflight", async () => {
		const { handleMcpRequest } = await import("../src/lib/mcp-http");
		const res = await handleMcpRequest(new Request("https://matchsheet.fikanova.com/mcp", { method: "OPTIONS" }), async () => index);
		expect(res.status).toBe(204);
		expect(res.headers.get("access-control-allow-methods")).toContain("POST");
	});
});
