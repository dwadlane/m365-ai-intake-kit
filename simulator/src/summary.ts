import { minutesBetween, formatDuration } from "./time.js";
import type { Category, QueueItem } from "./types.js";

export interface DailySummary {
  date: string;
  totalReceived: number;
  byCategory: Record<Category, number>;
  quarantinedSpam: number;
  byStatus: Record<string, number>;
  needsAttention: { id: string; subject: string; status: string; waiting: string }[];
  draftsReady: number;
  averageMinutesToDecision: number | null;
  flaggedForReview: number;
}

export function buildSummary(
  date: string,
  now: string,
  totals: Record<Category, number>,
  items: QueueItem[]
): DailySummary {
  const byStatus: Record<string, number> = { Pending: 0, Escalated: 0, Approved: 0, Rejected: 0, Expired: 0 };
  for (const item of items) byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;

  const decided = items.filter((i) => i.decidedAt);
  const average =
    decided.length === 0
      ? null
      : Math.round(decided.reduce((sum, i) => sum + minutesBetween(i.postedAt, i.decidedAt as string), 0) / decided.length);

  const needsAttention = items
    .filter((i) => i.status === "Pending" || i.status === "Escalated")
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt))
    .map((i) => ({
      id: i.id,
      subject: i.email.subject,
      status: i.status,
      waiting: formatDuration(minutesBetween(i.postedAt, now))
    }));

  return {
    date,
    totalReceived: totals.quote + totals.booking + totals.complaint + totals.spam,
    byCategory: totals,
    quarantinedSpam: totals.spam,
    byStatus,
    needsAttention,
    draftsReady: byStatus.Approved ?? 0,
    averageMinutesToDecision: average,
    flaggedForReview: items.filter((i) => i.classification.needsReview).length
  };
}

/** Plain text version of the Teams post that Flow C sends. */
export function renderSummaryText(s: DailySummary): string {
  const lines = [
    `Daily Inquiry Summary for ${s.date}`,
    `Received: ${s.totalReceived} (quotes ${s.byCategory.quote}, bookings ${s.byCategory.booking}, complaints ${s.byCategory.complaint}, spam held back ${s.quarantinedSpam})`,
    `Approved and drafted: ${s.byStatus.Approved ?? 0}. Rejected: ${s.byStatus.Rejected ?? 0}. Waiting: ${s.byStatus.Pending ?? 0}. Escalated: ${s.byStatus.Escalated ?? 0}. Expired: ${s.byStatus.Expired ?? 0}.`,
    s.averageMinutesToDecision === null ? "Average time to decision: no decisions yet." : `Average time to decision: ${formatDuration(s.averageMinutesToDecision)}.`,
    `Flagged for a closer look: ${s.flaggedForReview}.`
  ];
  if (s.needsAttention.length > 0) {
    lines.push("Still needs a person:");
    for (const n of s.needsAttention) lines.push(`- ${n.id} ${n.subject} (${n.status}, waiting ${n.waiting})`);
  }
  return lines.join("\n");
}
