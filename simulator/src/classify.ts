import { classifyDeterministic } from "./classifier.js";
import { classifyWithClaude, type ClaudeOptions } from "./claude.js";
import type { Classification, Email } from "./types.js";

/**
 * Deterministic classifier first. When Claude is enabled it takes over, and a
 * disagreement between the two sends the item to a human with the review flag.
 * Any Claude failure falls back to the deterministic result.
 */
export async function classify(email: Email, claude?: ClaudeOptions): Promise<Classification> {
  const base = classifyDeterministic(email);
  if (!claude) return base;
  const fromClaude = await classifyWithClaude(email, claude);
  if (!fromClaude) return { ...base, source: "deterministic-fallback" };
  const disagrees = fromClaude.category !== base.category;
  return {
    ...fromClaude,
    signals: [...base.signals, ...fromClaude.signals, ...(disagrees ? ["disagreement:deterministic said " + base.category] : [])],
    needsReview: fromClaude.needsReview || disagrees
  };
}
