---
title: Security
description: How to report a vulnerability in MatchSheet, and what each plugin is and is not allowed to do.
---

## Reporting a vulnerability

Email **security@fikanova.com**. Please do not open a public issue for a security problem.

Include what you found, the plugin and version, and steps to reproduce. We will acknowledge your report and tell you when a fix is released. Please give us a reasonable time to fix the problem before disclosing it.

## What each plugin may do

MatchSheet plugins run in EmDash's plugin sandbox. Each one can only do what its declared capabilities allow, and the EmDash admin shows those capabilities in the consent dialog before installing.

| Plugin | Capabilities | Network access |
|---|---|---|
| Sports | `content:read` | None |
| Matchday | `content:read`, `email:send` | None |
| Roles | `content:read`, `content:write`, `hooks.content-policy:register`, `users:read` | None |

If the consent dialog for a MatchSheet plugin lists anything beyond this table, do not install it and report it to the address above. Roles' `content:write` is needed only so EmDash runs its save hook; see [Roles: capabilities](/plugins/roles/#capabilities).

## Supply chain

- Releases are published under the Gridnara Atmosphere account (`gridnara.bsky.social`), Fikanova's templates and plugins brand, from a clean `main` that passed CI. Install only plugins from that publisher.
- `main` and release tags are protected, with required reviews and CI.
- Two-factor authentication is on for the GitHub organisation and the publishing account.
- A change to a plugin's capabilities, allowed hosts or storage is always a new version, and a major one when access widens, so EmDash asks for consent again.

## Limits to know about

- **Roles does not hide content or scope deletes.** EmDash 1.7 has no read hook, and its delete hook does not say who is deleting. See [What roles cannot do](/plugins/roles/#what-roles-cannot-do).
- **Matchday stores fans' email addresses** in its own plugin storage, with an append-only consent log. Addresses are kept out of logs.
- **Matchday's `cron-trigger` route** is public but needs the secret saved in `cronSecret`. Use at least 16 random characters and keep it out of client-side code.

## Data in the repository

The repository, docs and demo use fictional clubs, players and people only. If you find real personal data anywhere, report it to the address above.
