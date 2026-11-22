---
title: Upgrading
description: Upgrade MatchSheet plugins, including moving from the original emdash-sports 0.1 plugin to MatchSheet Sports.
---

## Normal upgrades

MatchSheet plugins update through the EmDash registry like any plugin. Each plugin has its own version and changelog.

- **Patch and minor versions** keep the same capabilities, allowed hosts and storage. Install them when they appear.
- **A change to capabilities, allowed hosts or storage** is always a new version, and a **major** one when access widens. EmDash asks an Admin to consent again before it runs.

Read the plugin's changelog before upgrading, and upgrade a staging site first if you have one.

## From emdash-sports 0.1 to MatchSheet Sports

MatchSheet Sports 0.2.0 changes the plugin slug from `emdash-sports` to `sports`.

1. **Route URLs move** from `/_emdash/api/plugins/emdash-sports/…` to `/_emdash/api/plugins/sports/…`. Update site code that calls them.
2. **Map your collections.** If your fixtures collection is not called `fixtures_results`, set `fixturesCollection` (and `teamsCollection`) in the [settings](/sports/settings/).
3. **Move manual overrides.** EmDash keeps plugin storage per plugin id, so the new plugin cannot see the old plugin's overrides. Export them from the old install's database. On Cloudflare D1:

   ```sh
   wrangler d1 execute <database> --remote --json \
     --command "SELECT id, data FROM _plugin_storage WHERE plugin_id = 'emdash-sports' AND collection = 'overrides'"
   ```

   Then send the rows to the new plugin as an Admin, first as a dry run:

   ```http
   POST /_emdash/api/plugins/sports/migrate
   { "dryRun": true, "overrides": [ { "id": "…", "data": "{…}" } ] }
   ```

   Check the report (`imported`, `skippedExisting`, `invalid`), then send it again without `dryRun`. Running it twice changes nothing.
4. **Same plugin id?** If the id did not change (for example a local copy you renamed), call `migrate` with no body. It re-keys existing overrides to the 0.2.0 ids and clears the standings cache.

Cached tables are never migrated; they are recomputed on the next read.

Run the export against a staging copy first, and keep the export file until you have checked the new tables match the old ones.

## Points schemes from 0.1

The 0.1 scheme ids `rugby-union-15s-league` and `rugby-sevens-tournament` still work. A fixture's legacy `points_scheme` field is used only when `competitionPacks` has no line for its competition. Move to `competitionPacks` when convenient.

## Replacing a copied plugin with the registry release

If your site carries a copy of an older plugin in its own `packages/` folder:

1. Install the MatchSheet plugin from the registry on staging.
2. Map your collection names in its settings.
3. Migrate overrides as above.
4. Compare the tables with the old plugin's tables.
5. Remove the copied package from the site and deploy.
