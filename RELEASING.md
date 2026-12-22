# Publishing MatchSheet

MatchSheet goes to these places:

| Where | What | Who uses it |
|---|---|---|
| EmDash plugin registry ([plugins.emdashcms.com](https://plugins.emdashcms.com)) | The three plugins: `sports`, `matchday`, `roles` | Site admins install them from the **Registry** page in the EmDash admin. This is the only way a sandboxed plugin is installed. |
| npm (`@matchsheet/*`) | `@matchsheet/core` and the three plugins as packages | The club starter, and developers adding a plugin in code |
| Gridnara templates ([templates.fikanova.com](https://templates.fikanova.com)) | The club starter, from its own public repository with a Deploy to Cloudflare button | Clubs starting a new site |
| Gridnara plugins ([plugins.fikanova.com](https://plugins.fikanova.com), planned) | A page per plugin that sends people to the registry listing | Anyone browsing Gridnara |

The founder publishes by hand from their own computer (decided 12 December
2026). The publisher is Gridnara, Fikanova's templates and plugins brand, on the Atmosphere
account `gridnara.bsky.social`. Fikanova Limited stays the author and security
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

1. Sign in to the Gridnara account. This opens the provider's sign-in page in
   your browser; EmDash never sees the password.

   ```sh
   cd packages/sports
   pnpm exec emdash-plugin login gridnara.bsky.social
   pnpm exec emdash-plugin whoami
   ```

2. `whoami` must show the DID `did:plc:ekkmne66msf7uy7pwxu2i5e3`. That is the
   publisher pinned in all three manifests. If it shows another account, run
   `pnpm exec emdash-plugin switch did:plc:ekkmne66msf7uy7pwxu2i5e3`.

3. Screenshots are in place (SPEC scope 11). Each plugin's listing images
   live in `packages/<plugin>/images/` and are declared next to the icon in
   its `emdash-plugin.jsonc` under `release.artifacts.screenshots`: five for
   Sports, four for Matchday, three for Roles, all 1600×1000 PNGs of the club
   starter's fictional sample club. They sit in `images/`, not
   `screenshots/`, because a `screenshots/` folder would be packed into the
   bundle and count towards its 256 KB limit, and package.json `files` does
   not list `images/`, so npm does not ship them either. The registry takes
   PNG, JPEG or WebP, each up to 1 MiB and 8192 px a side, up to eight per
   release.

   To retake them after a UI change, from a fresh local database:

   ```sh
   pnpm --filter './packages/*' -r build
   cd templates/club
   rm -rf .wrangler/state
   pnpm exec astro dev --port 4455 --host 127.0.0.1 --ignore-lock   # leave running
   node scripts/capture-listing.mjs                                  # second terminal
   ```

   The script works only against the local dev server and local D1: it adds
   three `example.com` staff accounts, Roles groups, a confirmed
   `fan@example.com`, and moves two fixtures so a Matchday reminder and
   result are due. Stop the server and delete `.wrangler/state` afterwards.
   Check each file stays under 1 MiB, then look at every image before
   committing. Keep the file names when replacing images, or update the
   manifests to match.

### Publish each plugin

Run these from each plugin's directory, one plugin at a time:

```sh
cd packages/sports            # then packages/matchday, then packages/roles
pnpm exec emdash-plugin bundle
tar tzf dist/*.tar.gz         # expect manifest.json, backend.js, README.md, icon.png
pnpm exec emdash-plugin publish
```

`publish` builds and validates again, uploads the package and listing images
to the Gridnara account, and writes the release record. The first publish also
creates the package profile from the manifest (licence, author, security
contact, name, description, keywords). Later changes to those fields, without
a new version, go through `pnpm exec emdash-plugin update-package` (a dry run
unless you add `--yes`).

The CLI prints the package name (`@gridnara.bsky.social/sports` and so on), its
public page, and a command to watch the registry's checks:

```sh
pnpm exec emdash-plugin info gridnara.bsky.social sports --version 0.2.0 --watch
```

The listing appears on plugins.emdashcms.com and in site admins' Registry page
once the checks pass.

### If something goes wrong

| Message | What to do |
|---|---|
| `MANIFEST_PUBLISHER_MISMATCH` | The signed-in account is not the manifest's publisher. Run `emdash-plugin whoami`, then `emdash-plugin switch <the Gridnara DID>`. |
| `MISSING_BLOB_SCOPE` | The login is older than image uploads. Run `emdash-plugin logout`, then log in again and accept the new permissions. |
| Release already exists | Versions cannot be replaced. Bump the version (below) and publish again. Do not use `--allow-overwrite`: the registry may treat it as a takedown. |
| Provenance required | The package profile was set to require GitHub Actions provenance. Publish through the automated workflow (below), or rerun `emdash-plugin profile setup --provenance optional`. |

### Held in review

The registry's labeler checks each release's icon and screenshots with one AI
model, and its code with others. Any finding holds the release at "needs review" until an EmDash
operator looks at it. To see why:

```sh
pnpm exec emdash-plugin info gridnara.bsky.social <slug> --version <version> --json
curl -s -G https://labels.emdashcms.com/xrpc/com.emdashcms.experimental.labeler.getCurrentAssessment \
  --data-urlencode kind=release --data-urlencode "uri=<release.subject.uri>" \
  --data-urlencode "cid=<release.subject.cid>"
```

How to read the answer (`apps/labeler/src/public-assessment.ts` in
emdash-cms/emdash):

- **A named finding**, such as "potential phishing", is about the listing or
  its images. Matchday 0.2.1 was held for its email screenshots; 0.2.2 passed
  without them. Avoid screenshots of emails that ask people to open a link
  with a code in it.
- **"Uncertain"** is how code findings appear: malicious code, a
  vulnerability, or a problem with the package. Sports 0.2.0 to 0.2.2 were
  held this way. Check the code against
  `apps/plugin-review/src/prompt.ts` there, above all what public routes
  return, before asking an operator.

### After publishing (SPEC MS-20 and MS-22)

- On a clean EmDash 1.7 site with the plugin sandbox on, open the admin's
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

Each package rebuilds itself before it is published (`prepublishOnly`), so its
built manifest always carries the version being released. From the repository
root:

```sh
pnpm --filter @matchsheet/core publish --access public
pnpm --filter @matchsheet/sports publish --access public
pnpm --filter @matchsheet/matchday publish --access public
pnpm --filter @matchsheet/roles publish --access public
```

pnpm refuses to publish from a dirty working tree or from a branch other than
`main`, which is what we want. To see exactly what would be uploaded first,
run `pnpm --filter <name> pack` and list the tarball with `tar tzf`. The core
ships only `dist/`, its README, API reference, changelog and licence.

## 3. The club starter on Gridnara templates

Gridnara's first template, Tavren Fold, sets the pattern: its own public
repository (`FIKANOVA/emdash-interior-design-template`) with a Deploy to
Cloudflare button, a demo at `<slug>.templates.fikanova.com`, and one content
file in the catalogue repository (`fikanova-templates`). The club starter
follows it.

Inside this repository the starter depends on the plugins as `workspace:*`,
which only works here. `scripts/export-template.mjs` makes a standalone copy
that depends on the published npm versions instead, so publish to npm first
(step 2).

1. Export the starter and check it installs and builds on its own:

   ```sh
   cd templates/club
   node scripts/export-template.mjs ../../../matchsheet-club-template
   cd ../../../matchsheet-club-template
   pnpm install && pnpm build
   ```

   The export leaves out local databases, uploads, `.dev.vars` and
   `.wrangler/`, and adds the licence, the pinned pnpm version, pnpm's build
   settings and a README with the Deploy to Cloudflare button and the Workers
   Paid notice (`templates/club/scripts/standalone/`). `wrangler.jsonc` names
   no account's ids: the first deploy creates the database, bucket and KV
   namespace. Commit the `pnpm-lock.yaml` that `pnpm install` writes.

2. Create the public repository `FIKANOVA/matchsheet-club-template` with the
   same kind of description and topics as Tavren Fold's repository, push the
   exported folder to `main`, and tag it `v0.1.0`:

   ```sh
   cd ../matchsheet-club-template
   git init -b main && git add -A && git commit -m "feat: MatchSheet club starter v0.1.0"
   gh repo create FIKANOVA/matchsheet-club-template --public --source . --push \
     --description "Free EmDash CMS template for sports clubs: fixtures, results, league tables and match reminders. One-click deploy to Cloudflare. By Gridnara (Fikanova)." \
     --homepage "https://templates.fikanova.com/matchsheet-club"
   gh repo edit FIKANOVA/matchsheet-club-template \
     --add-topic astro,cloudflare-workers,cms-template,emdash,emdash-template,sports,sports-club,rugby,football,fixtures,league-table
   git tag v0.1.0 && git push origin v0.1.0
   ```

   Test the button once on a Cloudflare account on Workers Paid.

3. The demo is already live at https://matchsheet.templates.fikanova.com
   (custom domain attached 14 December 2026, `apps/demo`). Nothing to do.

4. The catalogue entry `src/content/templates/matchsheet-club.md` already
   exists in `fikanova-templates` with status `coming-soon` and no deploy
   button. Once the plugins are approved on the registry, the npm packages
   are published and the template repository exists, the agent switches it
   to live through a pull request in that repository: status, release date,
   the Deploy to Cloudflare URL and fresh screenshots. Merging that pull
   request deploys templates.fikanova.com, so it needs your go-ahead.

## 4. Gridnara plugins page

The catalogue's spec leaves a plugins page out until the first plugin ships
("`plugins.fikanova.com` comes with the first plugin"). MatchSheet is that
plugin set, so this is the moment to build it, in the same way as the
templates catalogue: a static page per plugin with what it does, the
permissions it asks for, screenshots and a link to its registry listing.

Installing always happens through the EmDash registry. A sandboxed plugin
cannot be installed from a download: the site admin opens **Registry** in the
EmDash admin, searches for the plugin and accepts its permissions. So each
Gridnara plugin page:

- links to the registry listing on plugins.emdashcms.com
  (`https://plugins.emdashcms.com/` and the package
  `@gridnara.bsky.social/sports`, as the CLI prints after publishing);
- shows the install steps: open `/_emdash/admin` → Registry → search
  "MatchSheet" → Install → check the permissions → Accept;
- lists the permissions exactly as the consent dialog shows them, so visitors
  can compare (SPEC MS-12);
- links to the MatchSheet docs for settings and to the club starter for
  anyone starting from scratch.

Build it as a separate piece of work in `fikanova-templates` (or a sibling
repository) with its own spec, after the registry listings exist.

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
