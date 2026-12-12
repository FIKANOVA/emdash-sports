# Security

## Reporting a vulnerability

Email **security@fikanova.com**. Please do not open a public issue for a
security problem.

Include what you found, the plugin and version, and steps to reproduce. We will
acknowledge your report and tell you when a fix is released. Please give us a
reasonable time to fix it before disclosing it.

## What each plugin may do

| Plugin | Capabilities | Network access |
|---|---|---|
| Sports | `content:read` | None |
| Matchday | `content:read`, `email:send` | None |
| Roles | `content:read`, `content:write`, `hooks.content-policy:register`, `users:read` | None |

If EmDash's consent dialog for a MatchSheet plugin lists anything beyond this
table, do not install it, and report it to the address above.

Roles does not hide content and does not scope deletes: EmDash 1.5 has no read
hook, and its delete hook does not say who is deleting.

## Supply chain

Releases are published by Gridnara (Atmosphere account `gridnara.bsky.social`),
Fikanova's templates and plugins brand, from a clean `main` that passed CI. Check the
publisher before installing. See [RELEASING.md](RELEASING.md).
