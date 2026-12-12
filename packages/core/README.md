# @matchsheet/core

Shared, pure TypeScript for [MatchSheet](https://github.com/FIKANOVA/emdash-sports):
match events, sport packs (rugby union 15s, rugby sevens, football), score
derivation, league tables with tie-breakers and pools-to-knockout seeding.

No imports from EmDash, Astro or Cloudflare, and no runtime dependencies, so it
runs anywhere modern JavaScript does.

```sh
npm install @matchsheet/core
```

```ts
import { getPack, computeTable } from "@matchsheet/core";
```

The full reference is in [API.md](API.md). MIT licensed.
