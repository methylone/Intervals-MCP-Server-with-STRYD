English | [日本語](INSTALL.ja.md)

# Installation & Setup

This guide takes you from zero to a working Intervals.icu MCP server connected to
your AI client. The instructions are self-contained, so you can also hand this
repository's URL to an AI assistant and let it handle the setup (see
[Let an AI install it](#let-an-ai-install-it)).

## Prerequisites

**Looking for the easiest setup?** If you install via **MCPB** (below), all you need
is **Claude Desktop** and an **Intervals.icu account** — no Node.js and no terminal.

- **An Intervals.icu account and API key:** On intervals.icu, open
  *Settings → Developer* and copy your API key.
- **Your athlete ID:** Visible in the Intervals.icu URL when viewing your own
  calendar or profile (a short string such as `i12345678`). You can also use `0`,
  which means "the owner of this API key".
- **Claude Desktop:** Required for the **MCPB** install path below.
- **Node.js >= 20.12:** Only required for the **npx** or **from-source** install
  paths, not for MCPB (the server uses Node's built-in `--env-file` flag, and the
  test script uses `--env-file-if-exists`, added in Node 20.12). Check your version
  with `node --version`.
- **(Optional) Stryd extension:** The `get_current_pmc`, `get_weekly_summary`,
  `get_phase_summary`, and `estimate_critical_impact` tools use Stryd load metrics
  (LBSS / ILR). These require a Stryd power meter **and** a small set of Intervals.icu
  custom fields (at minimum one LBSS field plus `StrydILR`) — see
  [Setting up the Stryd custom fields](#setting-up-the-stryd-custom-fields-optional).
  (`estimate_critical_impact` reverse-estimates Stryd's Critical Impact from your
  activity streams and Critical Power without calling any Stryd API.)
  **Core tools work without Stryd** — the extension simply layers power-based PMC
  on top.
- **(Optional) Weather metric:** The `average_feels_like` value used by
  `search_similar_activities` comes from Open-Meteo enrichment in Intervals.icu.
  When a temperature filter is set, activities without weather data are excluded.

## Install via MCPB (Claude Desktop, easiest)

Claude Desktop can install this server from a single `.mcpb` bundle — no `git clone`,
no Node.js setup. Download `intervals-mcp-with-stryd.mcpb` from the
[latest release](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/releases),
double-click it, and Claude Desktop will prompt you for three values:

- **Athlete ID** — `i…` (or `0` for the API key owner).
- **API key** — from Intervals.icu *Settings → Developer*. It is marked sensitive and
  stored in your **OS keychain**, not in a plaintext file.
- **Timezone** — IANA timezone name (optional; default `UTC`).

For the **Stryd** tools to return data, you still need the custom fields in
[Setting up the Stryd custom fields](#setting-up-the-stryd-custom-fields-optional).
The server installation itself requires nothing else.

## Install via npx

If your client launches MCP servers by command (Claude Desktop, Codex, and similar),
you can run the published npm package directly without cloning or building:

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "npx",
      "args": ["-y", "intervals-mcp-with-stryd"],
      "env": {
        "INTERVALS_ATHLETE_ID": "i0000000",
        "INTERVALS_API_KEY": "your-api-key",
        "ATHLETE_TIMEZONE": "Asia/Tokyo",
        "CACHE_DIR": "/absolute/path/to/intervals-cache"
      }
    }
  }
}
```

`CACHE_DIR` is optional but recommended with `npx`. By default, the on-disk stream
cache is stored under the server's install directory; under `npx`, that directory is
the **volatile npx package cache**, so set `CACHE_DIR` to a stable absolute path if
you want cached streams to persist across runs. (Only activity *streams* are cached;
PMC, wellness, and activity lists are always fetched live.) The npm package also
provides the `intervals-mcp` CLI on your `PATH` — see [docs/CLI.md](docs/CLI.md).

For the Stryd extension, add the custom fields described in
[Setting up the Stryd custom fields](#setting-up-the-stryd-custom-fields-optional).

> **Upgrading from <= 0.10.0?** The tool namespace is now **`intervals-stryd`** across
> all install methods (previously `intervals` for command-based configs and
> `Intervals MCP with STRYD` for the MCPB bundle). Command-config users should rename
> the `mcpServers` key from `intervals` to `intervals-stryd`. MCPB users receive the
> new namespace automatically on update. Client-side memory keyed to the old namespace
> will not carry over — a one-time reset is expected.

## Install from source (development / HTTP / Docker)

```bash
# 1. Clone
git clone https://github.com/methylone/Intervals-MCP-Server-with-STRYD.git intervals-mcp-server
cd intervals-mcp-server

