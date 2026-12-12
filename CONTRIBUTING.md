# Contributing to MatchSheet

MatchSheet is MIT licensed. Contributions are under the same licence; there is
no contributor licence agreement.

The full guide is in the docs (`apps/docs/src/content/docs/project/contributing.md`).
The short version:

1. `pnpm install`, then `pnpm build`, `pnpm typecheck`, `pnpm test` and
   `pnpm validate`. CI runs the same checks plus a full-history secret scan.
2. Work on a branch and open a pull request. `main` only changes through
   reviewed pull requests with CI green.
3. Keep plugin capabilities as they are. Any change to capabilities, allowed
   hosts or storage is a new version, and a major one when access widens.
4. Never hard-code a collection name outside a plugin's settings defaults.
5. Fictional data only, and no secrets. Use `wrangler secret` and environment
   variables.
6. British English in code comments, docs and interface text. Conventional
   commit prefixes (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).
