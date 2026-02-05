import { writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { homedir } from "os";
import type { AggregatedData, AnalysisResults } from "./types.js";

const REPORT_PATH = join(homedir(), ".codex", "usage-data", "report.html");

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function boldMarkdown(text: string): string {
  // Convert **bold** to <strong>
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

function buildBarChart(data: Record<string, number>, color: string, maxBars = 10): string {
  const entries = Object.entries(data)
    .filter(([, v]) => v > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, maxBars);

  if (entries.length === 0) return "<p class='empty'>No data</p>";

  const maxVal = entries[0][1];

  return entries
    .map(([label, val]) => {
      const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;
      const displayLabel = label.replace(/_/g, " ");
      return `<div class="bar-row">
        <span class="bar-label">${escapeHtml(displayLabel)}</span>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
        <span class="bar-value">${val}</span>
      </div>`;
    })
    .join("\n");
}

function safe(obj: unknown): Record<string, unknown> {
  return (obj && typeof obj === "object" ? obj : {}) as Record<string, unknown>;
}

function safeArr(obj: unknown): unknown[] {
  return Array.isArray(obj) ? obj : [];
}

export async function generateReport(
  data: AggregatedData,
  analysis: AnalysisResults
): Promise<string> {
  const now = new Date().toISOString().split("T")[0];

  // Safely access analysis results
  const projectAreas = safe(analysis.project_areas);
  const interactionStyle = safe(analysis.interaction_style);
  const whatWorks = safe(analysis.what_works);
  const frictionAnalysis = safe(analysis.friction_analysis);
  const suggestions = safe(analysis.suggestions);
  const onTheHorizon = safe(analysis.on_the_horizon);
  const funEnding = safe(analysis.fun_ending);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Codex CLI Insights Report</title>
<style>
  :root {
    --bg: #0d1117;
    --card: #161b22;
    --border: #30363d;
    --text: #e6edf3;
    --text-dim: #8b949e;
    --accent: #58a6ff;
    --green: #3fb950;
    --orange: #d29922;
    --red: #f85149;
    --purple: #bc8cff;
    --pink: #f778ba;
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.6;
    padding: 2rem;
    max-width: 1100px;
    margin: 0 auto;
  }

  h1 {
    font-size: 2.2rem;
    margin-bottom: 0.3rem;
    background: linear-gradient(90deg, var(--accent), var(--purple));
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }

  .subtitle {
    color: var(--text-dim);
    font-size: 1rem;
    margin-bottom: 2rem;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
    margin-bottom: 2rem;
  }

  .stat-card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 1.2rem;
    text-align: center;
  }

  .stat-value {
    font-size: 2rem;
    font-weight: 700;
    color: var(--accent);
  }

  .stat-label {
    color: var(--text-dim);
    font-size: 0.85rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .section {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 1.5rem;
    margin-bottom: 1.5rem;
  }

  .section h2 {
    font-size: 1.4rem;
    margin-bottom: 1rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .section h3 {
    font-size: 1.1rem;
    margin: 1rem 0 0.5rem;
    color: var(--accent);
  }

  .bar-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.4rem;
  }

  .bar-label {
    min-width: 160px;
    font-size: 0.85rem;
    color: var(--text-dim);
    text-transform: capitalize;
  }

  .bar-track {
    flex: 1;
    height: 20px;
    background: var(--bg);
    border-radius: 4px;
    overflow: hidden;
  }

  .bar-fill {
    height: 100%;
    border-radius: 4px;
    transition: width 0.3s;
  }

  .bar-value {
    min-width: 30px;
    text-align: right;
    font-size: 0.85rem;
    font-weight: 600;
  }

  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
  }

  @media (max-width: 768px) {
    .two-col { grid-template-columns: 1fr; }
    body { padding: 1rem; }
  }

  p { margin-bottom: 0.8rem; }
  p.empty { color: var(--text-dim); font-style: italic; }

  .narrative { line-height: 1.8; }
  .narrative strong { color: var(--accent); }

  .workflow-card, .friction-card, .suggestion-card, .opportunity-card {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 1rem;
    margin-bottom: 0.8rem;
  }

  .workflow-card h4, .friction-card h4, .suggestion-card h4, .opportunity-card h4 {
    font-size: 1rem;
    margin-bottom: 0.4rem;
  }

  .workflow-card p, .friction-card p, .suggestion-card p, .opportunity-card p {
    font-size: 0.9rem;
    color: var(--text-dim);
    margin-bottom: 0.3rem;
  }

  .example {
    font-size: 0.85rem;
    color: var(--text-dim);
    padding-left: 1rem;
    border-left: 2px solid var(--border);
    margin: 0.3rem 0;
  }

  code, .code-block {
    font-family: "SF Mono", "Fira Code", monospace;
    background: var(--bg);
    border: 1px solid var(--border);
    padding: 0.2rem 0.4rem;
    border-radius: 4px;
    font-size: 0.85rem;
  }

  .code-block {
    display: block;
    padding: 0.8rem;
    margin: 0.5rem 0;
    white-space: pre-wrap;
    overflow-x: auto;
  }

  .fun-box {
    background: linear-gradient(135deg, #1a1b26, #24283b);
    border: 1px solid var(--purple);
    border-radius: 12px;
    padding: 1.5rem;
    margin-bottom: 1.5rem;
    text-align: center;
  }

  .fun-box h2 { justify-content: center; color: var(--pink); }
  .fun-box .headline { font-size: 1.2rem; font-style: italic; margin-bottom: 0.5rem; }
  .fun-box .detail { color: var(--text-dim); font-size: 0.9rem; }

  .tag {
    display: inline-block;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 0.2rem 0.7rem;
    font-size: 0.8rem;
    margin: 0.2rem;
    color: var(--text-dim);
  }

  .footer {
    text-align: center;
    color: var(--text-dim);
    font-size: 0.8rem;
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }
</style>
</head>
<body>

<h1>⚡ Codex CLI Insights</h1>
<p class="subtitle">Usage analysis from ${escapeHtml(data.date_range.start)} to ${escapeHtml(data.date_range.end)} · Generated ${now}</p>

<!-- Stats Grid -->
<div class="stats-grid">
  <div class="stat-card">
    <div class="stat-value">${formatNumber(data.total_sessions)}</div>
    <div class="stat-label">Sessions</div>
  </div>
  <div class="stat-card">
    <div class="stat-value">${formatNumber(data.total_messages)}</div>
    <div class="stat-label">Messages</div>
  </div>
  <div class="stat-card">
    <div class="stat-value">${data.total_duration_hours.toFixed(1)}</div>
    <div class="stat-label">Hours</div>
  </div>
  <div class="stat-card">
    <div class="stat-value">${formatNumber(data.total_tokens)}</div>
    <div class="stat-label">Tokens</div>
  </div>
</div>

<!-- Models & Projects -->
<div class="two-col">
  <div class="section">
    <h2>🤖 Models Used</h2>
    ${buildBarChart(data.models_used, "var(--accent)")}
  </div>
  <div class="section">
    <h2>📂 Projects</h2>
    ${buildBarChart(data.projects, "var(--purple)")}
  </div>
</div>

<!-- Goals & Outcomes -->
<div class="two-col">
  <div class="section">
    <h2>🎯 What You Work On</h2>
    ${buildBarChart(data.goal_breakdown, "var(--green)")}
  </div>
  <div class="section">
    <h2>📊 Outcomes</h2>
    ${buildBarChart(data.outcomes_breakdown, "var(--accent)")}
  </div>
</div>

<!-- Satisfaction & Friction -->
<div class="two-col">
  <div class="section">
    <h2>😊 Satisfaction</h2>
    ${buildBarChart(data.satisfaction_breakdown, "var(--green)")}
  </div>
  <div class="section">
    <h2>⚡ Strengths</h2>
    ${buildBarChart(data.strengths_breakdown, "var(--purple)")}
  </div>
</div>

<!-- Project Areas -->
<div class="section">
  <h2>🗺️ Project Areas</h2>
  ${safeArr((projectAreas as Record<string, unknown>).areas)
    .map((a: unknown) => {
      const area = a as Record<string, unknown>;
      return `<div class="workflow-card">
        <h4>${escapeHtml(String(area.name || ""))} <span class="tag">${area.session_count || 0} sessions</span></h4>
        <p>${escapeHtml(String(area.description || ""))}</p>
      </div>`;
    })
    .join("\n")}
</div>

<!-- Interaction Style -->
<div class="section">
  <h2>🎨 Your Interaction Style</h2>
  <div class="narrative">${boldMarkdown(String(interactionStyle.narrative || ""))}</div>
  ${interactionStyle.key_pattern ? `<p style="margin-top:1rem;color:var(--accent);font-weight:600">💡 ${escapeHtml(String(interactionStyle.key_pattern))}</p>` : ""}
</div>

<!-- What Works -->
<div class="section">
  <h2>✨ What's Working Well</h2>
  <p>${escapeHtml(String((whatWorks as Record<string, unknown>).intro || ""))}</p>
  ${safeArr((whatWorks as Record<string, unknown>).impressive_workflows)
    .map((w: unknown) => {
      const wf = w as Record<string, unknown>;
      return `<div class="workflow-card">
        <h4>🏆 ${escapeHtml(String(wf.title || ""))}</h4>
        <p>${escapeHtml(String(wf.description || ""))}</p>
      </div>`;
    })
    .join("\n")}
</div>

<!-- Friction -->
<div class="section">
  <h2>🔧 Friction Points</h2>
  <p>${escapeHtml(String((frictionAnalysis as Record<string, unknown>).intro || ""))}</p>
  ${buildBarChart(data.friction_breakdown, "var(--orange)")}
  ${safeArr((frictionAnalysis as Record<string, unknown>).categories)
    .map((c: unknown) => {
      const cat = c as Record<string, unknown>;
      const examples = safeArr(cat.examples);
      return `<div class="friction-card">
        <h4>⚠️ ${escapeHtml(String(cat.category || ""))}</h4>
        <p>${escapeHtml(String(cat.description || ""))}</p>
        ${examples.map((e: unknown) => `<div class="example">${escapeHtml(String(e))}</div>`).join("\n")}
      </div>`;
    })
    .join("\n")}
</div>

<!-- Suggestions -->
<div class="section">
  <h2>💡 Suggestions</h2>

  <h3>📝 AGENTS.md Additions</h3>
  ${safeArr((suggestions as Record<string, unknown>).agents_md_additions)
    .map((s: unknown) => {
      const sug = s as Record<string, unknown>;
      return `<div class="suggestion-card">
        <p><strong>${escapeHtml(String(sug.addition || ""))}</strong></p>
        <p>${escapeHtml(String(sug.why || ""))}</p>
        <p class="example">${escapeHtml(String(sug.prompt_scaffold || ""))}</p>
      </div>`;
    })
    .join("\n")}

  <h3>🚀 Features to Try</h3>
  ${safeArr((suggestions as Record<string, unknown>).features_to_try)
    .map((f: unknown) => {
      const feat = f as Record<string, unknown>;
      return `<div class="suggestion-card">
        <h4>${escapeHtml(String(feat.feature || ""))}</h4>
        <p>${escapeHtml(String(feat.why_for_you || ""))}</p>
        ${feat.example_code ? `<div class="code-block">${escapeHtml(String(feat.example_code))}</div>` : ""}
      </div>`;
    })
    .join("\n")}

  <h3>📋 Usage Patterns</h3>
  ${safeArr((suggestions as Record<string, unknown>).usage_patterns)
    .map((u: unknown) => {
      const up = u as Record<string, unknown>;
      return `<div class="suggestion-card">
        <h4>${escapeHtml(String(up.title || ""))}</h4>
        <p>${escapeHtml(String(up.detail || ""))}</p>
        ${up.copyable_prompt ? `<div class="code-block">${escapeHtml(String(up.copyable_prompt))}</div>` : ""}
      </div>`;
    })
    .join("\n")}
</div>

<!-- On the Horizon -->
<div class="section">
  <h2>🔮 On the Horizon</h2>
  <p>${escapeHtml(String((onTheHorizon as Record<string, unknown>).intro || ""))}</p>
  ${safeArr((onTheHorizon as Record<string, unknown>).opportunities)
    .map((o: unknown) => {
      const opp = o as Record<string, unknown>;
      return `<div class="opportunity-card">
        <h4>🌟 ${escapeHtml(String(opp.title || ""))}</h4>
        <p>${escapeHtml(String(opp.whats_possible || ""))}</p>
        <p>${escapeHtml(String(opp.how_to_try || ""))}</p>
        ${opp.copyable_prompt ? `<div class="code-block">${escapeHtml(String(opp.copyable_prompt))}</div>` : ""}
      </div>`;
    })
    .join("\n")}
</div>

<!-- Fun Ending -->
<div class="fun-box">
  <h2>🎬 Memorable Moment</h2>
  <p class="headline">"${escapeHtml(String(funEnding.headline || ""))}"</p>
  <p class="detail">${escapeHtml(String(funEnding.detail || ""))}</p>
</div>

<div class="footer">
  Generated by codex-insights · ${data.total_sessions} sessions analyzed · ${now}
</div>

</body>
</html>`;

  await mkdir(dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, html);
  return REPORT_PATH;
}
