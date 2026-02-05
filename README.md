# codex-insights

Generate usage insights from your [Codex CLI](https://github.com/openai/codex) sessions — inspired by Claude Code's `/insights` command.

Scans all your Codex sessions, extracts structured facets using an LLM, aggregates stats, and generates a rich self-contained HTML report.

## How It Works

1. **Scans** `~/.codex/sessions/` for all JSONL session files
2. **Parses** each session to extract metadata (project, duration, messages, model, etc.)
3. **Extracts facets** per session using an LLM (goals, satisfaction, friction, outcomes) — results are cached in `~/.codex/usage-data/facets/`
4. **Aggregates** stats across all qualifying sessions
5. **Runs 7 analysis prompts**: project areas, interaction style, what works, friction, suggestions, future opportunities, fun moments
6. **Generates** a self-contained HTML report at `~/.codex/usage-data/report.html`

## Requirements

- Node.js 18+
- An OpenAI API key (set `OPENAI_API_KEY` env var)
- Codex CLI sessions in `~/.codex/sessions/`

## Setup

```bash
cd codex-insights
npm install
```

## Usage

```bash
# Run insights generation
OPENAI_API_KEY=sk-... npm run insights

# Or with tsx directly
OPENAI_API_KEY=sk-... npx tsx src/index.ts
```

The report will be generated at `~/.codex/usage-data/report.html`. Open it in a browser.

## Session Filtering

Sessions must have:
- ≥ 2 user messages
- ≥ 1 minute duration

Warmup/minimal sessions are excluded from aggregated stats.

## Caching

Facets are cached per session in `~/.codex/usage-data/facets/<session_id>.json`. Delete the cache dir to force re-extraction:

```bash
rm -rf ~/.codex/usage-data/facets/
```

## Report Sections

- **Stats Overview** — sessions, messages, hours, tokens
- **Models & Projects** — which models and projects you use most
- **Goals & Outcomes** — what you work on and how well it goes
- **Satisfaction & Strengths** — how happy you are and what the AI does well
- **Project Areas** — LLM-identified areas of work
- **Interaction Style** — how you use the tool
- **What Works** — your best workflows
- **Friction Points** — where things go wrong
- **Suggestions** — AGENTS.md additions, features to try, usage patterns
- **On the Horizon** — future opportunities
- **Memorable Moment** — something fun from your sessions

## Stack

- TypeScript + tsx
- OpenAI API (gpt-4.1-mini for analysis)
- Codex CLI JSONL session format
