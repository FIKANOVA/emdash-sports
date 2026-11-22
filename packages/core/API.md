# @matchsheet/core API reference

Shared, pure TypeScript for the MatchSheet plugins (SPEC M2, M4). No imports
from `emdash`, `astro` or `cloudflare:*` (MS-5, enforced by
`tests/purity.test.ts`). Everything below is exported from
`@matchsheet/core` (`src/index.ts`). The package is bundled into each plugin
at build time; it has no runtime dependencies.

Contents: [Match model](#match-model) · [Sport-pack contract](#sport-pack-contract) ·
[Built-in packs](#built-in-packs) · [Score derivation](#score-derivation) ·
[Tables](#tables) · [Seeding](#seeding) · [Validation](#validation) ·
[Migrating from packages/sports](#migrating-from-packagessports)

## Match model

```ts
type Side = "home" | "away";

interface MatchEvent {
  type: string;               // event type id from the sport pack, e.g. "try", "goal"
  team: Side;                 // side credited (own goal: the side that benefits)
  playerRef?: string | null;  // player entry id, when known
  playerName?: string | null; // free text when there is no player entry
  minute?: number | null;
  period?: number | null;     // 1-based
}

interface TeamRef { id: string; name: string; slug?: string | null; logo?: string | null }

type MatchStatus = "upcoming" | "live" | "ft" | "cancelled";
interface Scoreline { home: number; away: number }
type EventCounts = Record<string, number>;   // e.g. { try: 4 }

interface Match {
  id: string;
  competition: string;
  season?: string | null;
  group?: string | null;      // pool or group
  status: MatchStatus;
  home: TeamRef | null;
  away: TeamRef | null;
  events?: MatchEvent[] | null;
  score?: Scoreline | null;   // final score entered directly
  counts?: { home?: EventCounts | null; away?: EventCounts | null } | null;
}
```

Rules for a match's result:

1. Only `status: "ft"` matches with both `home` and `away` set count in a table.
2. **Score.** If `score` is set it is authoritative. Otherwise, if `events`
   is non-empty, the score is derived from the events with the pack's event
   points. Otherwise the match has no result and is skipped.
   (A direct score wins because event lists are often partial, for example
   only try scorers recorded.)
3. **Event counts** (read by bonus rules and `eventCount` tie-breakers): from
   `events` when the list is non-empty; else from `counts[side]` (for sites
   that record only totals, such as a `home_tries` field); else empty.
4. A side with neither events nor recorded counts has `hasEventData: false`.
   Bonus rules with `needsEvents: true` award 0 for it (M4, MS-9). Score-only
   rules (losing bonus) still apply.

```ts
type Outcome = "win" | "draw" | "loss";

interface SideSummary {
  team: TeamRef;
  score: number;
  counts: EventCounts;
  hasEventData: boolean;
  outcome: Outcome;
}

interface MatchSummary {
  match: Match;
  home: SideSummary;
  away: SideSummary;
  scoreSource: "score" | "events";
}

interface StandingRow {
  team: TeamRef;
  played: number; won: number; drawn: number; lost: number;
  pointsFor: number;       // points (rugby) or goals (football) scored
  pointsAgainst: number;
  pointsDiff: number;      // pointsFor - pointsAgainst
  bonus: number;           // bonus table points (0 when the scheme has none)
  points: number;          // table points, INCLUDING bonus
  counts: EventCounts;     // event counts summed over matches, e.g. { try: 23 }
  isOverride?: boolean;    // true when set by an editor override
}

type OverrideRowData = Omit<StandingRow, "team" | "isOverride" | "counts"> & { counts?: EventCounts };

interface StandingsOverride {
  teamId: string;
  teamName?: string | null; // used only when the team has no computed row; defaults to teamId
  competition: string;
  season?: string | null;
  group?: string | null;
  row: OverrideRowData;     // full replacement row
}

interface TableSlice { competition?: string; season?: string | null; group?: string | null }
```

`StandingsOverride` is the old `packages/sports` override shape plus optional
`teamName` and `row.counts`, so stored overrides load unchanged (SPEC open
question 8).

## Sport-pack contract

```ts
interface EventTypeDef { id: string; label: string; points: number } // points 0 for cards etc.
interface PeriodsDef { count: number; minutes: number; label: string } // e.g. 2 x 40, "Half"

interface BonusContext {
  side: Side;
  own: SideSummary;
  opponent: SideSummary;
  outcome: Outcome;     // own.outcome
}

interface BonusRule {
  id: string;
  label: string;
  needsEvents: boolean;               // true if it reads counts; skipped (0) without event data
  award(ctx: BonusContext): number;   // pure; non-negative integer
}

interface PointsScheme {
  id: string;           // stored in settings
  label: string;
  win: number; draw: number; loss: number;
  bonusRules: BonusRule[];            // [] for none
}

type TieBreaker =
  | { kind: "points" }       // table points, higher first
  | { kind: "difference" }   // pointsDiff, higher first
  | { kind: "scored" }       // pointsFor, higher first
  | { kind: "wins" }         // won, higher first
  | { kind: "eventCount"; eventType: string } // e.g. tries, higher first
  | { kind: "headToHead" }   // points (result + bonus) in matches among the tied teams only
  | { kind: "name" };        // team name A-Z (localeCompare)

type StandingField = "played" | "won" | "drawn" | "lost" | "pointsFor"
  | "pointsAgainst" | "pointsDiff" | "bonus" | "points";

type TableColumn =
  | { field: StandingField; abbr: string; label: string }
  | { eventCount: string; abbr: string; label: string }; // e.g. a "Tries" column

interface SportPack {
  id: string;                 // stored in settings, e.g. "rugby-union-15s"
  label: string;
  eventTypes: EventTypeDef[];
  periods: PeriodsDef;
  pointsSchemes: PointsScheme[];
  defaultSchemeId: string;
  tieBreakers: TieBreaker[];  // ordered
  columns: TableColumn[];     // display order
}

function countOf(counts: EventCounts, eventType: string): number; // missing -> 0
```

Bonus-rule builders:

```ts
function eventCountBonus(opts: {
  id: string; label: string; eventType: string; threshold: number; points: number;
}): BonusRule;   // needsEvents: true; awards when count >= threshold, win or lose

function losingMarginBonus(opts: {
  id: string; label: string; margin: number; points: number;
}): BonusRule;   // needsEvents: false; awards to a loser beaten by 1..margin
```

## Built-in packs

| Pack id | Export | Event types (points) | Periods | Schemes | Tie-breakers | Columns |
|---|---|---|---|---|---|---|
| `rugby-union-15s` | `rugbyUnion15s` | try 5, conversion 2, penalty 3, drop_goal 3, penalty_try 7, yellow_card 0, red_card 0 | 2 x 40 | `rugby-union-15s-league` (`RUGBY_UNION_15S_LEAGUE`): 4/2/0, `try-bonus` (4+ tries: +1), `losing-bonus` (lose by 7 or fewer: +1) | points, difference, scored, name | P W D L PF PA PD B Pts |
| `rugby-sevens` | `rugbySevens` | same as 15s | 2 x 7 | `rugby-sevens-tournament` (`RUGBY_SEVENS_TOURNAMENT`): 3/2/1, no bonus | points, difference, scored, name | P W D L PF PA PD B Pts |
| `football` | `football` | goal 1, penalty_goal 1, own_goal 1, yellow_card 0, red_card 0 | 2 x 45 | `football-league` (`FOOTBALL_LEAGUE`): 3/1/0, no bonus | points, difference, scored, name | P W D L GF GA GD Pts |

Also exported: `RUGBY_TRY_BONUS`, `RUGBY_LOSING_BONUS`,
`RUGBY_UNION_EVENT_TYPES`, `RUGBY_UNION_TIE_BREAKERS`, `RUGBY_UNION_COLUMNS`.

- The rugby scheme ids and event ids are the old `packages/sports` ids, so
  stored `points_scheme` settings and event data keep working.
- The rugby tie-breakers are today's order (points, points difference,
  points scored, name), not the "tries, head to head" order sketched in the
  SPEC M2 table, because MS-7 requires identical tables. A competition that
  wants tries or head to head passes `tieBreakers` to `computeTable`.

```ts
const BUILT_IN_PACKS: Readonly<Record<string, SportPack>>; // keyed by pack id

function getPack(id: string, packs?: Readonly<Record<string, SportPack>>): SportPack | undefined;

// Find a scheme by id across packs; for sites that stored only a scheme id.
function findScheme(schemeId: string, packs?: Readonly<Record<string, SportPack>>):
  { pack: SportPack; scheme: PointsScheme } | undefined;
```

## Score derivation

```ts
function eventPoints(pack: SportPack, type: string): number;   // unknown type -> 0
function deriveScore(pack: SportPack, events: readonly MatchEvent[] | null | undefined): Scoreline;
function tallyEvents(events: readonly MatchEvent[] | null | undefined): Record<Side, EventCounts>;
function unknownEvents(pack: SportPack, events: readonly MatchEvent[] | null | undefined): MatchEvent[];

// Result of a match, or null when it has neither score nor events (rule 2 above).
function resolveScore(pack: SportPack, match: Pick<Match, "score" | "events">):
  { score: Scoreline; source: "score" | "events" } | null;

// null unless status "ft", both teams set, and a result exists.
function summariseMatch(pack: SportPack, match: Match): MatchSummary | null;

function resultPoints(scheme: PointsScheme, outcome: Outcome): number; // before bonus
function bonusPoints(scheme: PointsScheme, summary: MatchSummary, side: Side): number;
```

## Tables

```ts
interface ComputeTableOptions {
  scheme?: PointsScheme | string;          // object or pack scheme id; default pack.defaultSchemeId
  overrides?: readonly StandingsOverride[]; // caller selects the slice's overrides
  tieBreakers?: readonly TieBreaker[];      // replaces pack.tieBreakers
}

function computeTable(pack: SportPack, matches: readonly Match[], options?: ComputeTableOptions): StandingRow[];
```

- Pass the matches for one slice; `computeTable` does not filter by
  competition, season or group. Use `inSlice` to filter.
- Overrides replace the whole computed row for `teamId` (`isOverride: true`)
  and keep the computed team ref when there is one. An override for a team
  with no matches adds a row named `teamName ?? teamId`. Override rows are
  ranked with the rest.
- Ranking: each tie-breaker separates only rows still level on all earlier
  ones; rows level on everything keep insertion order (first appearance in
  `matches`, then new override teams).

```ts
function resolveScheme(pack: SportPack, scheme?: PointsScheme | string): PointsScheme; // throws on unknown id
function inSlice(item: { competition: string; season?: string | null; group?: string | null }, slice: TableSlice): boolean;
// undefined slice field = any; null season/group matches only null or missing.

interface RankContext { scheme: PointsScheme; summaries: readonly MatchSummary[] }
function rankRows(rows: readonly StandingRow[], tieBreakers: readonly TieBreaker[], ctx?: RankContext): StandingRow[];
// Without ctx, headToHead cannot separate rows.
function headToHeadPoints(teamIds: ReadonlySet<string>, ctx: RankContext): Map<string, number>;
```

## Seeding

```ts
interface PoolResult { poolId: string; rows: readonly StandingRow[] } // ranked rows
interface KnockoutSeed { rank: number; team: TeamRef; poolId: string; poolPosition: number }

const DEFAULT_SEEDING_TIE_BREAKERS: readonly TieBreaker[]; // points, difference, scored

function seedKnockoutFromPools(pools: readonly PoolResult[], tieBreakers?: readonly TieBreaker[]): KnockoutSeed[];
function pairBracket<T>(seeds: readonly T[]): Array<[T, T]>;
```

- Seeding puts every pool winner first, then every runner-up, and so on.
  Within a finishing position, teams are ranked by `tieBreakers` (head to
  head is ignored across pools); teams level on everything keep pool order.
  Same behaviour as the old function with the default tie-breakers.
- `pairBracket` pairs first v last inward (1v8, 2v7, ...). With an odd count
  the middle seed is left unpaired (a bye) for the caller to handle.

## Validation

```ts
function validatePack(pack: SportPack): string[]; // [] when valid
```

Checks: id format (lower case, digits, `-`, `_`), non-empty label,
at least one event type, unique event ids, whole non-negative event points,
periods count >= 1 and minutes > 0, at least one scheme, unique scheme ids,
default scheme exists, finite win/draw/loss, unique bonus-rule ids per
scheme, at least one tie-breaker, `eventCount` tie-breakers and columns name
known event types, at least one column. Every built-in pack returns `[]`.

## Migrating from packages/sports

| Old (`packages/sports/src`) | New |
|---|---|
| `ScoringEvent { type, playerId, playerName, minute }` | `MatchEvent { type, team, playerRef, playerName, minute, period }` |
| `SCORING_EVENT_POINTS`, `sumScoringEvents` | `pack.eventTypes`, `deriveScore`, `eventPoints` |
| `PointsScheme` (flat bonus fields) | `PointsScheme` with `bonusRules` |
| `RUGBY_UNION_15S_LEAGUE`, `RUGBY_SEVENS_TOURNAMENT`, `BUILT_IN_SCHEMES[id]` | same names; `findScheme(id)` |
| `computeBonusPoints`, `resultPoints` | `bonusPoints`, `resultPoints` |
| `StandingsMatch { home: { team, score, tries } }` | `Match { home, away, score, counts: { home: { try } } }` |
| `computeStandingsWithScheme(matches, scheme, overrides)` | `computeTable(pack, matches, { scheme, overrides })` |
| `StandingRow` | same fields plus `counts` |
| `seedKnockoutFromPools`, `pairBracket` | same names |

A fixture row `{ home_score, away_score, home_tries, away_tries }` maps to
`{ score: { home, away }, counts: { home: { try: home_tries }, away: { try: away_tries } } }`
(leave a side's counts `null` when its tries were not recorded). The MS-7
parity test (`tests/parity.test.ts`) uses exactly this mapping.
