---
title: Contributing
description: How to work on MatchSheet, run its checks and send a pull request.
---

MatchSheet is open source under the MIT licence. Contributions are under the same licence; there is no contributor licence agreement.

## The repository

[FIKANOVA/emdash-sports](https://github.com/FIKANOVA/emdash-sports) is a pnpm workspace:

| Folder | What it is |
|---|---|
| `packages/core` | Shared types and pure logic: match events, sport packs, scores, tables, seeding. No EmDash, Astro or Cloudflare imports. |
| `packages/sports` | The Sports plugin |
| `packages/matchday` | The Matchday plugin |
| `packages/roles` | The Roles plugin |
| `templates/club` | The club starter site |
| `apps/docs` | This documentation (Starlight) |
| `apps/demo` | The demo club site, also the integration-test site in CI |

Each plugin follows the layout from `@emdash-cms/plugin-cli`: `emdash-plugin.jsonc`, `AGENTS.md`, agent skills and `tests/` using `@emdash-cms/plugin-test`.

## Set up

```sh
git clone https://github.com/FIKANOVA/emdash-sports.git
cd emdash-sports
pnpm install
```

## Checks

Run the checks for the package you changed:

```sh
pnpm --filter @matchsheet/core test
pnpm --filter @matchsheet/sports test
pnpm --filter @matchsheet/sports typecheck
pnpm --filter @matchsheet/sports validate       # emdash-plugin validate
pnpm --filter @matchsheet/sports bundle:check   # emdash-plugin bundle --validate-only
pnpm --filter @matchsheet/docs build
```

CI runs typecheck, unit tests, plugin validation, bundle validation and the demo build on every pull request.

## Rules that keep the suite safe

- **No hard-coded collection names** outside each plugin's settings defaults. A test checks the built bundle.
- **Capabilities are a contract.** Sports declares only `content:read`; Matchday only `content:read` and `email:send`. Any change to capabilities, allowed hosts or storage is a new version, and a major one when access widens.
- **Bundle limits:** 256 KB total, 128 KB per file, 20 files, no Node built-ins.
- **Fictional data only.** No real clubs, players or people in code, tests, seeds, docs or the demo.
- **No secrets** in the repository. Use `wrangler secret` and environment variables.

## Style

- British English in code comments, docs and interface text ("colour", "organise", "licence" as a noun).
- TypeScript in strict mode. No `any` without a comment saying why.
- Plain language in docs. Short sentences, one term for one thing.
- Conventional commit prefixes: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.

## Editing these docs

Every page has an **Edit page** link to its source in `apps/docs/src/content/docs`. Mark a page that describes unfinished behaviour with `status: draft` in its frontmatter; it then shows a Draft banner and is flagged in `llms.txt` and the docs MCP server.

## Releases

Releases are published by the maintainers from a clean `main` that passed CI, under the Gridnara publisher account. See `RELEASING.md` in the repository.
