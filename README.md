English | [日本語](README.ja.md)

# Intervals.icu MCP Server — for Stryd runners

In plain terms: this lets an AI assistant like Claude read your Intervals.icu
training data and act as an analysis partner — with all the numbers computed by
tested code, not guessed by the AI.

![Dual PMC chart: RSS-based Fitness/Fatigue/Form on top, Stryd LBSS-based load below](docs/images/dual_pmc.jpg)

*Top: power (RSS)-based PMC. Bottom: impact (LBSS)-based PMC — same athlete, two
different loads tracked side by side.*

An [Intervals.icu](https://intervals.icu) MCP (Model Context Protocol) server built
for **Stryd runners** — power-based running analysis (a dual Performance Management
Chart combining RSS and LBSS), designed so the LLM never does the math. Every
deterministic calculation (PMC values, cardiac decoupling, ramp rates) runs
server-side; the AI client (Claude Desktop, Codex, …) focuses on interpreting the
numbers rather than guessing them.

Built to run **locally, for a single athlete (you)** — not as a hosted, multi-user
service.

## What it does

- **Stryd extension (the reason this exists).** Adds a second Performance Management
  Chart computed server-side from **LBSS** (Lower Body Stress Score) via EMA, right
  alongside Intervals.icu's built-in RSS-based PMC. You get a **dual PMC**
  (musculoskeletal load *and* metabolic load), ILR (Impact Loading Rate) trends, and
  weekly / phase-level summaries geared toward ultramarathon-style review. The LBSS
  and ILR custom-field names are configurable (`LBSS_FIELD` / `ILR_FIELD`, defaulting
  to `StrydLBSSv2` / `StrydILR`), so recalibrating or renaming a field takes no code
  changes — see [INSTALL.md](INSTALL.md#setting-up-the-stryd-custom-fields-optional)
  and the
  [field recipes](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/LLM-Agent-Recipes).
  `estimate_critical_impact` reverse-estimates Stryd's Critical Impact directly from
  your Intervals.icu streams and Critical Power (no Stryd API required), keeping LBSS
  calibration self-contained.
- **Core (for any Intervals.icu user).** List and inspect activities, wellness, HRV
  trends, events / planned workouts (read, create, update, and delete), gear / shoe
  lifecycle (list, create, retire, and assign to activities), athlete summaries, and
  stream-level analysis (splits, cardiac decoupling, grade-adjusted pace, and custom
  power/HR zones).

The server provides **data and math only**. It does **not** decide how you should
train — that interpretation comes from a knowledge file *you* write and load into your
AI client. See [`training-knowledge-template/`](training-knowledge-template/).

## Race report

I also wrote a race report on how this tool came to be and how it was field-tested in
the Nara 100 km Ultramarathon:

[From building this tool to testing it in the Nara 100 km Ultramarathon](https://note.com/methylone/n/n6bc221063fe3?hl=en)

## Quick start

Not sure where to start? Paste this repository's URL into Claude (or your AI
assistant of choice) and ask it to walk you through setup — see
[Let an AI install it](INSTALL.md#let-an-ai-install-it) for the two-step version.

Pick the install path that fits your client. Full steps and prerequisites are in
[INSTALL.md](INSTALL.md).

### 1. MCPB bundle — Claude Desktop (easiest)

Download the `.mcpb` bundle from the
[latest release](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/releases),
double-click to install it into Claude Desktop, and fill in the three prompted fields
(Athlete ID, API key, timezone). Your API key is stored in the **OS keychain**, not
in a plaintext file.

### 2. npx — one-line config (Claude Desktop / Codex / any MCP client)

No clone, no build. Point your client at the published npm package:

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

`CACHE_DIR` is optional but recommended under npx: without it, the stream cache lands
in npx's volatile package cache. See [INSTALL.md](INSTALL.md#install-via-npx).

### 3. From source / Docker (development, HTTP mode)

```bash
git clone https://github.com/methylone/Intervals-MCP-Server-with-STRYD.git
cd Intervals-MCP-Server-with-STRYD
npm install
cp .env.example .env      # then fill in your API key, athlete ID, timezone
npm run build
```

Then point your client at `build/index.js` over stdio, or run HTTP / Docker — see
[INSTALL.md](INSTALL.md). New to this? Hand the repo URL to your AI client and ask it
to walk you through installation using the README and INSTALL.md.

## Try it now

Once installed, you don't need a knowledge file or any Stryd custom fields to get
started — just ask. A few things you can try right away:

- *"Summarize my training this week."*
- *"What's my PMC today, and how's my form trending?"*
- *"Show me yesterday's run splits and cardiac decoupling."*

A quick example:

> **You:** What's my PMC today?
>
> **Claude:** Fitness (CTL) is 50, Fatigue (ATL) is 40, so Form (TSB) is +10 — you're
> fresh. Fitness has been climbing steadily over the last three weeks while Fatigue
> has stayed flat, so the current ramp looks sustainable rather than a spike.

Want deeper, personalized coaching that reflects *your* training philosophy? →
[`training-knowledge-template/`](training-knowledge-template/) lets you teach your AI
client how you like to train.

## Command-line use

The same tools are also available from a shell via the `intervals-mcp` CLI (no MCP
client, no LLM) — handy for automation, piping into `jq`, and quick checks. It returns
raw data only; it does **not** apply any training methodology. See
[docs/CLI.md](docs/CLI.md).

## Documentation

- [INSTALL.md](INSTALL.md) — prerequisites and client setup (MCPB / npx / source)
- [docs/CLI.md](docs/CLI.md) — running the tools from a shell
- [ARCHITECTURE.md](ARCHITECTURE.md) — code layout and how to extend it
- [SECURITY.md](SECURITY.md) — **security & privacy model**: what it connects to,
  what it reads/writes, where your key and cache live, HTTP mode
- [ROADMAP.md](ROADMAP.md) — what's planned next
- [BACKGROUND.md](BACKGROUND.md) — why this exists and the design principles behind it
- [`training-knowledge-template/`](training-knowledge-template/) — build your own
  analysis knowledge for your AI client

## Security & privacy

This server connects to **one** host (intervals.icu), limits account writes to
**planned calendar events, gear management / shoe assignment, and the LBSS CI table**
(never modifying recorded activity streams/metrics or wellness data; disable all
writes with `READ_ONLY=true`), never logs your API key, and sends **no telemetry**.
The HTTP transport has **no application-layer authentication** — run locally over
stdio (or MCPB / npx) for personal use and never expose HTTP mode to the public
internet. Full details — write tool list, cache contents, key blast radius, HTTP host
binding, build verification, and uninstall — are in [SECURITY.md](SECURITY.md).

## Contributing

Forks are welcome — take it and make it yours. Pull requests are not actively
maintained, so please fork freely rather than expecting timely reviews.

## License

[AGPL-3.0-or-later](LICENSE). In short: you're free to use, modify, and run this,
including commercially — but if you distribute it or run a modified version as a
network service, you must release your source under the same license. It cannot be
turned into a closed, proprietary product.