# 2. Install dependencies
npm install

# 3. Create .env from the template and fill in your values
cp .env.example .env
#   Then edit .env:
#     INTERVALS_API_KEY=...        (from Settings > Developer)
#     INTERVALS_ATHLETE_ID=i12345678  (or 0)
#     ATHLETE_TIMEZONE=Asia/Tokyo  (optional; default UTC)

# 4. Build
npm run build
```

`npm run build` compiles TypeScript into `build/`, producing the server entry point
at `build/index.js`.

Verify the build with `npm test` (runs the unit test suite). For local stdio
development, `npm run dev` runs the server directly from source via `tsx`.

### Optional settings

All optional environment variables are documented in `.env.example`. Key settings
worth calling out:

- **`ATHLETE_TIMEZONE`** — IANA timezone name (e.g. `Asia/Tokyo`); default `UTC`.
  Controls "today" and Monday–Sunday week boundaries.
- **`CACHE_DIR`** — Directory for the on-disk activity-stream cache. An **absolute
  path is recommended**, because the launch working directory differs across clients
  and hosts (Claude Desktop, Codex, Linux servers) — a relative path would resolve to
  a separate cache per client. If unset, it defaults to an absolute
  `<server install>/cache/streams`, resolved from the server's own location rather
  than the launch directory. See [ARCHITECTURE.md](ARCHITECTURE.md#caching) for when
  to clear it (e.g. after a FIT re-upload or elevation correction, using `clear_cache`).
- **`CACHE_ENABLED`** — `true` (default) or `false`. Set `false` to bypass the
  stream cache completely (always fetch fresh data). You can also toggle this at
  runtime from chat with the `set_cache_enabled` tool; the runtime setting resets to
  this value on restart.
- **`READ_ONLY`** — `false` (default) or `true`. Set `true` to withhold all 8
  account-writing tools (planned calendar events, gear lifecycle/assignment, and
  `update_lbss_ci_table`), preventing the server from writing to your Intervals.icu
  account. Local-only cache tools remain available. This is a local mitigation only —
  the API key itself still grants full access; see [SECURITY.md](SECURITY.md).
  (MCPB users can use the "Read-only mode" toggle in the extension config.)
- **`LBSS_FIELD`** / **`ILR_FIELD`** — Intervals.icu custom-field codes read by the
  Stryd aggregation tools (CamelCase, no underscores). Defaults: `StrydLBSSv2` /
  `StrydILR`. Making these configurable lets you adopt a recalibrated or renamed
  field without code changes; LBSS tools also accept a per-call `lbss_field` override
  for ad-hoc comparisons.
  **v0.6.0 changed the LBSS default from `StrydLBSSmod` to `StrydLBSSv2`** — if your
  account only has the community `StrydLBSSmod` field, either create `StrydLBSSv2`
  using the
  [field setup guide](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup)
  or set `LBSS_FIELD=StrydLBSSmod` to restore the previous behavior.

### Setting up the Stryd custom fields (optional)

> **Fastest path:** Add the community-shared `StrydILR` and `StrydLBSSmod` fields via
> the **FIELD** search (step 1 below) and set `LBSS_FIELD=StrydLBSSmod` — no
> script writing required. When you want a more Stryd-faithful calibration later,
> build `StrydLBSSv2` using the
> [field setup guide](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup).

The Stryd extension reads Intervals.icu **custom activity fields**. These are
community-shared or self-built fields that you add to your account — they are not
built in. At minimum, you need **`StrydILR`** and one **LBSS field**; the rest are
optional.

To add them:

1. In Intervals.icu, go to **Settings → Sport Settings → RUN → CUSTOM FIELDS**,
   which opens the **Activity Fields** dialog. Click **ADD FIELD** to create a new
   field, or use the magnifying-glass **FIELD** search to add a community-shared one.
   (When creating or editing a field, the **TYPE / DESCRIPTION / SCRIPT** tabs define
   it; decimal places are configured under **Format**, e.g. `.1f` — there is no
   separate "Decimals" box.)

2. Add the fields below. **`StrydILR` and one LBSS field are required**; the rest are
   optional:

   | Field code (read by this server) | Required? | What it is / how to get it |
   |---|---|---|
   | `StrydLBSSv2` *or* `StrydLBSSmod` | **Required** (one LBSS field) | Lower Body Stress Score — required for LBSS-based PMC. `StrydLBSSv2` is a Stryd-faithful recalibration **not listed in community search**; build it from the [field setup guide](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup). The community `StrydLBSSmod` (shared by *miguell*) is searchable — set `LBSS_FIELD=StrydLBSSmod` to use it. |
   | `StrydILR` | **Required** | Impact Loading Rate. Community-shared (by *Knuefi*) — add via the **FIELD** search. |
   | `StrydILRTreshold` | Optional | ILR at threshold. Community-shared (by *miguell*); **not consumed by this server** (it powers the in-app ILR view). The code — **including the `Treshold` spelling** — must match exactly, and it depends on an "ILR@CP Calculator" custom field (see that field's description in Intervals.icu). |
   | `EccLBSS` | Optional | Eccentric (downhill) LBSS. Read when `include_ecc=true` is passed to `get_weekly_summary`, `get_phase_summary`, or `search_similar_activities` (configurable via `ECC_FIELD`). Covered in the [field setup guide](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup). |

3. Once added, these values are populated on **new Run activities**, enabling
   `get_current_pmc`, `get_weekly_summary`, `get_phase_summary`, and the ILR fields
   in `get_activity_detail` / `search_similar_activities`.

**Historical activities:** New activities populate these fields automatically. Stryd
LBSS/ILR data is only available from around **November 2025** onward, so earlier
activities will not contain it regardless. For activities within that window, you can
backfill the values by reprocessing them in Intervals.icu.

## Connecting a client

Always use absolute paths in client configurations. Replace
`/absolute/path/to/intervals-mcp-server` with your actual checkout path and substitute
your own credentials.

### Claude Desktop — stdio (recommended)

Edit `claude_desktop_config.json`
(macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "node",
      "args": ["/absolute/path/to/intervals-mcp-server/build/index.js"],
      "env": {
        "INTERVALS_API_KEY": "your_api_key_here",
        "INTERVALS_ATHLETE_ID": "i12345678",
        "ATHLETE_TIMEZONE": "Asia/Tokyo"
      }
    }
  }
}
```

