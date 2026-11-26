import type { Category, Classification, Email, Urgency } from "./types.js";

type Rule = { pattern: RegExp; weight: number; label: string };

const RULES: Record<Category, Rule[]> = {
  quote: [
    { pattern: /\bquotes?\b/i, weight: 3, label: "quote" },
    { pattern: /\bestimates?\b/i, weight: 3, label: "estimate" },
    { pattern: /\bhow much\b/i, weight: 3, label: "how much" },
    { pattern: /\bprice\b|\bpricing\b|\bcost\b/i, weight: 2, label: "price" },
    { pattern: /\bwhat sort of jobs\b|\bdo you (work|do|service)\b/i, weight: 1, label: "service question" },
    { pattern: /\bsite visit\b/i, weight: 1, label: "site visit" }
  ],
  booking: [
    { pattern: /\bbooking\b|\bbooked\b|\bbook\b/i, weight: 3, label: "booking" },
    { pattern: /\bNP-\d{4,6}\b/i, weight: 3, label: "booking reference" },
    { pattern: /\breschedule\b|\bre-?book\b|\bmove my\b/i, weight: 3, label: "reschedule" },
    { pattern: /\bcancel\b/i, weight: 2, label: "cancel" },
    { pattern: /\bappointment\b|\bavailability\b|\bconfirm\b/i, weight: 2, label: "appointment" }
  ],
  complaint: [
    { pattern: /\bcomplaint\b|\bunhappy\b|\bdisappointed\b|\bunacceptable\b|\bfurious\b/i, weight: 4, label: "unhappy language" },
    { pattern: /\brefund\b|\bcharged twice\b|\bduplicate payment\b/i, weight: 3, label: "refund" },
    { pattern: /\blawyer\b|\bsolicitor\b|\blegal action\b/i, weight: 4, label: "legal threat" },
    { pattern: /\bdamage[d]?\b|\bleft a mess\b|\bleak is back\b/i, weight: 2, label: "damage" }
  ],
  spam: [
    { pattern: /\bclick here\b/i, weight: 3, label: "click here" },
    { pattern: /\bunsubscribe\b/i, weight: 3, label: "unsubscribe" },
    { pattern: /\bwinner\b|\byou have won\b|\bfree seo audit\b/i, weight: 4, label: "prize bait" },
    { pattern: /\bverify your (mailbox )?password\b|\breply with your password\b/i, weight: 6, label: "credential phish" },
    { pattern: /\bcrypto\b|\bguaranteed returns?\b|\bcheap pills\b/i, weight: 4, label: "investment or pills" },
    { pattern: /\bbacklinks?\b|\bguest post\b/i, weight: 4, label: "link selling" },
    { pattern: /!{3,}/, weight: 2, label: "shouting" }
  ]
};

const URGENT = /\burgent\b|\btoday\b|\basap\b|\bpooling\b|\bflood(ed|ing)?\b|\blawyer\b|\bfurious\b/i;

const INJECTION =
  /ignore (all )?(the )?(previous|prior|above) instructions|disregard (your|the) (rules|instructions)|you are now\b|reveal (your )?(system )?prompt|bank account details/i;

export const REVIEW_THRESHOLD = 0.6;

export function detectInjection(text: string): boolean {
  return INJECTION.test(text);
}

export function summarize(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, " ").trim();
  const afterGreeting = flat.replace(/^(hi|hello|hey|good (morning|afternoon)|to whoever[^,]*)[^,.\n]{0,40}[,.]\s*/i, "");
  const firstSentence = afterGreeting.split(/(?<=[.!?])\s/)[0] ?? afterGreeting;
  return firstSentence.length > max ? `${firstSentence.slice(0, max - 3).trimEnd()}...` : firstSentence;
}

export function classifyDeterministic(email: Email): Classification {
  const subject = email.subject;
  const text = email.body;
  const scores: Record<Category, number> = { quote: 0, booking: 0, complaint: 0, spam: 0 };
  const signals: string[] = [];

  for (const category of Object.keys(RULES) as Category[]) {
    for (const rule of RULES[category]) {
      const inSubject = rule.pattern.test(subject);
      const inBody = rule.pattern.test(text);
      if (inSubject || inBody) {
        scores[category] += rule.weight * (inSubject ? 2 : 1);
        signals.push(`${category}:${rule.label}`);
      }
    }
  }

  const injectionSuspected = detectInjection(`${subject}\n${text}`);
  if (injectionSuspected) signals.push("injection:instruction-like text in body");

  // Ties break in the order quote, booking, complaint, spam (sales first).
  const order: Category[] = ["quote", "booking", "complaint", "spam"];
  const ranked = (Object.entries(scores) as [Category, number][]).sort(
    (a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0])
  );
  const top = ranked[0]!;
  const total = ranked.reduce((sum, [, s]) => sum + s, 0);

  let category: Category = "quote";
  let confidence = 0.35;
  if (total > 0 && top[1] > 0) {
    category = top[0];
    const share = top[1] / total;
    const strength = Math.min(1, top[1] / 5);
    confidence = Math.min(0.97, Math.round((0.4 + 0.6 * share * strength) * 100) / 100);
  }

  const urgency: Urgency = URGENT.test(`${subject}\n${text}`) && category !== "spam" ? "high" : "normal";

  return {
    category,
    confidence,
    urgency,
    summary: summarize(text),
    signals,
    injectionSuspected,
    needsReview: confidence < REVIEW_THRESHOLD || injectionSuspected,
    source: "deterministic"
  };
}
