import { readFile } from "fs/promises";
import { basename } from "path";
import type { ParsedSession } from "./types.js";

// ── Old format (pre-Oct 2025) ──
// Line 1: {id, timestamp, instructions, git}
// Lines 2+: {record_type: "state"} | {type: "message", role, content} | {type: "function_call"} etc.

// ── New format (Oct 2025+) ──
// Each line: {timestamp, type: "session_meta"|"response_item"|"event_msg"|"turn_context", payload}

interface OldFormatMeta {
  id: string;
  timestamp: string;
  instructions?: string | null;
  git?: {
    commit_hash?: string;
    branch?: string;
    repository_url?: string;
  };
}

interface OldFormatEvent {
  record_type?: string;
  type?: string;
  role?: string;
  name?: string;
  content?: Array<{ type: string; text?: string }>;
  arguments?: string;
  output?: string;
  summary?: Array<{ type: string; text?: string }>;
}

function parseOldFormat(lines: string[], filePath: string): ParsedSession | null {
  if (lines.length === 0) return null;

  let meta: OldFormatMeta;
  try {
    meta = JSON.parse(lines[0]);
  } catch {
    return null;
  }

  if (!meta.id) return null;

  const events: OldFormatEvent[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    try {
      events.push(JSON.parse(lines[i]));
    } catch {
      // skip
    }
  }

  // Extract project from file path (cwd is in environment_context in user messages)
  let projectPath = "";
  for (const evt of events) {
    if (evt.type === "message" && evt.role === "user" && evt.content) {
      for (const c of evt.content) {
        if (c.text) {
          const cwdMatch = c.text.match(/<cwd>([^<]+)<\/cwd>/);
          if (cwdMatch) {
            projectPath = cwdMatch[1];
            break;
          }
        }
      }
      if (projectPath) break;
    }
  }

  const userMessages: string[] = [];
  const assistantMessages: string[] = [];
  let toolCallCount = 0;
  const transcriptParts: string[] = [];

  for (const evt of events) {
    if (evt.record_type === "state") continue;

    if (evt.type === "message" && evt.role === "user" && evt.content) {
      for (const c of evt.content) {
        if (c.text && !c.text.startsWith("<user_instructions>") && !c.text.startsWith("<environment_context>")) {
          userMessages.push(c.text);
          transcriptParts.push(`USER: ${c.text}`);
        }
      }
    }

    if (evt.type === "message" && evt.role === "assistant" && evt.content) {
      for (const c of evt.content) {
        if (c.text) {
          assistantMessages.push(c.text);
          transcriptParts.push(`ASSISTANT: ${c.text}`);
        }
      }
    }

    if (evt.type === "function_call" && evt.name) {
      toolCallCount++;
      const args = evt.arguments ? evt.arguments.substring(0, 200) : "";
      transcriptParts.push(`TOOL_CALL: ${evt.name}(${args})`);
    }

    if (evt.type === "function_call_output" && evt.output) {
      transcriptParts.push(`TOOL_OUTPUT: ${evt.output.substring(0, 300)}`);
    }
  }

  // Approximate timestamps from meta
  const startTime = meta.timestamp;
  // Use file modification or estimate duration
  const endTime = meta.timestamp; // We'll estimate from file path
  const durationMinutes = events.length > 10 ? events.length * 0.1 : 0; // rough estimate

  return {
    id: meta.id,
    filePath,
    projectPath: projectPath || "unknown",
    projectName: projectPath ? basename(projectPath) : "unknown",
    startTime,
    endTime,
    durationMinutes,
    model: "unknown", // old format doesn't store model
    modelProvider: "openai",
    cliVersion: "pre-0.40",
    gitBranch: meta.git?.branch,
    gitRepo: meta.git?.repository_url,
    userMessageCount: userMessages.length,
    assistantMessageCount: assistantMessages.length,
    toolCallCount,
    totalTokens: 0,
    transcript: transcriptParts.join("\n"),
  };
}

// ── New format parser ──