Restart Claude Desktop; the `intervals-stryd` tools should appear.

### Codex CLI — stdio

Codex loads MCP servers from its configuration file (e.g. `~/.codex/config.toml`). A
stdio entry looks like:

```toml
[mcp_servers.intervals-stryd]
command = "node"
args = ["/absolute/path/to/intervals-mcp-server/build/index.js"]
env = { INTERVALS_API_KEY = "your_api_key_here", INTERVALS_ATHLETE_ID = "i12345678", ATHLETE_TIMEZONE = "Asia/Tokyo" }
```

(Check your client's current MCP documentation for the exact schema — the snippet
above is representative of stdio MCP server configs.)

> **Codex STDIO gotcha:** Codex and Claude Desktop have different configuration UIs
> for stdio MCP servers. In Codex, command arguments must be entered as **separate
> entries** — one value per argument (matching the `args = [ ... ]` array above).
> Pasting the entire argument list into a single field does not work; Codex passes it
> as one literal argument and launch fails. This matters whenever `args` has more
> than one element (for example `["--env-file", ".env", "build/index.js"]`).

### HTTP mode (advanced — read SECURITY first)

> ⚠️ Streamable HTTP mode has **no application-layer authentication**. On direct host
> runs, `MCP_HOST` defaults to `127.0.0.1` (loopback only). To accept connections
> from another device on a trusted LAN or VPN (e.g. Tailscale), explicitly set
> `MCP_HOST=0.0.0.0` (or a specific interface IP such as your Tailscale IP). Only run
> it inside a trusted network / VPN and **never expose it to the public internet**.
> See [SECURITY.md](SECURITY.md).

