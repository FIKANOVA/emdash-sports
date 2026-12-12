# Publishing MatchSheet

MatchSheet goes to three places:

| Where | What | Who installs it |
|---|---|---|
| EmDash plugin registry ([plugins.emdashcms.com](https://plugins.emdashcms.com)) | The three plugins: `sports`, `matchday`, `roles` | Site admins, from the **Registry** page in the EmDash admin |
| npm (`@matchsheet/*`) | `@matchsheet/core` and the three plugins as packages | The club starter, and developers adding a plugin in code |
| GitHub (and optionally npm) | The club starter, as an Astro template | Clubs starting a new site |

The founder publishes by hand from their own computer (decided 12 December
2026). The publisher is Granara, Fikanova's parent company, on the Atmosphere
account `granara.bsky.social`. Fikanova Limited stays the author and security
contact (`security@fikanova.com`).

Do the steps in this order: the registry first, then npm, then the template.
The template installs the npm packages, so it only works once they exist.

## Before any release

Work from an up-to-date `main` with CI green. Use a clean checkout, not a
working copy with local changes:

```sh
git switch main && git pull
git status            # must say "nothing to commit, working tree clean"
pnpm install --frozen-lockfile
pnpm build && pnpm typecheck && pnpm test && pnpm validate
pnpm --filter './packages/*' -r bundle:check
```

Check each plugin against the capabilities the docs promise (SPEC MS-12):

| Plugin | Capabilities in `emdash-plugin.jsonc` |
|---|---|
| sports | `content:read` |
| matchday | `content:read`, `email:send` |
| roles | `content:read`, `content:write`, `hooks.content-policy:register`, `users:read` |

None of them has `allowedHosts`.

## 1. EmDash plugin registry

### One-time set-up

1. Sign in to the Granara account. This opens the provider's sign-in page in
   your browser; EmDash never sees the password.

   ```sh
   cd packages/sports
   pnpm exec emdash-plugin login granara.bsky.social
   pnpm exec emdash-plugin whoami
   ```

2. `whoami` shows the account's DID (`did:plc:…`). The registry pins the
   publisher by DID, so put that DID in the `publisher` field of all three
   manifests, and in the publisher tests:
   - `packages/sports/emdash-plugin.jsonc`, `packages/sports/tests/unit/build.test.ts`
   - `packages/matchday/emdash-plugin.jsonc`, `packages/matchday/tests/unit/build.test.ts`
   - `packages/roles/emdash-plugin.jsonc`

   Commit this through a pull request (it is a one-line change in each file),
   merge it, and pull `main` again before publishing.

3. Add screenshots to each listing (optional for the first release, wanted by
   SPEC scope 11). Put PNG or JPEG files of 1920×1080 or smaller in
   `packages/<plugin>/images/` (not `screenshots/`, which would be packed into
   the bundle and count towards its 256 KB limit), then declare them next to
   the icon:

   ```jsonc
   "release": {
     "artifacts": {
       "icon": { "file": "./icon.png" },
       "screenshots": [{ "file": "./images/table.png" }, { "file": "./images/match.png" }]
     }
   },
   ```

   Each image may be up to 1 MiB; up to eight screenshots per release.

### Publish each plugin

Run these from each plugin's directory, one plugin at a time:

```sh
cd packages/sports            # then packages/matchday, then packages/roles
pnpm exec emdash-plugin bundle
tar tzf dist/*.tar.gz         # expect manifest.json, backend.js, README.md, icon.png
pnpm exec emdash-plugin publish
```

`publish` builds and validates again, uploads the package and listing images
to the Granara account, and writes the release record. The first publish also
creates the package profile from the manifest (licence, author, security
contact, name, description, keywords). Later changes to those fields, without
a new version, go through `pnpm exec emdash-plugin update-package` (a dry run
unless you add `--yes`).

The CLI prints the package name (`@granara.bsky.social/sports` and so on), its
public page, and a command to watch the registry's checks:

```sh
pnpm exec emdash-plugin info granara.bsky.social sports --version 0.2.0 --watch
```

The listing appears on plugins.emdashcms.com and in site admins' Registry page
once the checks pass.

### If something goes wrong

| Message | What to do |
|---|---|
| `MANIFEST_PUBLISHER_MISMATCH` | The signed-in account is not the manifest's publisher. Run `emdash-plugin whoami`, then `emdash-plugin switch <the Granara DID>`. |
| `MISSING_BLOB_SCOPE` | The login is older than image uploads. Run `emdash-plugin logout`, then log in again and accept the new permissions. |
| Release already exists | Versions cannot be replaced. Bump the version (below) and publish again. Do not use `--allow-overwrite`: the registry may treat it as a takedown. |
| Provenance required | The package profile was set to require GitHub Actions provenance. Publish through the automated workflow (below), or rerun `emdash-plugin profile setup --provenance optional`. |

### After publishing (SPEC MS-20 and MS-22)

- On a clean EmDash 1.5 site with the plugin sandbox on, open the admin's
  **Registry** page and install each plugin. The consent dialog must list
  exactly the capabilities in the table above.
- `pnpm exec emdash-plugin search sports` returns MatchSheet Sports.

## 2. npm

The packages are `@matchsheet/core`, `@matchsheet/sports`,
`@matchsheet/matchday` and `@matchsheet/roles`. Each plugin bundles the core
inside itself, so it has no runtime dependencies; the core is published for the
club starter and for developers.

### One-time set-up

1. Sign in to npm and create the `matchsheet` organisation (free for public
   packages) at npmjs.com, with two-factor authentication on.
2. `npm login` on your computer.

### Publish

`pnpm publish` builds nothing itself, so build first. From the repository root:

```sh
pnpm build
pnpm --filter @matchsheet/core publish --access public
pnpm --filter @matchsheet/sports publish --access public
pnpm --filter @matchsheet/matchday publish --access public
pnpm --filter @matchsheet/roles publish --access public
```

pnpm refuses to publish from a dirty working tree or from a branch other than
`main`, which is what we want. To see exactly what would be uploaded first,
run `pnpm --filter <name> pack` and list the tarball with `tar tzf`. The core
ships only `dist/`, its README, API reference, changelog and licence.

## 3. The club starter template

EmDash themes are Astro templates (EmDash docs, "Creating themes"). There is
no theme registry; clubs start from a GitHub repository or an npm package.

Inside this repository the starter depends on the plugins as `workspace:*`,
which only works here. `scripts/export-template.mjs` makes a standalone copy
that depends on the published npm versions instead.

1. Publish the npm packages first (step 2).
2. Export the starter into an empty folder and check it installs and builds on
   its own:

   ```sh
   cd templates/club
   node scripts/export-template.mjs ../../../matchsheet-club-template
   cd ../../../matchsheet-club-template
   pnpm install && pnpm build
   ```

3. Create a public repository, for example `FIKANOVA/matchsheet-club-template`,
   and push the exported folder to it. Clubs then start a site with:

   ```sh
   npm create astro@latest -- --template github:FIKANOVA/matchsheet-club-template
   ```

4. Optional: also publish it to npm, as EmDash's own templates are
   (`@emdash-cms/template-blog`). In the exported copy, set `"name"` to
   `@matchsheet/template-club`, remove `"private": true`, and run
   `npm publish --access public`. Clubs then use
   `npm create astro@latest -- --template @matchsheet/template-club`.

Before pushing, the exported folder must have no local database, uploads,
`.dev.vars` or `.wrangler/` (the export leaves these out), and its
`wrangler.jsonc` must still hold the placeholder D1 id.

## Each new version

1. Bump the version in the plugin's `package.json` (the registry reads it from
   there). A change to capabilities, allowed hosts or storage is always a new
   version, and a major one when access widens, so EmDash asks sites for
   consent again. Add a `CHANGELOG.md` entry.
2. Merge to `main` through a pull request with CI green.
3. Tag it, for example `git tag sports@0.2.1 && git push origin sports@0.2.1`.
4. Publish to the registry and npm as above.

## Later: automated releases with provenance

SPEC M8 aims for releases built by GitHub Actions with provenance, so anyone
can trace a plugin back to this repository (MS-21). Manual publishing does not
give that. When you want it:

```sh
cd packages/sports
pnpm exec emdash-plugin profile setup --provenance required
pnpm exec emdash-plugin release setup --dir . --trigger manual \
  --repository https://github.com/FIKANOVA/emdash-sports
```

This writes `.github/workflows/emdash-release.yml`. Commit it through a pull
request. Releases then run from the Actions tab, and you approve each one with
your passkey. The repository must be public first.
