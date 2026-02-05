import { glob } from "glob";
import { homedir } from "os";
import { join } from "path";

/**
 * Scan ~/.codex/sessions/ for all JSONL session files.
 */
export async function scanSessionFiles(): Promise<string[]> {
  const sessionsDir = join(homedir(), ".codex", "sessions");
  const pattern = join(sessionsDir, "**", "rollout-*.jsonl");
  const files = await glob(pattern);
  return files.sort();
}
