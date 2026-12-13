---
title: Giving staff and volunteers access
description: Let a fixtures secretary, a scorer or a news editor change only their own part of the club site.
---

:::danger[What roles cannot do]
MatchSheet Roles controls **saving** and **publishing** only.

- It **does not hide content**. Staff and volunteers can still see and open every collection their EmDash role allows.
- It **does not scope deletes**. Deletes follow the EmDash role alone.
- It **never limits Admins**.

So give scoped staff and volunteers the EmDash **Contributor** or **Author** role, which cannot delete other people's entries. Full details: [MatchSheet Roles](/plugins/roles/#what-roles-cannot-do).
:::

## A typical club

| Person | EmDash role | Roles group | Save in | Publish in |
|---|---|---|---|---|
| Fixtures secretary | Author | `fixtures` | `fixtures_results`, `competitions` | `fixtures_results` |
| Match-day scorer | Contributor | `scorers` | `fixtures_results` | none |
| Academy lead | Author | `academy` | `teams`, `players`, `events` | `events` |
| News editor | Author | `news-desk` | `news`, `pages` | `news` |
| Club secretary | Admin | none needed | everything | everything |

The scorer can enter results but someone in `fixtures` publishes them, so a result is checked before fans are emailed.

## Set it up

1. Open **Roles** in the admin sidebar.
2. Create each group: id, name, and comma-separated collection slugs for "save in" and "publish in".
3. Add each person to their group by email address. A person can be in several groups and gets all their collections.
4. In EmDash's user settings, give each person the role in the table.
5. Sign in as a test user and try to save somewhere outside their group. You should see a message such as:

   > MatchSheet Roles: you cannot save entries in "news". Your groups (Academy) can save in: academy. Ask a site admin if you need access.

## Order matters

Create groups **before** inviting people. A signed-in non-admin who is in no group cannot save or publish anything at all.

## Checking a decision

An Admin can ask the plugin what it would decide, without saving anything:

```http
POST /_emdash/api/plugins/roles/check
{ "userId": "…", "collection": "news", "action": "publish" }
```

## The audit log

Refused saves, cancelled publication changes and saves made without a signed-in user (imports, the scheduler, other plugins) are logged. Read them with `audit/list` or on the Roles admin page. The log is not pruned automatically.
