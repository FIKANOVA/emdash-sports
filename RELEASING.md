# Releasing MatchSheet plugins

The three plugins (`sports`, `matchday`, `roles`) are published to the EmDash
plugin registry from GitHub Actions only, never from a laptop. Each release
records where it was built, so anyone can trace a plugin back to this
repository.

## One-time set-up (needs the Fikanova publisher account)

1. The publisher is Granara, Fikanova's parent company, on the Atmosphere
   handle `granara.bsky.social` (account created 12 December 2026). Every
   plugin's `emdash-plugin.jsonc` names it as `publisher`:
   - `packages/sports/emdash-plugin.jsonc`
   - `packages/matchday/emdash-plugin.jsonc`
   - `packages/roles/emdash-plugin.jsonc`
   Fikanova Limited stays the author and security contact.
2. If the registry needs the DID (`did:plc:…`) rather than the handle,
   put the DID in those three manifests and in the `publisher` tests in
   `packages/*/tests/unit/build.test.ts`.
3. Log in, then generate the release workflow:

   ```sh
   cd packages/sports
   pnpm exec emdash-plugin login granara.bsky.social
   pnpm exec emdash-plugin release setup --dir . --trigger tags \
     --repository https://github.com/FIKANOVA/emdash-sports
   ```

   This writes `.github/workflows/emdash-release.yml`. Check it covers all
   three plugins (`pnpm exec emdash-plugin release plan --dir ../..` lists
   what it would release), then commit it on a branch and open a pull request.
4. Protect `main` (required reviews, the CI checks in `ci.yml`) and turn on
   two-factor sign-in for the GitHub organisation.
5. Make the repository public.

## Each release

1. Bump the plugin's version in both `package.json` and
   `emdash-plugin.jsonc`. A change to capabilities, allowed hosts or storage
   is always a new version, and a major one when access widens, so EmDash
   asks sites for consent again.
2. Merge to `main` through a pull request with CI green.
3. Tag the release, for example `sports@0.2.0`, and push the tag.
4. Approve the release when the registry asks (passkey approval).

## Before the first release

- `pnpm validate` and `pnpm --filter './packages/*' -r bundle:check` pass (CI
  runs both).
- The capabilities in each manifest match `apps/docs` (Plugins, Security).
- The registry consent dialog lists the same capabilities (spec MS-20).