Start the server in HTTP mode:

```bash
MCP_TRANSPORT=http node --env-file .env build/index.js                          # loopback only (127.0.0.1:8080)
MCP_TRANSPORT=http MCP_HOST=0.0.0.0 MCP_PORT=3000 node --env-file .env build/index.js
```

Claude Desktop does not connect to HTTP MCP servers directly; bridge it with
`mcp-remote`. `--allow-http` is required because the endpoint is not HTTPS:

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "npx",
      "args": ["mcp-remote", "http://<server-host-on-your-vpn>:8080/mcp", "--allow-http"]
    }
  }
}
```

To keep it running 24/7 on a server, manage it with `systemd` (a `simple` service
running `node build/index.js` with `Environment=MCP_TRANSPORT=http`, an optional
`Environment=MCP_HOST=0.0.0.0` when serving over a VPN/LAN, and an `EnvironmentFile`
pointing to your `.env`), or use Docker (below).

### Run with Docker (HTTP mode)

A `Dockerfile` and `docker-compose.yml` are included. The container runs in HTTP
mode, so the same security caveats apply — keep it on a trusted network and never
expose it to the public internet.

```bash
cp .env.example .env        # fill in API key, athlete ID, timezone
docker compose up -d --build
curl http://127.0.0.1:8080/health   # -> {"status":"ok",...}
```

The image is a multi-stage Node 22 Alpine build: it runs as a non-root user, ships a
`/health` HEALTHCHECK, and contains only production dependencies plus the compiled
`build/`. Secrets are loaded from `.env` via compose `env_file`, and the stream cache
is stored in the named volume `intervals-cache`. The compose `environment:` block
forces `MCP_HOST=0.0.0.0` (overriding the local `127.0.0.1` default so the published
port is reachable from the host/network) and `CACHE_DIR=/data/cache/streams` (so a
host-oriented `CACHE_DIR` in `.env` is safely overridden inside the container).

Without compose:

```bash
docker build -t intervals-mcp .
docker run -d --name intervals-mcp -p 8080:8080 \
  --env-file .env -e MCP_TRANSPORT=http -e MCP_HOST=0.0.0.0 \
  -e CACHE_DIR=/data/cache/streams \
  -v intervals-cache:/data/cache/streams intervals-mcp
```

Bridge it to your client (e.g. via `mcp-remote`) using the same steps as HTTP mode
above.

## Let an AI install it

Because this repository is self-describing, you can delegate the setup to an AI
assistant:

1. Give your AI assistant (Claude / Codex) this repository's URL and ask it to read
   `README.md`, this `INSTALL.md`, and `ARCHITECTURE.md`.
2. Ask it to clone the repo, run `npm install`, create `.env` from `.env.example`,
   and run `npm run build`. Provide your API key and athlete ID when prompted (never
   paste secrets into a shared or logged chat you do not control).
3. Ask it to generate the configuration block for your client (Claude Desktop /
   Codex) with your absolute paths filled in.
