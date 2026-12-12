---
title: Docs MCP for AI tools
description: Connect Claude, Cursor or another MCP client to the MatchSheet docs, and use llms.txt.
---

These docs run a read-only [Model Context Protocol](https://modelcontextprotocol.io) server, so an AI coding tool can look things up while it works on your club site.

## Endpoint

```
https://matchsheet.fikanova.com/mcp
```

It uses the streamable HTTP transport and needs no sign-in. It cannot change anything.

## Tools

| Tool | Input | Returns |
|---|---|---|
| `list_pages` | `section` (optional), e.g. `"Plugins"` | Every page with its slug, section, URL and summary |
| `get_page` | `slug`, e.g. `"plugins/roles"`, a path or a full URL | The page as Markdown, with its source URL |
| `search_docs` | `query`, `max_results` (1 to 20, default 8) | Matching passages with source URLs |

`search_docs` uses Cloudflare AI Search when the docs Worker has an AI Search binding, and falls back to keyword search over the docs otherwise, so it always answers.

## Add it to your tool

Claude Code:

```sh
claude mcp add --transport http matchsheet-docs https://matchsheet.fikanova.com/mcp
```

Cursor, in `.cursor/mcp.json`:

```json
{
	"mcpServers": {
		"matchsheet-docs": { "url": "https://matchsheet.fikanova.com/mcp" }
	}
}
```

Other clients: add a remote MCP server with the URL above.

## llms.txt

[`/llms.txt`](/llms.txt) lists every page with a one-line summary, in sidebar order, following the [llms.txt](https://llmstxt.org) convention. [`/docs-index.json`](/docs-index.json) has every page's Markdown in one file.

## Ask the docs

When the site is built with a Cloudflare AI Search instance configured, every page shows an **Ask the docs** button. Answers come from these docs and can be wrong, so check the linked pages.
