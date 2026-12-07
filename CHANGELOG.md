# Changelog

All notable changes to this project will be documented in this file.

## [0.13.0] — 2026-12-07

First public release since `v0.12.1` (includes the internal `v0.12.2` / `v0.12.3` changes below plus the new features in this release).

### New Features

- **Structured-interval block splitting (`split_method: "intervals"`).**
  `get_activity_streams_summary` now supports `split_method: "intervals"`, fetching
  `icu_intervals` via `GET /activity/{id}?intervals=true` in the existing Stage 1 call
  (zero extra API round-trips). Splits align on real work/recovery block boundaries
  (half-open `[start_index, end_index)`), omit the implicit 600 s warmup cut by default
  for `"intervals"` (explicit `warmup_exclude_sec` still honored), and surface per-block
  `interval_type`, `group_id`, `elapsed_sec`, and within-block cardiac decoupling
  (`decoupling_pct`, `decoupling_power_pct`).
- **CLI self-description & methodology introspection (`schema` / `instructions`).**
  Added two credential-free subcommands to `intervals-mcp`:
  - `intervals-mcp schema <tool_name> [--raw]` — emits JSON Schema for the tool's inputs
    (respects `READ_ONLY=true`).
  - `intervals-mcp instructions [--raw]` — emits the server instructions payload so
    coding agents calling the CLI can ingest the same domain methodology as MCP clients.
- **Safer HTTP bind host (`MCP_HOST`).**
  Added `MCP_HOST` (default `127.0.0.1` loopback for direct host runs; `docker-compose.yml`
  explicitly sets `MCP_HOST=0.0.0.0` so container port mapping continues to work unchanged).

### Documentation & Security

- **Server instructions methodology notes.** Added guidance in `src/instructions.ts` on
  device/Stryd `average_temp` heat bias vs Open-Meteo ambient weather fields and the
  inapplicability of whole-run halves decoupling to structured interval workouts.
- **Security & README write-scope sync.** Updated `SECURITY.md`, `SECURITY.ja.md`,
  `README.md`, `README.ja.md`, and `manifest.json` to accurately document all 8
  account-writing tools (`create_events`, `update_event`, `delete_event`, `delete_events`,
  `create_gear`, `retire_gear`, `assign_gear`, `update_lbss_ci_table`) and `MCP_HOST`,
  pinned with `__tests__/security-docs-sync.test.ts`.
- **Full bilingual EN/JA documentation parity.** Polished all user-facing EN/JA docs and
  added missing translations: `ARCHITECTURE.ja.md`, `ROADMAP.ja.md`, `docs/CLI.ja.md`,
  `training-knowledge-template/README.ja.md`, and
  `docs/hrv4training-intervals-icu-setup-log.md`, with consistent line-1 language switchers.

### Testing

- Test suite expanded to 35 files / 426 tests (adding `config-host`, `security-docs-sync`,
  `source-conventions`, and `streams-intervals-split`).

## [0.12.3] — 2026-08-18

> Internal-only — not published (same policy as v0.12.2 below).

### Documentation

- **Scope-label cleanup in tool descriptions.** The two cross-cutting read tools
  (`get_activities`, `search_similar_activities`) now use the post-rename
  vocabulary (`cross-scope`, naming both scopes they span) instead of the leftover
  internal "layer" wording; `get_wellness` drops a stray "review layer";
  `estimate_critical_impact` gains its missing label (review scope — multi-day
  athlete state).

### Testing

- **The label convention is now pinned** (`tool-description-labels.test.ts`, +6 tests):
  account-writing tools must self-describe as writes, read tools must carry a
  scope or cross-scope label (with an explicit three-tool utility exempt list:
  `clear_cache`, `set_cache_enabled`, `list_gear`), cross-scope labels must name
  both scopes, and the two retired internal vocabulary words (pinned inside the
  test; the literals are built at runtime there so they stay out of the tree)
  must not reappear in any description.

## [0.12.2] — 2026-08-18

> **Internal-only release — not published.** Runs only on the private deployments
> (station HTTP server and the local MCPB extension). No git tag, no GitHub Release,
> no npm publish, no MCPB bundle; the public repository remains at v0.12.1. `0.12.2`
> names this private artifact only — a future public release must not reuse the
> number, since the public line's next version would otherwise collide with it.

### New Features

- **Activity coordinates and a location-based search filter.** Coordinates are not
  activity fields — they come from a per-activity GPS-track endpoint — so both entry
  points are opt-in and off by default:
  - `get_activity_detail` gains **`include_latlng`** (default `false`). When set, the
    response carries `start_latlng` / `end_latlng` (`[lat, lng]`, `null` for indoor
    activities) at the cost of one extra track fetch. When unset, behaviour and cost
    are unchanged.
  - `search_similar_activities` gains a **geo filter** (`center_lat` + `center_lng` +
    `radius_km`, all three together or none). An activity matches if it *started or
    finished* inside the radius, which is how you pull every run at a mountain,
    trailhead, or park regardless of how each was named. Matching results also carry
    `start_latlng` / `end_latlng`; without the filter the keys are absent and output
    is unchanged. Because each surviving candidate costs a track fetch, the cheap
    filters (date range, type, distance, duration) run first and more than 60
    remaining candidates is an error rather than a slow request. Activities without
    GPS (indoor / VirtualRun) are excluded when the filter is set.

### Changed

