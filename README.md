# emdash-matchday

Fan-communications layer for [EmDash CMS](https://emdashcms.com) sports/club
sites: an email-keyed fan identity, a topic × channel preference centre with
double opt-in and a consent log (Kenya DPA 2019-shaped, generically useful
anywhere), match/event reminders, and publish-hook news fan-out.

Built for [Nondescripts RFC](https://nondies.co.ke); designed to be generic
and reusable by any EmDash-powered site. Pairs with `@fikanova/emdash-sports`
for fixture data when present but does not require it, and joins to a
commerce plugin's customer records by **email address** rather than shared
storage — see "Why email-joined, not storage-shared" below.

## Install

```sh
npm install @fikanova/emdash-matchday
```

**`astro.config.mjs`:**

```js
import matchday from "@fikanova/emdash-matchday";
import { sandbox } from "@emdash-cms/cloudflare";

emdash({
  sandboxed: [matchday],
  sandboxRunner: sandbox(),
});
```

## Why email-joined, not storage-shared

`PluginContext.storage` is scoped to the declaring plugin — one plugin
cannot read or write another plugin's storage collections, and EmDash's
fixed hook set has no generic cross-plugin domain event. A fan-comms plugin
that needed to read a commerce plugin's `customers` table directly could
never actually be standalone. This plugin sidesteps that: its own `fans`
collection is keyed by email, exactly like most commerce plugins' customer
records — the two systems are joined at read time by matching email
addresses, never by a shared row or direct storage access. "Upgrades a
lightweight fan record on first purchase" means exactly that: nothing to
merge, the same email already exists in both places.

## Cron on Cloudflare Workers

The pinned `@emdash-cms/cloudflare` release this was built against does not
export a `scheduled()` handler, so `ctx.cron.schedule()` fires in local dev
(the in-process scheduler) but not on deployed Workers. The `cron-trigger`
route is the production workaround: a Cloudflare Cron Trigger's `scheduled()`
export in the host site's `src/worker.ts` calls this route on a schedule,
authenticated by a shared secret (`settings:matchdayCronSecret`). See the
host site's `docs/MANUAL_STEPS.md` for the exact wiring.

## What this plugin cannot do

- No SMS channel (email + web push only, per spec).
- Web push sends are unencrypted-payload "wake and show a generic
  notification" pushes, not per-message encrypted content — simpler and
  broadly supported, but a push can't carry rich per-event copy the way
  email can. Full RFC 8291 payload encryption is a follow-up.
- Does not send DashCommerce receipts/ticket QRs/order confirmations —
  those remain in the commerce plugin's own transactional-email code,
  deliberately kept separate from marketing sends (SPEC.md §7).
