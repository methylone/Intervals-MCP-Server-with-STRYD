English | [日本語](README.ja.md)

# Training Knowledge Template

This MCP server provides Intervals.icu data and deterministic calculations
(PMC, cardiac decoupling, HRV trends, etc.). **It does not interpret your
training.** Interpretation is handled by your AI client (Claude Desktop, Codex,
etc.) reading a knowledge file that you write yourself.

This folder is a *template*: empty scaffolding for you to fill in. None of the
files here contain a real training methodology or anyone's personal numbers.

## How to use it

1. Copy each `*.example.md` file, remove `.example` from the filename, and fill
   it in with **your own** details.
2. Load the completed files as background knowledge in your AI client (for
   example, add them to a Claude Project or paste them into your conversation
   context).
3. Ask your client to analyze your Intervals.icu data using this server's tools.

## How I built mine (one example)

I read a coaching book for my sport (for example, *Training Essentials for
Ultrarunning*), distilled the principles that actually mattered for my own
training **into a Markdown file in my own words**, and gave that file to the AI
as background knowledge. I did the same for my zones/thresholds and my current
race plan.

Do the same with whatever methodology you follow. **Write it in your own words
— never paste copyrighted text from a book or article.** The AI works well from
your own notes and does not need the source material verbatim.

## Files

- [`athlete_config.example.md`](athlete_config.example.md) — your zones, thresholds, data sources, and wellness-scale conventions
- [`methodology.example.md`](methodology.example.md) — your training principles and periodization, in your own words
- [`plan.example.md`](plan.example.md) — your current training block, goal event, and constraints
