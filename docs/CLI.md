English | [日本語](CLI.ja.md)

# Intervals MCP Server — CLI guide

Every tool exposed by the MCP server can also be run directly from a shell, without the
MCP protocol. The CLI invokes **one tool**, prints its JSON result to stdout, and exits —
no daemon, no session, no LLM.

## Invocation

If you installed the npm package, the `intervals-mcp` binary is available on your `PATH`:

```bash
intervals-mcp list                      # list registered tools
intervals-mcp schema <tool>             # inspect one tool's JSON Schema and metadata
intervals-mcp instructions              # emit the server's methodology instructions as JSON
intervals-mcp <tool> '<json-args>'      # run one tool (args = JSON object string; default {})
intervals-mcp <tool> '<json>' --raw     # compact JSON (pretty-printed by default)
intervals-mcp --help
```

From a source checkout, use `node build/cli.js …` (or `npm run cli -- …`):

```bash
node build/cli.js list
node build/cli.js schema get_activity_streams_summary
node build/cli.js instructions | jq -r .instructions
node build/cli.js get_current_pmc
node build/cli.js get_weekly_summary '{"week_start":"2026-06-01"}'
```

- stdout carries **pure JSON only**; diagnostics, logs, and errors go to **stderr**, so
  piping to `| jq` works cleanly (including `list`, `schema`, and `instructions`, all of
  which accept `--raw`).
- `list`, `schema <tool>`, `instructions`, and `--help` require **no API credentials**
  (`INTERVALS_API_KEY` / `INTERVALS_ATHLETE_ID` need not be set). `list` and `schema`
  honor `READ_ONLY=true` identically to the MCP server; `instructions` honors
  `ATHLETE_TIMEZONE` (default `"UTC"`), `LBSS_FIELD` (default `"StrydLBSSv2"`), and
  `READ_ONLY`.
- Credentials for running a tool come from `.env` (`INTERVALS_API_KEY` /
  `INTERVALS_ATHLETE_ID`), never from CLI flags (so secrets never leak via `ps`). Under
  npm/npx, export them in your environment or run from a checkout containing a `.env`.
- Exit codes: `0` success / `1` tool error / `2` argument error.
- `npm run cli -- <tool> '<json>'` also works, but prefer the direct `intervals-mcp` or
  `node build/cli.js` form when piping so npm banners cannot contaminate stdout.

## When to use the CLI vs. Claude (MCP) — the key distinction

These are not "easy mode vs. hard mode" — they serve **different purposes**:

- **CLI** → when you want **data and numbers**. Deterministic, scriptable, zero tokens.
  It does **not** interpret.
- **Claude (over MCP)** → when you want **interpretation and analysis**: evaluating
  training load, planned-vs-actual deviations, and recommendations.

Saying "MCP setup is a hassle, so I'll just use the CLI" is only half right. More
precisely: if all you need is numbers rather than interpretation, a conversational
protocol is unnecessary overhead. If you want interpretation, the CLI cannot replace MCP
— it only outputs raw JSON.

## Good fits

- **Unattended automation** (cron / systemd timer / CI) — e.g., fetching `get_current_pmc`
  every morning to log into a time-series database or feed a home dashboard / Home
  Assistant sensor. LLMs are a poor fit for unattended runs due to cost and
  non-determinism.
- **Pipeline composition** (`jq` / SQLite / quick plots):
  `node build/cli.js get_activities '{…}' | jq …`.
- **Ad-hoc terminal queries** — when you are already over SSH and just want today's PMC
  with low latency and deterministic output.
- **Testing and debugging the server itself** — exercise a tool directly without starting
  Claude Desktop and the full MCP bridge stack (a fast dev loop).
- **Reproducible scripted reports** in headless or SSH environments.

## Limitations (read this)

The CLI **returns raw data and interprets nothing.** One structural fact matters most:

> **The server's methodology guidance (`buildServerInstructions()`) is not automatically
> attached to tool output.** Over MCP, it is injected into the connected LLM client's
> context at initialization. A script or agent that only runs `intervals-mcp <tool>`
> **receives raw data without the methodology** unless it also reads
> `intervals-mcp instructions`.

This is not theoretical — it has caused real issues in practice. Hand raw data to a
context-free agent and you get **plausible-sounding but wrong, generic-fitness-app
misreadings**. A real (anonymized) example:

- An analysis agent concluded: "resting HR ↑, estimated VO2max ↓, eFTP ↓, HRV ↓ =
  functional overreaching / chronic fatigue." Superficially reasonable.
- In reality, the athlete is ultra-oriented (easy pace + high vertical gain). **VO2max
  and eFTP are *modeled* estimates** that drop benignly in this style of training: Garmin
  VO2max is a pace-vs-HR regression (so slow or uphill running depresses it), and eFTP
  sags in the absence of high-intensity efforts. HRV had actually stepped down once early
  and then held roughly flat. Much of the apparent "decline" was **normal taper artifacts
  mistaken for fatigue**.
- In a specialized context like ultramarathon training, generic interpretation falls
  short — the **methodology (LBSS, dual PMC, rMSSD/CV, how to treat modeled metrics)** is
  what separates a sound conclusion from a misleading one.

Other limitations:

- **No automatic tool or argument selection.** Use `intervals-mcp list` and
  `intervals-mcp schema <tool>` to inspect the tool catalog and input JSON Schema; the CLI
  itself has no natural-language router.
- Auth is read from `.env` or environment variables only, not CLI flags.
- It is not a "lighter install" — the CLI runs the same server codebase. What is lighter
  is the **runtime and protocol** footprint (no daemon, no LLM).

## Using the CLI alongside a coding agent (Claude Code, etc.)

If you fetch data with the CLI **and** want an agent to interpret it, do not hand it raw
JSON in isolation. Do one of the following:

1. **Route interpretation through the MCP / methodology layer** — fetch with the CLI, but
   analyze with Claude over MCP (where `instructions` is automatically injected).
2. **Load the methodology and tool schemas via the CLI's introspection subcommands** —
   before letting the coding agent invoke tools or interpret numbers, have it read the
   server's methodology instructions (plus your athlete-specific `training-knowledge` —
   athlete config, methodology rules, and training plan) and inspect argument schemas
   directly:

   ```bash
   intervals-mcp instructions | jq -r .instructions   # server methodology & field semantics
   intervals-mcp list                                 # active tool catalog
   intervals-mcp schema get_activity_streams_summary  # JSON Schema + metadata for one tool
   ```

> The takeaway: **the CLI is a data tap, not an analyst.** The analyst must be an AI
> client (such as Claude) equipped with the methodology. The more specialized the sport
> (ultramarathon, etc.), the more that methodology determines whether the conclusion is
> right or wrong.
