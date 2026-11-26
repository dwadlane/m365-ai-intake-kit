import type { QueueItem, ReplyDraft } from "./types.js";

const SIGN_OFF = "Kind regards,\nThe Northline Property Services team";

function firstName(full: string): string {
  const first = full.trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

function bookingRef(text: string): string | undefined {
  return text.match(/\bNP-\d{4,6}\b/i)?.[0]?.toUpperCase();
}

/**
 * Builds the reply text from the category and a few safe fields only
 * (first name, booking reference). Email body text is never pasted into a reply.
 */
export function buildReplyBody(item: QueueItem): string {
  const name = firstName(item.email.fromName);
  const { category, urgency } = item.classification;
  const ref = bookingRef(`${item.email.subject}\n${item.email.body}`);

  if (category === "quote") {
    const speed = urgency === "high" ? "We have marked this as urgent and will come back to you today." : "We will come back to you within one Business Day.";
    return [
      `Hi ${name},`,
      "Thanks for getting in touch with Northline Property Services. We would be glad to quote for this.",
      "To give you an accurate price, please reply with the address, a short description of the work and a few photos if you have them. If it is easier, we can book a free site visit.",
      speed,
      SIGN_OFF
    ].join("\n\n");
  }

  if (category === "booking") {
    const refLine = ref ? `We have your booking reference as ${ref}.` : "Please reply with your booking reference if you have one.";
    return [
      `Hi ${name},`,
      "Thanks for your message about your booking.",
      `${refLine} A member of our Operations team will check the schedule and confirm the details with you shortly.`,
      SIGN_OFF
    ].join("\n\n");
  }

  return [
    `Hi ${name},`,
    "Thank you for telling us about this, and we are sorry it did not go the way it should have.",
    "Our Owner has been told and will call you personally within one Business Day to put it right. If there is a better number or time to reach you, please reply and let us know.",
    SIGN_OFF
  ].join("\n\n");
}

/** Only approved items get a draft. The draft is never sent: `sent` is always false. */
export function createDraft(item: QueueItem): ReplyDraft | null {
  if (item.status !== "Approved") return null;
  return {
    emailId: item.email.id,
    to: item.email.fromAddress,
    subject: item.email.subject.toLowerCase().startsWith("re:") ? item.email.subject : `Re: ${item.email.subject}`,
    body: buildReplyBody(item),
    sent: false
  };
}
