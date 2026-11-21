# emdash-roles

Collection- and taxonomy-scoped permission groups for [EmDash
CMS](https://emdashcms.com), layered on top of EmDash's five built-in global
roles (Subscriber, Contributor, Author, Editor, Admin). Site operators
define **groups** (e.g. "Academy Lead") mapping to a set of collections, an
optional taxonomy-term filter, and an action ceiling (read / write / publish
/ delete); editors are assigned to one or more groups. Works for any
EmDash site via config -- nothing club-specific lives in this plugin.

Built for [Nondescripts RFC](https://nondies.co.ke) (faction leads --
Academy, Legends, Store -- each scoped to only their own content); designed
to be generic and reusable by any multi-team EmDash site.

**Read "What this plugin cannot do" below before assuming this closes every
privilege-scoping gap on your site.** It is an honest, working implementation
of what a sandboxed plugin can actually enforce today -- which is real, but
narrower than "a full RBAC layer that replaces EmDash's global roles."

## Install

```sh
npm install @fikanova/emdash-roles
```

**`astro.config.mjs`:**

```js
import { d1, sandbox } from "@emdash-cms/cloudflare";
import emdashRoles from "@fikanova/emdash-roles";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

export default defineConfig({
	integrations: [
		emdash({
			database: d1({ binding: "DB" }),
			sandboxed: [emdashRoles],
			sandboxRunner: sandbox(),
		}),
	],
});
```

`sandboxRunner` needs a Cloudflare `worker_loaders` binding in
`wrangler.jsonc` (see the [Cloudflare sandbox runner
docs](https://docs.emdashcms.com/plugins/creating-plugins/your-first-plugin/)).
Without it, sandboxed plugins are skipped at startup -- move `emdashRoles`
into `plugins: []` to run in-process instead.

## What it does

- **Groups** (`packages/emdash-roles/src/policy.ts`'s `RoleGroup`): a name,
  a list of collections, an action ceiling (`read` / `write` / `publish` /
  `delete`), and an optional taxonomy-term filter (e.g. "only entries tagged
  `academy` in the `section` taxonomy").
- **Assignments**: `(userId, groupId)` pairs. A user can belong to multiple
  groups; effective permission is the union across all their groups.
- **Policy engine** (`policy.ts`, pure functions, zero EmDash dependency,
  fully unit-testable): `evaluate()` is the single yes/no decision function
  every enforcement point calls into. Fails closed -- no assignment, no
  matching group, or an out-of-ceiling action all deny by default.
- **Admin page** (Block Kit, `/_emdash/admin/plugins/emdash-roles`): create/
  edit groups, assign users, remove assignments, see the audit log -- all
  from a declarative JSON UI, no plugin JavaScript ships to the browser.

### Action ceiling semantics

Actions are cumulative upward with one asymmetry: `read < write < publish`,
each implying the ones below it, but `delete` is only granted by a ceiling
of exactly `delete` -- a `publish`-ceilinged group can never delete, while a
`delete`-ceilinged group can also read/write/publish. This mirrors
SPEC.md §4.5's implied caution about scoped groups getting delete rights:
deletion is the one action with no undo path for this plugin to audit after
the fact.

### Taxonomy scoping is fail-closed

A group with a `taxonomyFilter` only matches entries that carry at least one
of the configured term ids **in that taxonomy**. An entry with no terms in
that taxonomy at all is out of scope, not in -- so a misconfigured or
untagged entry is denied rather than silently falling through to "no filter,
therefore allowed."

## Routes

All mounted at `/_emdash/api/plugins/emdash-roles/<route>`, admin-session
authenticated (none are `public: true` -- these are operator/automation
surfaces, not fan-facing). **Note on calling these routes yourself**: EmDash
rejects unauthenticated-shaped requests with `CSRF_REJECTED` unless the
request carries an `X-EmDash-Request` header alongside the session cookie
(confirmed during this plugin's own verification, not documented in the
route-context reference at time of writing) -- see EmDash's own
`plugin-utils.mjs`/its fetch wrapper for the canonical client-side pattern,
or add the header manually from `curl`/scripts.

| Route | Purpose |
| --- | --- |
| `check` | `{ userId, collection, action, termIds? }` → `{ allowed, grantedBy?, reason? }`. Lets other plugins/site code ask the same policy question this plugin enforces internally, without duplicating the engine. |
| `groups-list` | List all groups. |
| `groups-save` | Create/update a group. Returns `warnings` from `lintGroup()` (e.g. "taxonomy filter has zero term ids -- this group will match nothing"). |
| `groups-delete` | Delete a group; cascades to remove any assignments pointing at it. |
| `assignments-list` | List all `(userId, groupId)` assignments. |
| `assignments-set` | Assign a user to a group (rejects if the group doesn't exist). |
| `assignments-remove` | Remove one assignment. |
| `audit` | Read the audit log (`{ userId?, collection?, limit? }`) -- every enforcement decision this plugin's hooks made, allow and deny alike. |
| `admin` | Block Kit admin page: group table + create form, assignment table + assign form, enforcement-boundary banner. |

Routes return plain JSON payloads rather than `Response` objects, following
the same convention established in `@fikanova/emdash-sports` -- a `Response`
is not structured-cloneable across the sandbox's Worker Loader RPC boundary
in this environment.

## Hooks

### `content:beforeSave` / `content:beforeDelete`

Best-effort enforcement: resolves the acting user id from the hook event
(see `resolveActorId()` in `src/plugin.ts` -- EmDash's published hook
reference does not document an actor/user field on these events, so this
reads defensively across a few plausible shapes and treats "cannot resolve"
as **fail-open**, not fail-closed, logging a loud warning instead of
blocking every save site-wide). If the actor has **zero** `emdash-roles`
assignments at all, the hook does not gate them -- this plugin only ever
enforces its scoping on users who hold a group assignment; a global Admin
who was never assigned a group is left entirely to EmDash's own role check
(which already ran, upstream of this hook, before the save request reached
this plugin at all).

`errorPolicy: "continue"` on `beforeSave` for the same reason
`emdash-sports` uses it: a broken policy check must never brick content
saves for every other collection/plugin on the site. `beforeDelete` cancels
the delete (`return false`) on a genuine deny rather than continuing, since
"continue" on a *deny* decision would silently defeat the whole point of
the check.

Every decision (allow or deny) writes an audit row (`ctx.storage.audit`),
readable via the `audit` route.

## What this plugin cannot do

Read this before treating `emdash-roles` as a complete replacement for
per-collection access control. During M4 build research (July 2026) against
EmDash's own documentation (hooks reference, capabilities reference, REST
API reference, and the admin-panel/architecture internals page), the
following was confirmed, not assumed:

- **EmDash's core admin UI, REST API, and MCP server are gated only by the
  five built-in global roles** (Subscriber/Contributor/Author/Editor/Admin
  -- role is a plain integer, e.g. 50 for Admin). The admin's manifest
  endpoint (`GET /_emdash/api/manifest`) filters collections/plugins/
  taxonomies by that global role; there is no plugin hook or extension
  point in that dispatch path for a plugin to intercept, override, or
  further restrict what a signed-in Editor/Author can reach.
- **`content:beforeSave` / `content:beforeDelete` hook events do not carry
  an actor/user field** in EmDash's published hook reference. This plugin
  resolves one defensively where possible (see `resolveActorId()`), but
  cannot assume it will always succeed, and documents the fail-open choice
  above rather than pretending otherwise.
- **A sandboxed plugin's capability grants (`content:read`, `users:read`,
  etc.) and its own routes are real, enforced boundaries** -- but the
  `content:beforeSave`/`beforeDelete` hooks this plugin uses for
  site-content enforcement are advisory, not a gate EmDash's core dispatch
  is required to honour. A hook can only *cancel* the operation it observes
  (throw, or return `false`) -- it never controls whether EmDash's own
  global-role check already decided to let the request through in the first
  place, and its actor-resolution depends on the hook event carrying a
  usable field that the published reference doesn't guarantee. **This
  plugin cannot lower what an EmDash global role already grants**, and in
  an environment where the hook doesn't fire at all (see "Known
  limitations" below), it adds no enforcement beyond its own routes. It can
  only add real scoping on top for users who are deliberately kept at a
  narrow global role and whose tools call through this plugin's `check`
  route or its own admin surface.

### The recommended operating model, given that boundary

Pair this plugin with EmDash's own global roles rather than trying to
replace them:

1. Give faction leads (Academy Lead, Legends Editor, Store Manager, etc.)
   the **narrowest matching EmDash global role** -- typically `Author`
   (own content, no publishing) or `Contributor` (own content, no
   publishing at all) -- never `Editor`/`Admin`.
2. Use `emdash-roles` groups to express and enforce the *finer* scoping
   EmDash's global roles don't have a concept of: which collections, and
   which taxonomy-tagged subset of those collections, each person's
   day-to-day tools (this plugin's own admin page, any automation built on
   the `check` route, future MCP-adjacent tooling) should show or allow.
3. Treat the audit log (`audit` route) as a detection/accountability
   mechanism, not a prevention mechanism, for anything outside this
   plugin's own enforcement surface.

This is a real, useful, and honestly-scoped security layer -- it is not,
and cannot currently be, a full replacement for "EmDash needs native
per-collection RBAC," which would require a change to EmDash core itself
(an authorization hook in the content-mutation dispatch path, or actor
context on hook events) rather than anything achievable from a sandboxed
plugin. Flagging that gap upstream to the EmDash maintainers is a
reasonable next step for whoever picks this plugin up next.

## Known limitations (as of 2026-07-19, this dev environment)

Verified against this plugin's own dev environment (EmDash 0.16.1, local
Astro dev server, Cloudflare Workers dev runtime via Miniflare) -- the same
family of gap already logged for `@fikanova/emdash-sports` and in this
site's own `BUILD_LOG.md` (schema mutation, menu mutation, and now
`content:beforeSave`/`content:beforeDelete` all fail to fire/behave as
documented, matching a `require is not defined` Workers dev-isolate
incompatibility):

- `content:beforeSave` and `content:beforeDelete` did **not** fire on
  CLI-driven `content update`/`content create`/`content delete` against a
  real collection (`squads`, `galleries`) in this dev environment --
  reproduced directly: no hook-fire log line, and the plugin's own audit
  table stayed empty across an update and a create+delete cycle that should
  have triggered it. This is expected to work correctly on a real
  Cloudflare Workers deployment; re-verify there before relying on it.
- **What does work, hand-verified live against this dev server**: every
  route (`groups-list`, `groups-save`, `groups-delete`, `assignments-list`,
  `assignments-set`, `assignments-remove`, `check`, `audit`, `admin`),
  called authenticated (dev-bypass session cookie) with a POST body and the
  `X-EmDash-Request` header. The full deny-path/allow-path matrix was
  exercised this way: an academy-scoped user was correctly denied write
  access to a Legends-tagged entry (cross-scope), correctly denied delete
  (above its `publish` ceiling), and correctly allowed write/publish within
  its own scope; an unassigned user was denied outright. All matched the
  unit-tested `policy.ts` behaviour exactly.
- All 23 `policy.test.ts` unit tests pass (`npm test` / `npx tsx --test
  src/*.test.ts`), covering every deny path called out in
  BUILD_PLAN.md M4 item 3: out-of-scope collection, cross-scope taxonomy
  term, action above ceiling (including the delete asymmetry), a
  privilege-escalation attempt (an unassigned group id supplied for an
  otherwise-real user), and the multi-group union case.

## Licence

MIT
