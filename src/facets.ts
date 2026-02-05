import { readFile, writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import type { ParsedSession, SessionFacets } from "./types.js";
import { llmJsonCall, summarizeChunk } from "./llm.js";

const FACETS_DIR = join(homedir(), ".codex", "usage-data", "facets");
const MAX_TRANSCRIPT_CHARS = 30000;
const CHUNK_SIZE = 25000;

const FACET_PROMPT = `Analyze this Codex CLI session and extract structured facets.

CRITICAL GUIDELINES:

1. **goal_categories**: Count ONLY what the USER explicitly asked for.
   - DO NOT count the agent's autonomous codebase exploration
   - DO NOT count work the agent decided to do on its own
   - ONLY count when user says "can you...", "please...", "I need...", "let's..."

2. **user_satisfaction_counts**: Base ONLY on explicit user signals.
   - "Yay!", "great!", "perfect!" → happy
   - "thanks", "looks good", "that works" → satisfied
   - "ok, now let's..." (continuing without complaint) → likely_satisfied
   - "that's not right", "try again" → dissatisfied
   - "this is broken", "I give up" → frustrated

3. **friction_counts**: Be specific about what went wrong.
   - misunderstood_request: Agent interpreted incorrectly
   - wrong_approach: Right goal, wrong solution method
   - buggy_code: Code didn't work correctly
   - user_rejected_action: User said no/stop to a tool call
   - excessive_changes: Over-engineered or changed too much

4. If very short or just warmup, use warmup_minimal for goal_category

RESPOND WITH ONLY A VALID JSON OBJECT matching this schema:
{
  "session_id": "string",
  "goal_categories": {
    "debug_investigate": 0, "implement_feature": 0, "fix_bug": 0,
    "write_script_tool": 0, "refactor_code": 0, "configure_system": 0,
    "create_pr_commit": 0, "analyze_data": 0, "understand_codebase": 0,
    "write_tests": 0, "write_docs": 0, "deploy_infra": 0, "warmup_minimal": 0
  },
  "strengths": {
    "fast_accurate_search": 0, "correct_code_edits": 0, "good_explanations": 0,
    "proactive_help": 0, "multi_file_changes": 0, "handled_complexity": 0,
    "good_debugging": 0
  },
  "friction_counts": {
    "misunderstood_request": 0, "wrong_approach": 0, "buggy_code": 0,
    "user_rejected_action": 0, "claude_got_blocked": 0, "user_stopped_early": 0,
    "wrong_file_or_location": 0, "excessive_changes": 0, "slow_or_verbose": 0,
    "tool_failed": 0, "user_unclear": 0, "external_issue": 0
  },
  "user_satisfaction_counts": {
    "frustrated": 0, "dissatisfied": 0, "likely_satisfied": 0,
    "satisfied": 0, "happy": 0, "unsure": 0
  },
  "session_type": "single_task|multi_task|iterative_refinement|exploration|quick_question",
  "outcomes": {
    "fully_achieved": 0, "mostly_achieved": 0, "partially_achieved": 0,
    "not_achieved": 0, "unclear_from_transcript": 0
  },
  "helpfulness": "unhelpful|slightly_helpful|moderately_helpful|very_helpful|essential",
  "brief_summary": "1-2 sentence summary of the session"
}

Only include non-zero counts. Set session_type and helpfulness to exactly one value.`;

/**
 * Load cached facets or return null.
 */
async function loadCachedFacets(sessionId: string): Promise<SessionFacets | null> {
  const cachePath = join(FACETS_DIR, `${sessionId}.json`);
  if (!existsSync(cachePath)) return null;
  try {
    const raw = await readFile(cachePath, "utf-8");
    return JSON.parse(raw) as SessionFacets;
  } catch {
    return null;
  }
}

/**
 * Save facets to cache.
 */
async function saveFacets(facets: SessionFacets): Promise<void> {
  await mkdir(FACETS_DIR, { recursive: true });
  const cachePath = join(FACETS_DIR, `${facets.session_id}.json`);
  await writeFile(cachePath, JSON.stringify(facets, null, 2));
}

/**
 * Prepare transcript for LLM: summarize in chunks if too long.
 */
async function prepareTranscript(session: ParsedSession): Promise<string> {
  let transcript = session.transcript;

  if (transcript.length <= MAX_TRANSCRIPT_CHARS) {
    return transcript;
  }

  // Split into chunks and summarize each
  const chunks: string[] = [];
  for (let i = 0; i < transcript.length; i += CHUNK_SIZE) {
    chunks.push(transcript.slice(i, i + CHUNK_SIZE));
  }

  console.log(`    📝 Summarizing ${chunks.length} chunks for long session...`);
  const summaries: string[] = [];
  for (const chunk of chunks) {
    const summary = await summarizeChunk(chunk);
    summaries.push(summary);
  }

  return summaries.join("\n\n---\n\n");
}

/**
 * Extract facets for a single session. Uses cache if available.
 */
export async function extractFacets(session: ParsedSession): Promise<SessionFacets> {
  // Check cache
  const cached = await loadCachedFacets(session.id);
  if (cached) return cached;

  const transcript = await prepareTranscript(session);

  const userContent = `SESSION METADATA:
- Session ID: ${session.id}
- Project: ${session.projectName} (${session.projectPath})
- Duration: ${session.durationMinutes.toFixed(1)} minutes
- Model: ${session.model}
- User messages: ${session.userMessageCount}
- Tool calls: ${session.toolCallCount}
- Git branch: ${session.gitBranch || "unknown"}

TRANSCRIPT:
${transcript}`;

  const facets = await llmJsonCall<SessionFacets>(FACET_PROMPT, userContent);
  facets.session_id = session.id;

  await saveFacets(facets);
  return facets;
}

/**
 * Extract facets for multiple sessions with concurrency control.
 */
export async function extractAllFacets(
  sessions: ParsedSession[],
  concurrency = 10
): Promise<SessionFacets[]> {
  const results: SessionFacets[] = [];
  const queue = [...sessions];
  let completed = 0;

  async function worker() {
    while (queue.length > 0) {
      const session = queue.shift()!;
      try {
        const facets = await extractFacets(session);
        results.push(facets);
        completed++;
        if (completed % 10 === 0 || completed === sessions.length) {
          console.log(`  ✅ ${completed}/${sessions.length} sessions processed`);
        }
      } catch (err) {
        completed++;
        console.warn(`  ⚠ Failed to extract facets for ${session.id}: ${err}`);
      }
    }
  }

  const effectiveConcurrency = Math.min(concurrency, sessions.length, 3);
  const workers = Array.from({ length: effectiveConcurrency }, () => worker());
  await Promise.all(workers);

  return results;
}
