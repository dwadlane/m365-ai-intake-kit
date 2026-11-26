import { classify } from "./classify.js";
import type { ClaudeOptions } from "./claude.js";
import { createDraft } from "./drafts.js";
import { enqueue, resolveItem } from "./queue.js";
import { buildSummary, type DailySummary } from "./summary.js";
import {
  DEFAULT_QUEUE_OPTIONS,
  type Category,
  type Classification,
  type Email,
  type QueueItem,
  type QueueOptions,
  type ReplyDraft,
  type ReviewerDecision
} from "./types.js";

export interface PipelineInput {
  emails: Email[];
  decisions: Record<string, ReviewerDecision>;
  /** The simulated clock: when the daily summary flow runs. */
  now: string;
  claude?: ClaudeOptions;
  queueOptions?: QueueOptions;
}

export interface PipelineResult {
  classified: { email: Email; classification: Classification }[];
  queue: QueueItem[];
  drafts: ReplyDraft[];
  summary: DailySummary;
}

export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const classified: PipelineResult["classified"] = [];
  const totals: Record<Category, number> = { quote: 0, booking: 0, complaint: 0, spam: 0 };
  const queue: QueueItem[] = [];
  const drafts: ReplyDraft[] = [];

  for (const email of input.emails) {
    const classification = await classify(email, input.claude);
    classified.push({ email, classification });
    totals[classification.category] += 1;

    const item = enqueue(email, classification);
    if (!item) continue;
    const resolved = resolveItem(item, input.now, input.decisions[email.id], input.queueOptions ?? DEFAULT_QUEUE_OPTIONS);
    queue.push(resolved);
    const draft = createDraft(resolved);
    if (draft) drafts.push(draft);
  }

  const summary = buildSummary(input.now.slice(0, 10), input.now, totals, queue);
  return { classified, queue, drafts, summary };
}
