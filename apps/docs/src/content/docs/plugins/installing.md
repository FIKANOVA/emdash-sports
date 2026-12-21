---
title: Installing from the registry
description: Install MatchSheet Sports, Matchday and Roles into an existing EmDash 1.7 site from the plugin registry or from npm.
---

Each MatchSheet plugin is a separate sandboxed plugin with its own version. Install only the ones you need. They share data through your collections, not through each other's storage.

You do not install `@matchsheet/core`. It is the shared library of sport rules and table maths, and each plugin that uses it carries its own copy.

| Plugin | Registry listing | npm package | Capabilities |
|---|---|---|---|
| Sports | MatchSheet Sports (`sports`) | `@matchsheet/sports` | `content:read` |
| Matchday | MatchSheet Matchday (`matchday`) | `@matchsheet/matchday` | `content:read`, `email:send` |
| Roles | MatchSheet Roles (`roles`) | `@matchsheet/roles` | `content:read`, `content:write`, `hooks.content-policy:register`, `users:read` |

None of them declares allowed hosts, so none can make network requests.

:::note[Why Roles asks for content:write]
EmDash runs a plugin's save and publish checks only when it declares `content:write` and `hooks.content-policy:register`. Roles needs those checks to enforce anything, so it declares both. It never creates, edits or deletes content itself. See [Roles: capabilities](/plugins/roles/#capabilities).
:::

## What you need

- An EmDash 1.7 site.
- The plugin sandbox. On Cloudflare that is the Worker Loader sandbox runner, which needs the Workers Paid plan. See EmDash's [plugin sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/) page.
- For Matchday, an email provider configured on the site.

## From the admin (registry)

1. Sign in as an Admin and open **Plugins → Registry**.
2. Search for "MatchSheet" (or "sports").
3. Choose the plugin and select **Install**.
4. Read the consent dialog. It lists exactly the capabilities in the table above. If it lists anything else, stop and report it (see [Security](/project/security/)).
5. Open the plugin's settings. A site created from the club template needs no changes; other sites map their own collection names.

The registry listings appear after the first release, published under the Gridnara account (`gridnara.bsky.social`).

## From npm (sandboxed, in code)

Add the package and list it as a sandboxed plugin in `astro.config.mjs`:

```js
import { d1, sandbox } from "@emdash-cms/cloudflare";
import matchday from "@matchsheet/matchday";
import roles from "@matchsheet/roles";
import sports from "@matchsheet/sports";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

export default defineConfig({
	integrations: [
		emdash({
			database: d1({ binding: "DB" }),
			sandboxed: [sports, matchday, roles],
			sandboxRunner: sandbox(),
		}),
	],
});
```

`sandbox()` needs a `worker_loaders` binding in your Wrangler configuration.

## After installing

- **Sports:** check the `config` route or the settings page for warnings about collection names. See [Sports settings](/sports/settings/).
- **Matchday:** add a Cron Trigger so reminders go out. See [Running matchday](/guides/matchday/).
- **Roles:** create groups **before** giving staff or volunteers access. A signed-in non-admin in no group cannot save anything. See [Giving staff and volunteers access](/guides/roles/).

## Updating

Updates come through the registry like any EmDash plugin. A release that widens a plugin's access (new capabilities, allowed hosts or storage) is a new major version and asks for consent again. See [Upgrading](/guides/upgrading/).
