// ── Session JSONL event types ──

export interface SessionMetaPayload {
  id: string;
  timestamp: string;
  cwd: string;
  originator: string;
  cli_version: string;
  instructions?: string;
  source?: string;
  model_provider?: string;
  git?: {
    commit_hash?: string;
    branch?: string;
    repository_url?: string;
  };
}

export interface TurnContextPayload {
  cwd: string;
  approval_policy: string;
  sandbox_policy?: { mode: string };
  model: string;
  effort?: string;
  summary?: string;
}

export interface EventMsgPayload {
  type: string;
  message?: string;
  text?: string;
  info?: {
    total_token_usage?: {
      input_tokens: number;
      cached_input_tokens: number;
      output_tokens: number;
      reasoning_output_tokens: number;
      total_tokens: number;
    };
    model_context_window?: number;
  };
}

export interface ResponseItemPayload {
  type: string; // "message" | "function_call" | "function_call_output" | "reasoning"
  role?: string; // "user" | "assistant" | "developer"
  name?: string; // function name for function_call
  arguments?: string;
  call_id?: string;
  output?: string;
  content?: Array<{
    type: string;
    text?: string;
  }>;
  summary?: Array<{
    type: string;
    text?: string;
  }>;
}

export interface SessionEvent {
  timestamp: string;
  type: "session_meta" | "response_item" | "event_msg" | "turn_context" | "compacted";
  payload: SessionMetaPayload | TurnContextPayload | EventMsgPayload | ResponseItemPayload | Record<string, unknown>;
}

// ── Parsed session ──

export interface ParsedSession {
  id: string;
  filePath: string;
  projectPath: string;
  projectName: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  model: string;
  modelProvider: string;
  cliVersion: string;
  gitBranch?: string;
  gitRepo?: string;
  userMessageCount: number;
  assistantMessageCount: number;
  toolCallCount: number;
  totalTokens: number;
  // The transcript (user + assistant messages, summarized if long)
  transcript: string;
}

// ── Facets (per-session LLM extraction) ──

export interface SessionFacets {
  session_id: string;
  goal_categories: Record<string, number>;
  strengths: Record<string, number>;
  friction_counts: Record<string, number>;
  user_satisfaction_counts: Record<string, number>;
  session_type: string;
  outcomes: Record<string, number>;
  helpfulness: string;
  brief_summary: string;
}

// ── Aggregated data ──

export interface AggregatedData {
  total_sessions: number;
  total_messages: number;
  total_duration_hours: number;
  total_tokens: number;
  date_range: { start: string; end: string };
  models_used: Record<string, number>;
  projects: Record<string, number>;
  goal_breakdown: Record<string, number>;
  satisfaction_breakdown: Record<string, number>;
  friction_breakdown: Record<string, number>;
  outcomes_breakdown: Record<string, number>;
  strengths_breakdown: Record<string, number>;
  session_summaries: string[];
}

// ── Analysis results ──

export interface AnalysisResults {
  project_areas: unknown;
  interaction_style: unknown;
  what_works: unknown;
  friction_analysis: unknown;
  suggestions: unknown;
  on_the_horizon: unknown;
  fun_ending: unknown;
}
