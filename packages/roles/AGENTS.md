# Agent instructions

Before editing this plugin, read `skills/creating-plugins/SKILL.md` completely. Codex discovers the same directory through `.agents/skills`; Claude discovers it through `.claude/skills` and reads these instructions through `.claude/CLAUDE.md`.
Keep `emdash-plugin.jsonc` aligned with the runtime implementation, declare every capability and host the plugin uses, and run the generated validation, typecheck, test, and build scripts after changes.

## MatchSheet Roles: limits you must keep stating

- This plugin **does not hide content**. EmDash 1.7 has no read hook.
- This plugin **does not scope deletes**. `content:beforeDelete` carries no actor, so it cannot tell who is deleting. Do not add a `beforeDelete` hook that pretends otherwise.
- Recommend that scoped users hold the EmDash **Contributor** or **Author** role, which cannot delete other people's entries.
- Keep these three points in the first section of `README.md` and in the admin page banner.

## Rules for changes

- Policy lives in `src/policy.ts` as pure functions with no EmDash imports. Change rules there and cover every allow and deny path in `tests/policy.test.ts`.
- `content:beforeSave` rejects by returning a `SandboxHookErrorEnvelope` (`SAVE_REJECTED`, reason 1 to 500 code points, no control characters). Publication hooks return `{ cancel: true, reason }`. Use `clampReason()` for every reason.
- Keep `errorPolicy: "abort"` on all four hooks. With `"continue"`, EmDash logs a rejection and lets the save through.
- EmDash 1.7 silently skips `content:beforeSave` without `content:write` and the publication hooks without `hooks.content-policy:register`. Removing either capability disables enforcement; `tests/plugin.test.ts` will fail.
- Admins (role 50 or above) are unrestricted. Saves with no actor pass and are written to the `audit` collection.
- On Cloudflare a hook or route may make at most 30 calls out of the sandbox (storage, users, log). Local development does not enforce it: read in pages, and cover new page code in `tests/admin.test.ts`.
- Use fictional names only in tests, docs and examples.
- British English in comments, docs and admin copy.
