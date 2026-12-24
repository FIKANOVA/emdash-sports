# Agent instructions

Before editing this plugin, read `skills/creating-plugins/SKILL.md` completely. That file is vendored scaffold from the plugin CLI: leave its wording (including American spellings) as upstream ships it. Codex discovers the same directory through `.agents/skills`; Claude discovers it through `.claude/skills` and reads these instructions through `.claude/CLAUDE.md`.
Keep `emdash-plugin.jsonc` aligned with the runtime implementation, declare every capability and host the plugin uses, and run the generated validation, typecheck, test, and build scripts after changes.

## MatchSheet Matchday: rules you must keep

- **Only confirmed addresses are mailed.** `emailSubscribersForTopic` in `src/fans.ts` returns fans with `verifiedAt` set and nobody else. Every reminder, result and news email goes through it. The confirmation email itself is the only message an unconfirmed address may receive. Tests in `tests/unit/reminders.test.ts` and `tests/plugin/matchday.test.ts` cover this (SPEC MS-15); do not weaken them.
- **No collection name or topic id outside `src/settings.ts`** (SPEC M3, M6, MS-10). Read them from `readSettings(ctx.settings)`. `tests/unit/build.test.ts` greps the sources and the built bundle and fails on a hard-coded name. Keep `DEFAULT_SETTINGS` and `admin.settingsSchema` defaults identical; the same test checks that.
- **Codes travel only by email.** No public route may return a double opt-in, account-access or unsubscribe code. `subscribe`, `unsubscribe` (email mode) and `account/request-link` give the same answer for every address (`subscribe` may say the provider refused the email, because it mails every address). Subscriptions are only added by `verify` (with the emailed code) or `account/update` (with an account-access code).
- **Every bulk email carries an unsubscribe code** from `emailFooter` in `src/reminders.ts`. Unsubscribe codes are signed (`src/unsubscribe.ts`) and may only remove subscriptions.
- **Capabilities stay exactly `["content:read", "email:send"]`, with `allowedHosts: []`** (SPEC MS-12). Web push sending would need `network:request` and push-service hosts: that widens access, so it is a new major version and a founder decision (SPEC M8).
- **Each message goes out once** per fan and entry. All bulk email goes through `DeliveryRun` in `src/deliver.ts`, which claims a `reminder_sends` row (unique `sendKey`) for each attempt before sending, and repeats an attempt only when the provider refused it (SPEC MS-30). Keep the sweep safe to run as often as the host likes.
- `consent_log` is append-only. Only `src/consent.ts` writes it, and only with new rows.
- Public routes face the internet. Validate every field in `src/input.ts`; never reveal whether an address is subscribed.
- Do not log email addresses, codes or tokens.
- No Node built-ins and no schema libraries in plugin code: the bundle must stay within the registry limits (`pnpm bundle:check`).
- Fixture field names follow MatchSheet Sports (`packages/sports/src/fixtures.ts`). Change both together.
- Use fictional clubs, people and `example.test` addresses in tests, docs and examples.
- British English in comments, docs and email copy.

- **A hook or route may make at most 30 calls out of the sandbox** on Cloudflare (EmDash's limit; every storage, KV, settings, content, email, cron and log call is one). Local development does not enforce it, so test new code with `limited()` or `fullSweep()` from `tests/unit/helpers.ts`. Read and write in bulk, and count with `src/budget.ts`.

## Checks

```sh
pnpm --filter @matchsheet/matchday typecheck
pnpm --filter @matchsheet/matchday test
pnpm --filter @matchsheet/matchday validate
pnpm --filter @matchsheet/matchday build
pnpm --filter @matchsheet/matchday bundle:check
```
