English | [日本語](ROADMAP.ja.md)

# Roadmap

This is a personal project shared as-is — there is no fixed timeline, and the direction
may evolve.

## Shipped

The items that were previously "planned next" are now in the codebase:

- **CLI front-end** — tools can be invoked directly from a shell via the `intervals-mcp`
  binary (`intervals-mcp list`, `intervals-mcp schema <tool>`, `intervals-mcp instructions`,
  `intervals-mcp <tool> '<json>'`), not only over MCP. See [docs/CLI.md](docs/CLI.md).
- **Transport-agnostic decoupling** — tool definitions are now transport-free
  (`ToolDef`: handlers return plain data, and thin per-surface adapters format it for MCP
  and the CLI). Each tool has a single source of truth, free of the MCP content envelope.
  See [ARCHITECTURE.md](ARCHITECTURE.md).
- **Structured-interval block boundaries (`split_method: "intervals"`)** —
  `get_activity_streams_summary` can split directly on Intervals.icu's detected workout
  blocks (`icu_intervals`: `WORK` / `RECOVERY` boundaries via
  `GET /activity/{id}?intervals=true`), preserving warmup and short recovery rests
  instead of absorbing them into distance splits, with per-block `interval_type`,
  `group_id`, `elapsed_sec`, and within-block decoupling.
- **Methodology notes in the server instructions** — `src/instructions.ts` documents the
  device/Stryd `average_temp` body/foot-heat bias (use `average_weather_temp` /
  `average_feels_like` for ambient conditions; treat sensor temperature as relative
  comparison only) and explains that halves-based cardiac decoupling applies to steady
  continuous runs rather than structured interval workouts.

Distribution has also shipped: an npm package (`intervals-mcp-with-stryd`, with one-line
`npx` setup) and an MCPB bundle for one-click Claude Desktop installation with the API
key stored in the OS keychain.

## Planned next

All initially planned milestones have shipped. Future additions (such as multi-activity
side-by-side stream comparisons or additional running-dynamics extensions) will be driven
by day-to-day training analysis needs.

No fixed dates. Forks are welcome to take any of this further.
