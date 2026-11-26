import { describe, expect, it } from "vitest";
import { classifyDeterministic } from "../src/classifier.js";
import { enqueue, resolveItem } from "../src/queue.js";
import { byId } from "./helpers.js";

function item(short: string) {
  const email = byId(short);
  const q = enqueue(email, classifyDeterministic(email));
  if (!q) throw new Error("expected a queue item");
  return q;
}

describe("approval queue", () => {
  it("never queues spam", () => {
    const email = byId("e05");
    expect(enqueue(email, classifyDeterministic(email))).toBeNull();
  });

  it("starts every other item as Pending, two minutes after arrival", () => {
    const q = item("e01");
    expect(q.status).toBe("Pending");
    expect(q.postedAt).toBe("2026-03-02T06:14:00.000Z");
  });

  it("approves when the reviewer answers inside two hours", () => {
    const q = item("e01");
    const r = resolveItem(q, "2026-03-02T18:00:00.000Z", { decision: "approve", minutesAfterPosted: 25 });
    expect(r.status).toBe("Approved");
    expect(r.events.map((e) => e.event)).toEqual(["Posted", "Approved"]);
  });

  it("rejects when the reviewer rejects", () => {
    const r = resolveItem(item("e08"), "2026-03-02T18:00:00.000Z", { decision: "reject", minutesAfterPosted: 55 });
    expect(r.status).toBe("Rejected");
  });

  it("does not escalate before two hours", () => {
    const q = item("e01");
    const r = resolveItem(q, "2026-03-02T08:13:00.000Z");
    expect(r.status).toBe("Pending");
  });

  it("escalates at two hours with no response", () => {
    const q = item("e01");
    const r = resolveItem(q, "2026-03-02T08:15:00.000Z");
    expect(r.status).toBe("Escalated");
    expect(r.events.at(-1)?.at).toBe("2026-03-02T08:14:00.000Z");
  });

  it("still accepts an answer that arrives after escalation, and records both", () => {
    const r = resolveItem(item("e06"), "2026-03-02T18:00:00.000Z", { decision: "approve", minutesAfterPosted: 190 });
    expect(r.events.map((e) => e.event)).toEqual(["Posted", "Escalated", "Approved"]);
    expect(r.status).toBe("Approved");
  });

  it("expires after 24 hours with no decision", () => {
    const r = resolveItem(item("e01"), "2026-03-03T07:00:00.000Z");
    expect(r.status).toBe("Expired");
  });

  it("ignores an answer that comes after the expiry window", () => {
    const r = resolveItem(item("e01"), "2026-03-04T12:00:00.000Z", { decision: "approve", minutesAfterPosted: 2000 });
    expect(r.status).toBe("Expired");
  });
});
