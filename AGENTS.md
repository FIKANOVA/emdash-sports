# AGENTS.md: MatchSheet

pnpm workspace for MatchSheet: sport-agnostic EmDash plugins, a club starter,
docs and a demo. Read `SPEC.md` before changing behaviour; each package has its
own `AGENTS.md` (plugins) or `README.md` with local rules.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm build        # plugins before the sites that import their bundles
pnpm typecheck
pnpm test
pnpm validate     # emdash-plugin validate for each plugin
pnpm --filter './packages/*' -r --if-present bundle:check
```

## Rules

- Never push to `main`. Branch, open a pull request, keep CI green.
- Commits use conventional prefixes and cite the Linear issue: `feat(scope): [FIK-66] …`.
- `packages/core` has no imports from `emdash`, `astro` or `cloudflare:*` (MS-5).
- Plugin capabilities are fixed by SPEC MS-12. No `allowedHosts`.
- Collection names only in each plugin's settings defaults (MS-10).
- Fictional data only. No club data, WTL material, shop or GM code.
- No secrets in the repository. No deploys from a laptop to anything but the
  preview Workers. Agents never publish: the founder publishes to the registry
  and npm by hand (RELEASING.md).
- No real `workers.dev` address in anything public: code, tests, docs, pull
  requests or live sites. Public Workers set `workers_dev` and `preview_urls`
  to `false` and use a fikanova.com address. Write `example.workers.dev` in
  examples. CI checks the files.
- British English everywhere.
