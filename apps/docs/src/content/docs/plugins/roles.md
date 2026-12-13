---
title: MatchSheet Roles
description: Limit which collections each group of staff or volunteers can save and publish in. Roles does not hide content and does not scope deletes.
---

:::danger[What roles cannot do]
**MatchSheet Roles does not hide content.** EmDash 1.7 has no read hook, so every signed-in user can still see and open every collection their EmDash role allows.

**MatchSheet Roles does not scope deletes.** EmDash's delete hook does not say who is deleting, so the plugin cannot allow a delete for one person and refuse it for another. Deletes follow the user's EmDash role only.

Give scoped staff and volunteers the EmDash **Contributor** or **Author** role, which cannot delete other people's entries. Keep **Editor** and **Admin** for people you trust with the whole site.
:::

## What roles cannot do

Read this before you give anyone access.

| Roles can | Roles cannot |
|---|---|
| Refuse a **save** (create or edit) outside the user's groups | Hide a collection or an entry from anyone |
| Cancel a **publish**, **unpublish** or **schedule** outside the user's groups | Stop a user deleting what their EmDash role lets them delete |
| Apply the same rules in the admin, the REST API, MCP and the visual editor | Restrict EmDash **Admins** (role 50 or above), who are never limited |
| Log internal saves and every refusal in an audit log | Limit which fields inside an entry someone may change |
| | Grant more than the user's EmDash role already allows |

Roles only ever **narrows** what an EmDash role allows. It never widens it.

## What it does

- You create **groups**, for example "Academy" or "News desk". Each group lists the collections its members may **save in** and the collections they may **publish in**.
- You add **members** to groups by their EmDash account. A member of several groups gets the collections of all of them.
- When a non-admin saves outside their groups, EmDash refuses the save with a readable reason, for example:

  > MatchSheet Roles: you cannot save entries in "news". Your groups (Academy) can save in: academy. Ask a site admin if you need access.

- Publishing, unpublishing or scheduling outside the user's groups is cancelled with a reason.
- A signed-in non-admin who is **in no group** cannot save or publish anything. Set up groups first.
- Saves made **without a signed-in user** (seeding, imports, the scheduler, other plugins) pass and are written to the audit log.

## Set up

1. Install MatchSheet Roles from the registry and accept its capabilities.
2. Open **Roles** in the admin sidebar.
3. Add a group: an id such as `academy`, a name such as `Academy`, and comma-separated collection slugs for "save in" and "publish in".
4. Add members: type the person's email address or EmDash user id and pick a group.
5. Give each person the EmDash **Contributor** or **Author** role.

A worked example for a typical club is in [Giving staff and volunteers access](/guides/roles/).

## Capabilities

| Capability | Why |
|---|---|
| `content:read` | Asked for by the spec; implied by `content:write`. |
| `content:write` | EmDash runs a plugin's `content:beforeSave` hook only if the plugin declares it. Roles never creates, edits or deletes content itself. |
| `hooks.content-policy:register` | EmDash runs the `beforePublish`, `beforeUnpublish` and `beforeSchedule` hooks only for plugins that declare it. |
| `users:read` | Look up members by email and show their names on the admin page. |

No network access: `allowedHosts` is empty.

Without `content:write` and `hooks.content-policy:register`, EmDash (1.5.0 to 1.7.1) skips all four hooks and the plugin would enforce nothing. MatchSheet chose enforcement: the install consent dialog shows write access to content, but Roles never creates, edits or deletes content.

## Storage

| Collection | Holds |
|---|---|
| `groups` | One row per group: `id`, `label`, `write`, `publish`, optional `description` |
| `assignments` | One row per membership: `userId`, `groupId` |
| `audit` | Internal saves and publication changes, refused saves and cancelled publication changes, with time, collection, user id, role, source and reason |

The audit log is not pruned automatically.

## Routes

All routes are private: only signed-in users with the `plugins:manage` permission (Admins) can call them. They live under `/_emdash/api/plugins/roles/`.

| Route | Input | Result |
|---|---|---|
| `admin` | Block Kit interaction | The Roles admin page |
| `groups/list` | none | `{ groups }` |
| `groups/save` | `{ id, label, write, publish, description? }` | `{ group, warnings }` |
| `groups/delete` | `{ id }` | `{ deleted, removedAssignments }` |
| `assignments/list` | none | `{ assignments }` |
| `assignments/save` | `{ userId, groupId }` | `{ assignment }` |
| `assignments/delete` | `{ userId, groupId }` | `{ deleted }` |
| `audit/list` | `{ kind?, collection?, limit? }` | `{ entries }`, newest first, up to 100 |
| `check` | `{ userId, collection, action? }` | `{ decision }`, the answer the hooks would give |

`write` and `publish` take arrays or comma-separated text. `action` is `save`, `publish`, `unpublish` or `schedule`.

## How it works

- `content:beforeSave` returns EmDash's sandbox rejection (`code: "SAVE_REJECTED"`, reason up to 500 characters). EmDash answers the save with a `SAVE_REJECTED` error and the reason in `error.details.reason`.
- The publication hooks return `{ cancel: true, reason }`.
- All four hooks keep EmDash's default error policy, `abort`. If the plugin fails, for example because its storage is unavailable, the save fails rather than slipping through.
