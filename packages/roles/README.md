# MatchSheet Roles

## Read this first: what it does not do

MatchSheet Roles limits **who can save and publish in which collections**. It does not do anything else.

- **It does not hide content.** EmDash 1.7 has no read hook, so every signed-in editor can still see and open every collection their EmDash role allows. Someone in the "academy" group can read the news collection; they just cannot save or publish there.
- **It does not scope deletes.** EmDash's `content:beforeDelete` hook does not say who is deleting, so the plugin cannot allow a delete for one person and refuse it for another. Deletes follow the user's EmDash role only.
- **So give scoped staff and volunteers the Contributor or Author role.** Those EmDash roles cannot delete other people's entries. Keep Editor and Admin for people you trust with the whole site.

EmDash Admins (role 50 or above) are never restricted by this plugin.

## What it does

- You create **groups**, for example "Academy" or "News desk". Each group lists the collections its members may **save in** (create and edit) and the collections they may **publish in** (publish, unpublish and schedule).
- You add **members** to groups by their EmDash account. A member of several groups gets all of their collections.
- When a non-admin saves an entry outside their groups, EmDash refuses the save and shows a reason, for example: *MatchSheet Roles: you cannot save entries in "news". Your groups (Academy) can save in: academy. Ask a site admin if you need access.*
- When a non-admin publishes, unpublishes or schedules outside their groups, EmDash cancels the action with a reason.
- This applies to every way of saving: the admin, the REST API, MCP and the visual editor.
- A signed-in non-admin who is **in no group** cannot save or publish anything. Set up groups before you give staff or volunteers access.
- Saves and publication changes made **without a signed-in user** (seeding, imports, the scheduler, other plugins) pass, and are written to the plugin's audit log. Rejected saves and cancelled publication changes are logged too.

## Set up

1. Install the plugin from the registry (Admin, then Plugins, then Registry) and accept its capabilities.
2. Open **Roles** in the admin sidebar.
3. Add a group: an ID such as `academy`, a name such as `Academy`, and comma-separated collection slugs for "save in" and "publish in".
4. Add members: type the person's email address (or EmDash user ID) and pick a group.
5. Give each person the EmDash **Contributor** or **Author** role.

## Capabilities

| Capability | Why |
| --- | --- |
| `content:read` | Declared by the spec; implied by `content:write`. |
| `content:write` | EmDash only runs a plugin's `content:beforeSave` hook if the plugin declares it. The plugin never creates, edits or deletes content itself. |
| `hooks.content-policy:register` | EmDash only runs `content:beforePublish`, `beforeUnpublish` and `beforeSchedule` hooks for plugins that declare it. |
| `users:read` | Look up members by email and show their names on the admin page. |

No network access: `allowedHosts` is empty.

> SPEC MS-12 asks for `content:read` and `users:read` only. With only those two, EmDash (1.5.0 to 1.7.1) skips all four hooks at start-up (`[hooks] Plugin "roles" declares content:beforeSave hook without content:write capability — skipping`) and the plugin enforces nothing. The two extra capabilities are needed until that criterion is changed or EmDash changes.

## Storage

| Collection | Holds |
| --- | --- |
| `groups` | One row per group: `id`, `label`, `write`, `publish`, optional `description`. |
| `assignments` | One row per membership: `userId`, `groupId`. |
| `audit` | Internal saves and publication changes, rejected saves and cancelled publication changes, with time, collection, user ID, role, source and reason. |

The audit log is not pruned automatically.

## Routes

All routes are private: EmDash only lets signed-in users with the `plugins:manage` permission (Admins) call them. They live under `/_emdash/api/plugins/roles/`.

| Route | Input | Result |
| --- | --- | --- |
| `admin` | Block Kit interaction | The Roles admin page. |
| `groups/list` | none | `{ groups }` |
| `groups/save` | `{ id, label, write, publish, description? }` (lists as arrays or comma-separated text) | `{ group, warnings }` |
| `groups/delete` | `{ id }` | `{ deleted, removedAssignments }` (memberships of the group are removed too) |
| `assignments/list` | none | `{ assignments }` |
| `assignments/save` | `{ userId, groupId }` | `{ assignment }` |
| `assignments/delete` | `{ userId, groupId }` | `{ deleted }` |
| `audit/list` | `{ kind?, collection?, limit? }` | `{ entries }`, newest first, up to 100 |
| `check` | `{ userId, collection, action? }` where action is `save`, `publish`, `unpublish` or `schedule` | `{ decision }`, the same answer the hooks would give |

## How it works

- `content:beforeSave` returns EmDash's sandbox rejection envelope (`code: "SAVE_REJECTED"`, reason of up to 500 characters). EmDash answers the save with a `SAVE_REJECTED` error and the reason in `error.details.reason`.
- `content:beforePublish`, `beforeUnpublish` and `beforeSchedule` return `{ cancel: true, reason }`.
- All four hooks keep EmDash's default error policy, `abort`. If the plugin fails (for example, its storage is unavailable), the save or publication change fails rather than slipping through.
- The rules live in `src/policy.ts` as pure functions, unit-tested in `tests/policy.test.ts`. `tests/plugin.test.ts` runs real EmDash content actions through the production sandbox runner.

## Develop

```sh
pnpm --filter @matchsheet/roles validate
pnpm --filter @matchsheet/roles typecheck
pnpm --filter @matchsheet/roles test
pnpm --filter @matchsheet/roles build
pnpm --filter @matchsheet/roles bundle:check
```

Bump the version in `package.json` whenever `capabilities`, `allowedHosts` or `storage` change. Sites consented to the old trust contract.

## Licence

MIT
