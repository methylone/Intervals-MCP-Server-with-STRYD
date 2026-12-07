English | [日本語](SECURITY.ja.md)

# Security & privacy model

This server is a thin bridge between an MCP client (such as Claude Desktop) and the
Intervals.icu API. In 30 seconds: it talks to **one** remote host (`intervals.icu`),
account writes are scoped to **8 tools** (planned calendar events, gear lifecycle and
assignment, and the LBSS custom-field CI table — never modifying or deleting recorded
activity streams/metrics or wellness data; all disabled with `READ_ONLY=true`), your
API key is **never logged**, and it sends **no telemetry**. The rest of this page
details exactly what the server does and does not do.

## The Claude Desktop "unverified" warning

When you install the `.mcpb` bundle, Claude Desktop warns that the extension is
**not verified by Anthropic** and **can read and write files on your computer**.
This is a generic warning shown for every locally installed extension — it describes
what a Node.js process *could* do, not what this server *actually does*. The warning
cannot be dismissed by the author (only listing in Anthropic's official directory
removes it). Everything this server actually touches is documented below, and the
full source is AGPL-licensed and auditable.

## What it connects to

- **One remote host: `https://intervals.icu/api/v1`.** That is the only outbound
  network destination in the codebase.
- **No telemetry, no analytics, no crash reporting.** Nothing is sent anywhere else.
- Weather and feels-like temperatures shown by `search_similar_activities` come from
  fields **Intervals.icu already stores on the activity** — the server does not call
  any external weather provider.

## What it reads and what it writes

**Reads (Intervals.icu, read-only):** activities, activity streams, wellness,
athlete summaries, calendar events, HRV, gear, and custom-field definitions.

**Writes to your Intervals.icu account — 8 tools across three scopes:**

- **Planned calendar events (4):** `create_events`, `update_event`, `delete_event`,
  `delete_events` — create, update, or delete planned workouts, races, and notes.
  (Deleting a calendar event is irreversible.)
- **Gear lifecycle & activity gear assignment (3):** `create_gear`, `retire_gear`,
  `assign_gear` — add a gear item, mark one retired, or assign a gear item to an
  activity via a partial `PUT` (`{"gear":{"id":...}}`). `assign_gear` updates only
  the gear link on an activity; it never modifies recorded streams/metrics or deletes
  activities.
- **Custom-field CI table (1):** `update_lbss_ci_table` — **dry-run by default**;
  writes only when called with `apply: true`, and rewrites only the sentinel-guarded
  `CI_TABLE` line inside the `LBSS_FIELD` / `ECC_FIELD` custom-field scripts (if
  either script lacks the sentinel markers, nothing is written).

The server **never** modifies or deletes recorded activity streams/metrics or
wellness data, and **never** deletes activities. You control which tool calls you
approve (see *First run in a chat* below), or you can disable all 8 account-writing
tools with `READ_ONLY=true`.

**Writes locally:** only the on-disk stream cache (next section).

## Your Intervals.icu API key

- **Blast radius:** An Intervals.icu API key grants **full access to your account**
  (reads *and* writes across the entire Intervals.icu API, beyond the 8 write tools
  exposed here). Because Intervals.icu does not offer scoped or read-only keys, treat
  the key as a full-access credential.
- **Storage:** When run from source, the key lives only in `.env` (gitignored). In
  the `.mcpb` bundle it is marked `sensitive`, so Claude Desktop stores it in your
  **OS keychain** rather than a plaintext config file.
- **Never written to logs:** The key is sent only in the HTTP `Authorization` header
  to `intervals.icu`.
- **Revoke / rotate:** You can revoke or rotate your key at any time under
  Intervals.icu → *Settings → Developer*. Do so immediately if it is ever exposed.
- **Read-only mode:** Setting `READ_ONLY=true` (or enabling the "Read-only mode"
  toggle in the Claude Desktop extension settings) withholds all 8 account-writing
  tools so the server cannot write to your account at all (local cache tools remain
  available). This is a *local* mitigation — the key itself still carries full
  account access, so store and handle it accordingly.

## The on-disk stream cache

