import { addMinutes } from "./time.js";
import {
  DEFAULT_QUEUE_OPTIONS,
  type Classification,
  type Email,
  type QueueItem,
  type QueueOptions,
  type ReviewerDecision
} from "./types.js";

/** Minutes between an email arriving and the approval request being posted (poll interval plus run time). */
export const POST_DELAY_MINUTES = 2;

/**
 * Spam never reaches a human queue. Everything else becomes a pending approval,
 * mirroring Flow A (spam branch ends the run, other branches create the item and post the card).
 */
export function enqueue(email: Email, classification: Classification): QueueItem | null {
  if (classification.category === "spam") return null;
  const postedAt = addMinutes(email.receivedAt, POST_DELAY_MINUTES);
  return {
    id: `Q-${email.id.split("-").pop()}`,
    email,
    classification,
    postedAt,
    status: "Pending",
    events: [
      {
        at: postedAt,
        event: "Posted",
        note: classification.needsReview ? "Card posted, flagged for a closer look" : "Card posted to Teams"
      }
    ]
  };
}

/**
 * Pure state machine mirroring Flow B. Given a clock and an optional scripted
 * reviewer decision, returns the item as it would stand at `now`.
 *
 * - No answer by escalateAfterMinutes: status becomes Escalated (manager pinged, wait continues).
 * - No answer by expireAfterMinutes: status becomes Expired and no draft is created.
 * - An answer inside the window decides the item. An answer after escalation still counts.
 */
export function resolveItem(
  item: QueueItem,
  now: string,
  decision?: ReviewerDecision,
  options: QueueOptions = DEFAULT_QUEUE_OPTIONS
): QueueItem {
  const escalateAt = addMinutes(item.postedAt, options.escalateAfterMinutes);
  const expireAt = addMinutes(item.postedAt, options.expireAfterMinutes);
  const events = [...item.events];
  let status = item.status;
  let decidedAt: string | undefined;

  const decisionAt = decision ? addMinutes(item.postedAt, decision.minutesAfterPosted) : undefined;
  const decisionLands = decisionAt !== undefined && decisionAt <= now && decisionAt <= expireAt;

  if (now >= escalateAt && (!decisionLands || (decisionAt as string) > escalateAt)) {
    events.push({ at: escalateAt, event: "Escalated", note: "No response, manager pinged in Teams" });
    status = "Escalated";
  }

  if (decisionLands && decision && decisionAt) {
    const verb = decision.decision === "approve" ? "Approved" : "Rejected";
    events.push({ at: decisionAt, event: verb, note: `${verb} by reviewer` });
    status = verb;
    decidedAt = decisionAt;
  } else if (now >= expireAt) {
    events.push({ at: expireAt, event: "Expired", note: "No decision in 24 hours, no draft created" });
    status = "Expired";
  }

  return { ...item, status, decidedAt, events };
}