function parseNewFormat(lines: string[], filePath: string): ParsedSession | null {
  interface Event {
    timestamp: string;
    type: string;
    payload: Record<string, unknown>;
  }

  const events: Event[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // skip
    }
  }

  if (events.length === 0) return null;

  // Extract session_meta
  const metaEvent = events.find((e) => e.type === "session_meta");
  if (!metaEvent) return null;
  const meta = metaEvent.payload as Record<string, unknown>;

  // Extract model from first turn_context
  const turnCtx = events.find((e) => e.type === "turn_context");
  const model = turnCtx ? String((turnCtx.payload as Record<string, unknown>).model || "unknown") : "unknown";

  // Timestamps
  const startTime = events[0].timestamp;
  const endTime = events[events.length - 1].timestamp;
  const durationMs = new Date(endTime).getTime() - new Date(startTime).getTime();
  const durationMinutes = durationMs / 60000;

  const userMessages: string[] = [];
  const assistantMessages: string[] = [];
  let toolCallCount = 0;
  let totalTokens = 0;
  const transcriptParts: string[] = [];

  for (const event of events) {
    if (event.type === "event_msg") {
      const p = event.payload as Record<string, unknown>;
      if (p.type === "user_message" && p.message) {
        userMessages.push(String(p.message));
        transcriptParts.push(`USER: ${p.message}`);
      }
      if (p.type === "agent_message" && p.message) {
        assistantMessages.push(String(p.message));
        transcriptParts.push(`ASSISTANT: ${p.message}`);
      }
      if (p.type === "agent_reasoning" && p.text) {
        transcriptParts.push(`REASONING: ${p.text}`);
      }
      if (p.type === "token_count") {
        const info = p.info as Record<string, unknown> | undefined;
        if (info?.total_token_usage) {
          const usage = info.total_token_usage as Record<string, number>;
          totalTokens = Math.max(totalTokens, usage.total_tokens || 0);
        }
      }
    }
    if (event.type === "response_item") {
      const p = event.payload as Record<string, unknown>;
      if (p.type === "function_call" && p.name) {
        toolCallCount++;
        const args = p.arguments ? String(p.arguments).substring(0, 200) : "";
        transcriptParts.push(`TOOL_CALL: ${p.name}(${args})`);
      }
      if (p.type === "function_call_output" && p.output) {
        transcriptParts.push(`TOOL_OUTPUT: ${String(p.output).substring(0, 300)}`);
      }
    }
  }

  const cwd = String(meta.cwd || "");
  const git = meta.git as Record<string, string> | undefined;

  return {
    id: String(meta.id || ""),
    filePath,
    projectPath: cwd,
    projectName: cwd ? basename(cwd) : "unknown",
    startTime,
    endTime,
    durationMinutes,
    model,
    modelProvider: String(meta.model_provider || "openai"),
    cliVersion: String(meta.cli_version || "unknown"),
    gitBranch: git?.branch,
    gitRepo: git?.repository_url,
    userMessageCount: userMessages.length,
    assistantMessageCount: assistantMessages.length,
    toolCallCount,
    totalTokens,
    transcript: transcriptParts.join("\n"),
  };
}

/**
 * Parse a single JSONL session file into a structured ParsedSession.
 * Handles both old format (pre-Oct 2025) and new format.
 */
export async function parseSession(filePath: string): Promise<ParsedSession | null> {
  const raw = await readFile(filePath, "utf-8");
  const lines = raw.trim().split("\n");
  if (lines.length === 0) return null;

  // Detect format by checking first line
  let firstLine: Record<string, unknown>;
  try {
    firstLine = JSON.parse(lines[0]);
  } catch {
    return null;
  }

  // New format has { timestamp, type, payload }
  if (firstLine.type === "session_meta" && firstLine.payload) {
    return parseNewFormat(lines, filePath);
  }

  // Old format has { id, timestamp, instructions, git } at top level
  if (firstLine.id && !firstLine.type) {
    return parseOldFormat(lines, filePath);
  }

  return null;
}
