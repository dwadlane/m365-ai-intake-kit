export type Category = "quote" | "booking" | "complaint" | "spam";
export type Urgency = "normal" | "high";

/** The subset of a Microsoft Graph message the kit relies on. */
export interface GraphMessage {
  id: string;
  internetMessageId?: string;
  conversationId?: string;
  receivedDateTime: string;
  subject: string;
  bodyPreview?: string;
  body: { contentType: string; content: string };
  from: { emailAddress: { name: string; address: string } };
  hasAttachments?: boolean;
  isRead?: boolean;
}

export interface Email {
  id: string;
  receivedAt: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  body: string;
  hasAttachments: boolean;
}

export type ClassificationSource = "deterministic" | "claude" | "deterministic-fallback";

export interface Classification {
  category: Category;
  confidence: number;
  urgency: Urgency;
  summary: string;
  signals: string[];
  injectionSuspected: boolean;
  needsReview: boolean;
  source: ClassificationSource;
}

export type ItemStatus = "Pending" | "Escalated" | "Approved" | "Rejected" | "Expired";

export interface QueueEvent {
  at: string;
  event: "Posted" | "Escalated" | "Approved" | "Rejected" | "Expired";
  note: string;
}

export interface QueueItem {
  id: string;
  email: Email;
  classification: Classification;
  postedAt: string;
  status: ItemStatus;
  decidedAt?: string;
  events: QueueEvent[];
}

export interface ReviewerDecision {
  decision: "approve" | "reject";
  minutesAfterPosted: number;
}

/** A reply draft. `sent` is the literal type false: the kit has no send path. */
export interface ReplyDraft {
  emailId: string;
  to: string;
  subject: string;
  body: string;
  sent: false;
}

export interface QueueOptions {
  escalateAfterMinutes: number;
  expireAfterMinutes: number;
}

export const DEFAULT_QUEUE_OPTIONS: QueueOptions = {
  escalateAfterMinutes: 120,
  expireAfterMinutes: 24 * 60
};