- **Tool description scope labels renamed.** The per-tool scope prefix now names the
  question a tool answers instead of an internal project: `review scope — multi-day
  athlete state` (wellness, HRV, PMC, weekly and phase aggregates), `workout scope —
  single-activity analysis` (activity detail, stream summaries), and `plan scope —
  training calendar` (calendar events). Descriptions only — no tool names, schemas, or
  behaviour changed. Visible to any model choosing a tool, which is the point: the old
  label conveyed nothing to a reader outside this project.

### Documentation

- **Energy and HR-recovery field semantics** documented in the server instructions
  (`Field semantics: energy & HR recovery`) and pointed at from the `get_activities` /
  `get_activity_detail` descriptions. The load-bearing rule is **null is not zero**:
  a missing energy value means NOT MEASURED, so coalescing with `?? 0` when summing
  silently turns unmeasured workouts into rest days. Also covers `icu_joules`
  (mechanical work; its presence tracks whether the pod was attached, not the activity
  type), `calories` (device-supplied metabolic expenditure, wider coverage, not
  interchangeable with mechanical work), and `icu_hrr` — which is an extreme-value
  selection rather than the Apple Health one-minute recovery, and is censored below
  10 bpm in a way that makes a null ambiguous between poor recovery, no eligible
  window, and not analyzed.

### Security

- **Dependency updates** resolving advisories in transitive packages: `fast-uri`
  3.1.5, `@hono/node-server` 1.19.17, `hono` 4.13.2, `body-parser` 2.3.0,
  `ip-address` 10.5.0, `postcss` 8.5.26, `nanoid` 3.3.18. Lockfile-only — the direct
  dependency declarations (`@modelcontextprotocol/sdk`, `express`, `zod`) are
  unchanged. `npm audit` reports 0 vulnerabilities.

## [0.12.1] — 2026-07-03

### Documentation

- **Runner-facing onboarding pass** (`README.md` / `README.ja.md`): plain-language
  intro sentence ahead of the technical definition, a dual PMC chart screenshot
  (`docs/images/dual_pmc.jpg`), a "Try it now" section with zero-setup example
  questions, and an "AI-assisted install" pointer promoted to the top of Quick start.
- **`INSTALL.md` / `INSTALL.ja.md`**: removed leftover `LBSS_FIELD_LEGACY` /
  `include_legacy` references (the feature itself was removed in v0.12.0; the docs
  hadn't caught up). Prerequisites reorganized by install path so MCPB users can tell
  within the first few lines that they don't need Node.js. Added a "fastest path"
  default (community `StrydILR` + `StrydLBSSmod`) at the top of the Stryd custom-field
  setup section.
- **README "Race report" section renamed** (was "Background", which collided with the
  separate `BACKGROUND.md` design-philosophy doc linked from the Documentation list).
- **`PUBLIC_MANIFEST.md`**: corrected the stale tool count (18 → 23) and its increment
  notes; updated the `docs/images/dual_pmc.jpg` INCLUDE entry's version tag.

No source code or test changes in this release.

## [0.12.0] — 2026-06-11

### Breaking Changes

- **Removed `include_legacy` param** from `get_weekly_summary` and `get_current_pmc`.
  The `lbss_legacy` key is no longer emitted in tool output.
  To compare against an older or alternative LBSS field ad-hoc, pass `lbss_field` per-call
  (e.g. `lbss_field: "StrydLBSSmod"`).
- **Removed `LBSS_FIELD_LEGACY` env var**. The server no longer reads this variable;
  any existing `.env` entry is silently ignored (Zod unknown-key strip).
  Remove the line from your `.env` and MCPB user_config if present.

### New Features

- **`avg_stride_length_m`** per split and overall in `get_activity_streams_summary`.
  Derived as velocity / (cadence_stream × 2 / 60); uses the run cadence stream (rpm,
  one-foot), verified against Intervals.icu `average_cadence`.

- **`EXTRA_STREAM_FIELDS`** env var — comma-separated Intervals custom stream codes
  (e.g. `StrydLSS,StrydTemp,StrydHumidity`) fetched and surfaced as `extras` per split
  and overall in `get_activity_streams_summary`. Requires custom stream mapping on an
  Intervals.icu activity page (CHARTS → CUSTOM STREAMS → ADD STREAM). Backward-compatible:
  `extras` key is absent when not configured.

- **`run_fraction` + `extras_run`** in `get_activity_streams_summary`.
  `run_fraction`: share of valid samples at or above the run-gate cadence threshold
  (default 70 rpm = 140 spm), per split and overall.
  `extras_run`: extras averages restricted to running samples only, for separating
  per-stride metric change from walk-mix dilution (e.g. StrydLSS stiffness drift vs.
  gait-mix change in ultra-distance races).
  Configurable via `run_gate_cadence_rpm` param (range 40–120).
  Both keys absent when cadence stream is not present (backward-compatible).

- **`run_gate_cadence_rpm`** param in `get_activity_streams_summary` (default 70,
  range 40–120). Echoed in `data_quality.run_gate_cadence_rpm`.

### Internal

- `LBSS_FIELD_LEGACY` / `lbssFieldLegacy` removed from config, tool registry, and
  MCPB `manifest.json` `user_config`.
- `.env.example` reorganized into **Activity custom fields** and **Streams** sections.
- `manifest.json` `user_config`: removed `lbss_field_legacy`, added `extra_stream_fields`.
