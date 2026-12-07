English | [日本語](ARCHITECTURE.ja.md)

# Architecture

This server exposes the [Intervals.icu](https://intervals.icu) REST API as a
[Model Context Protocol](https://modelcontextprotocol.io) (MCP) server, enabling an AI
client (Claude Desktop, Codex, etc.) to read and analyze a single athlete's training data
through strongly typed tools.

## Directory layout

```
src/
├── index.ts                 # MCP composition root: registers TOOLS via registerToolDef, wires transports (stdio / HTTP)
├── cli.ts                   # CLI composition root: dispatches TOOLS via runToolDef (independent of index.ts)
├── tool-registry.ts         # ToolDef type + TOOLS array — the single, transport-free source of truth
├── config.ts                # Environment-variable validation (Zod). Exports config_
├── instructions.ts          # buildServerInstructions(timeZone, lbssField, readOnly) — guidance sent to AI clients
├── adapters/                # Thin per-surface adapters (transport-free; no express / index.ts imports)
│   ├── mcp.ts               # registerToolDef(server, tool) — Zod parse + MCP content envelope
│   └── cli.ts               # runToolDef(tool, args, {raw}) — Zod parse + JSON string for stdout
├── core/                    # Generic Intervals.icu access (no Stryd-specific logic)
│   ├── intervals-client.ts  # REST client — single request() helper + thin method per endpoint
│   ├── cache.ts             # On-disk stream cache (immutable stream responses)
│   ├── types.ts             # API response / input types
│   └── tools/               # One file per tool: exports xxxTool: ToolDef
├── extensions/              # Optional, self-contained add-ons depending on core/ + utils/
│   └── stryd/               # Stryd power meter: LBSS-based PMC, weekly/phase summaries
│       ├── lbss-calculator.ts
│       ├── types.ts
│       └── tools/           # exports xxxTool: ToolDef
└── utils/                   # Pure, deterministic helpers (no I/O)
    ├── date.ts              # Civil-date arithmetic + timezone-aware today()/formatDate()
    ├── ema.ts               # Exponential moving average
    ├── stream-processing.ts # Stream splitting / decoupling / EF
    └── hrv-trends.ts        # Rolling HRV statistics
```

## Design principles

1. **Core / extension separation.** `core/` is a thin, generic wrapper over the
   Intervals.icu API. Anything specific to a metric ecosystem (such as Stryd's LBSS / ILR)
   lives under `extensions/`, so it can be added or removed independently.

2. **One-way dependencies.** `core/` and `utils/` **never import from `extensions/`**.
   Extensions import *down* into `core/` and `utils/`. Both layers meet only in
   `tool-registry.ts`, which collects every tool into `TOOLS` — the single source of truth.
   The two composition roots, `index.ts` (MCP) and `cli.ts` (CLI), consume `TOOLS`
   independently and do **not** import each other. (You can verify this invariant at any
   time: `grep -rn "extensions/" src/core src/utils` must return nothing.)

3. **Deterministic computation server-side.** EMA, PMC, cardiac decoupling, and similar
   calculations live as pure, unit-tested functions in `utils/` (and `extensions/`). The
   server hands the LLM finished numbers — the model interprets results rather than
   recomputing them.

4. **Tool granularity.** Core tools return raw-ish data (flexible, token-heavy). Extension
   tools return pre-aggregated summaries (token-efficient, review-oriented). Clients pick
   the right level for the task, guided by `instructions.ts`.

## Key patterns

### Tool definition — `export const xxxTool: ToolDef`

Each tool lives in its own file and exports a single transport-free `ToolDef`
(`{ name, title, description, schema, handler }`). Handlers return **raw data** —
enveloping and formatting belong to the adapters, not the tool:

```ts
import type { ToolDef } from "../../tool-registry.js";

export const getActivitiesTool: ToolDef = {
  name: "get_activities",
  title: "Get Activities",
  description: "...",
  schema: { /* Zod input shape (defaults applied by the adapters' parseAsync) */ },
  handler: async (args) => {
    // ... call intervalsClient, shape the result ...
    return result; // raw data; hard failure → throw
  },
};
```

`tool-registry.ts` collects every `xxxTool` into `TOOLS`. The MCP root (`index.ts`)
registers them via `registerToolDef` (`adapters/mcp.ts`, which wraps results in the MCP
content envelope); the CLI root (`cli.ts`) invokes them via `runToolDef`
(`adapters/cli.ts`, which formats the JSON string for stdout). Adding a tool requires only
creating the file, exporting `yourTool: ToolDef`, and adding it to `TOOLS` in
`tool-registry.ts` — no changes to `index.ts` or `cli.ts` are needed.

### API client — a single `request()` helper

`core/intervals-client.ts` centralizes authentication (HTTP Basic with the API key), URL
and query building, error handling, and empty-body (`204`) handling in one private
`request<T>()` helper. Each public method (`getActivities`, `createEvent`, …) is a thin
wrapper around it. Because stream responses are immutable, `getActivityStreams()` checks
`core/cache.ts` (the on-disk cache) before hitting the API.

## Caching

Only activity **stream data** is cached on disk (along the `getActivityStreams` path).
PMC, activities, wellness, events, and all other endpoints are fetched live and are
**not** cached.

- **Why it is safe.** Per-activity streams are immutable once recorded, so there is **no
  TTL and no automatic eviction** — a cache hit remains valid for the recorded data it
  represents.
- **Location.** Configured via `CACHE_DIR`. When unset, it resolves to an absolute
  `<package root>/cache/streams` path derived from the server's own module location (not
  the launch working directory, which varies across clients). Each activity is stored as a
  single file: `{activityId}.json`.
- **The one caveat — upstream changes are not observed.** Intervals.icu does not notify
  the server when underlying stream data changes. After **re-uploading a FIT file**,
  **re-running elevation correction**, or **trimming an activity**, cached streams become
  stale and must be flushed manually via the `clear_cache` tool (for all activities or a
  single `activity_id`) or `rm -rf <CACHE_DIR>`. Recomputing FTP/CP does **not** alter
  streams, so no flush is required in that case. Automatic staleness detection is omitted
  by design: `Activity` exposes no reliable stream modification timestamp, and heuristic
  invalidation would misfire on FTP/CP recomputations. Instead, server instructions prompt
  the client to flush the cache whenever the user mentions an upstream edit.
- **On/off switch.** The persistent default comes from `CACHE_ENABLED` (enabled by
  default). The `set_cache_enabled` tool toggles it at runtime; this runtime flag is
  process-global (shared across HTTP sessions), **non-persistent**, and resets to
  `CACHE_ENABLED` on restart. While disabled, `cacheGet` and `cacheSet` short-circuit so
  stream tools always fetch fresh data and write nothing. **Disabling only *bypasses* the
  cache — it does not delete existing files**, which remain on disk until flushed with
  `clear_cache`.

## Adding a new extension

1. Create `src/extensions/<name>/` with its own `types.ts`, pure calculators, and a
   `tools/` directory where each file exports an `xxxTool: ToolDef`.
2. Import only from `core/` and `utils/` (never the reverse).
3. Register its tools in `TOOLS` in `tool-registry.ts` (both MCP and CLI surfaces pick
   them up automatically).

## Surfaces and transports

Tools are transport-free; each surface is a thin adapter over the shared `TOOLS` registry.
There are two composition roots:

- **MCP server** (`index.ts` + `adapters/mcp.ts`) — the AI-client surface. It selects a
  transport based on `MCP_TRANSPORT`:

  | Mode | Value | Use |
  |---|---|---|
  | **stdio** (default) | `stdio` | Local client (Claude Desktop / Codex) launches the process directly. Recommended for personal use. |
  | **Streamable HTTP** | `http` | Express server bound to `<MCP_HOST>:<MCP_PORT>` (default `127.0.0.1:8080`; `0.0.0.0` in Docker or when explicitly set), exposing `POST/GET/DELETE /mcp` and `GET /health`. Multi-client; network-accessible when bound beyond loopback. |

- **CLI** (`cli.ts` + `adapters/cli.ts`) — a terminal surface for the same tools:
  `cli list`, `cli schema <tool>`, and `cli instructions` inspect the server without
  credentials, while `cli <tool> '<json-args>' [--raw]` executes a single tool and prints
  its JSON output (pretty by default, compact with `--raw`). stdout carries pure JSON,
  stderr carries diagnostics, and exit codes are `0`/`1`/`2`. Because `cli.ts` does not
  import `index.ts`, the CLI never pulls in Express or the MCP runtime. See
  [docs/CLI.md](docs/CLI.md).

HTTP mode has **no application-layer authentication** (it binds to `127.0.0.1` by default,
and to `0.0.0.0` in Docker or when `MCP_HOST=0.0.0.0` is set explicitly). Do **not**
expose it to the public internet — see [SECURITY.md](SECURITY.md). For a single user on
one machine, stdio is simpler and safer.
