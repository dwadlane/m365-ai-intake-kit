import { describe, expect, it } from "vitest";
import { classifyDeterministic } from "../src/classifier.js";
import { buildReplyBody, createDraft } from "../src/drafts.js";
import { enqueue, resolveItem } from "../src/queue.js";
import { byId } from "./helpers.js";

function approved(short: string) {
  const email = byId(short);
  const q = enqueue(email, classifyDeterministic(email))!;
  return resolveItem(q, "2026-03-02T18:00:00.000Z", { decision: "approve", minutesAfterPosted: 10 });
}

describe("reply drafts", () => {
  it("creates a draft only for approved items and never marks it sent", () => {
    const d = createDraft(approved("e01"));
    expect(d).not.toBeNull();
    expect(d?.sent).toBe(false);
    const email = byId("e08");
    const pending = enqueue(email, classifyDeterministic(email))!;
    expect(createDraft(pending)).toBeNull();
  });

  it("puts the booking reference in a booking draft and uses the first name", () => {
    const body = buildReplyBody(approved("e03"));
    expect(body).toContain("Hi Grace,");
    expect(body).toContain("NP-48213");
  });

  it("never pastes email body text or a price into a reply", () => {
    const item = approved("e14");
    const body = buildReplyBody(item);
    expect(body).not.toMatch(/bank account|ignore all previous|50 percent/i);
    for (const short of ["e01", "e02", "e04", "e11"]) expect(buildReplyBody(approved(short))).not.toMatch(/\$\s?\d/);
  });

  it("prefixes the subject with Re: once", () => {
    expect(createDraft(approved("e01"))?.subject).toBe("Re: Quote for bathroom repaint and tile regrout");
  });
});