- **What it stores:** Per-activity time-series used for analysis — `time`, heart
  rate, power, velocity/pace, distance, grade, and cadence. It does **not** store
  GPS/location data (`latlng`) or any personal identifiers. Because stream data is
  immutable, there is no TTL.
- **Where:** `~/.intervals-mcp-with-stryd/cache/streams` for the `.mcpb` bundle;
  `<server install>/cache/streams` when run from source (override with `CACHE_DIR`).
- **When:** Nothing is written at install time. The directory is created lazily on
  your first stream analysis. Typical size is a few KB to a few MB per activity.
- **Disable / clear:** Set `CACHE_ENABLED=false` to avoid reading or writing the
  cache, call the `set_cache_enabled` / `clear_cache` tools at runtime, or delete it
  directly with `rm -rf ~/.intervals-mcp-with-stryd/cache/streams`.

## Logs

- The server writes diagnostics to **stderr**, which the client captures. For Claude
  Desktop on macOS, logs live at `~/Library/Logs/Claude/mcp*.log`.
- Logs record tool names, request IDs, timings, and status codes — **never** your API
  key or athlete ID, and **never** the body of an Intervals.icu error response (an
  upstream error body is passed to the AI for context, but is not persisted to the
  log). Automated tests verify this on every `npm test` run.

## HTTP mode is not internet-safe

The optional Streamable HTTP transport (`MCP_TRANSPORT=http`) is opt-in and **has no
application-layer authentication**. On direct host runs, `MCP_HOST` defaults to
`127.0.0.1` (loopback only), whereas `docker-compose.yml` (or setting
`MCP_HOST=0.0.0.0`) binds all interfaces so container or LAN clients can reach it.
Anyone who can reach the port can invoke every tool with your credentials.

- **Default and recommended: `stdio`.** The client spawns the server as a local
  subprocess; nothing listens on the network. The `.mcpb` install uses this mode.
- **Whenever listening beyond loopback** (`docker-compose.yml` or
  `MCP_HOST=0.0.0.0`, e.g. for multiple clients or an always-on server), restrict
  access at the **network layer** — run it only inside a VPN such as
  [Tailscale](https://tailscale.com), or behind a firewall limiting the port to
  trusted hosts.
- **Never expose the HTTP endpoint to the public internet.** There is no
  authentication, rate limiting, or per-user isolation.

## First run in a chat

The first time the AI calls a tool, your MCP client asks you to approve it (per call
or for the session). Approving a *read* tool only lets the AI fetch data. Changes to
your account happen only through the 8 account-writing tools (planned calendar
events, gear lifecycle/assignment, and `update_lbss_ci_table`), so review those
prompts carefully — prefer per-call approval for destructive or script-updating
calls.

## Verifying the build

- **Reproducible from source:** Running `git clone` → `npm ci` → `npm run build` →
  `npx @anthropic-ai/mcpb pack` reproduces the bundle. Nothing is fetched outside
  npm.
- **Checksum:** Each GitHub Release publishes the `.mcpb` **SHA-256** checksum.
  Verify your download with `shasum -a 256 intervals-mcp-with-stryd.mcpb`.

## Updating

- **`.mcpb` (Claude Desktop):** There is no auto-update — download the newer bundle
  from GitHub Releases and reinstall it.
- **`npx` / npm:** `npx intervals-mcp-with-stryd@latest` tracks the latest published
  release.

## Uninstalling

1. Remove the extension in Claude Desktop (*Settings → Extensions*), or run
   `npm rm -g intervals-mcp-with-stryd` for a global npm install.
2. Delete the cache and config folder: `rm -rf ~/.intervals-mcp-with-stryd`.
3. Optionally revoke your API key at Intervals.icu → *Settings → Developer*.

## Platform support

Developed and verified on **macOS**. The code is cross-platform (Node.js >= 20.12)
and is expected to work on Windows and Linux, though those platforms are not yet
routinely tested — feedback and issue reports from other platforms are welcome.

## Reporting a vulnerability

Please report security issues via **GitHub Issues** on this repository. Include a
description of the problem and reproduction steps, and never include real API keys
or personal data in your report.
