import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildReport, loadDecisions, ROOT, SIMULATED_NOW } from "../src/cli.js";
import { runPipeline } from "../src/pipeline.js";
import { emails } from "./helpers.js";

const run = () => runPipeline({ emails, decisions: loadDecisions(), now: SIMULATED_NOW });

describe("end to end simulator", () => {
  it("holds back 4 spam emails and queues 16", async () => {
    const r = await run();
    expect(r.summary.quarantinedSpam).toBe(4);
    expect(r.queue).toHaveLength(16);
  });

  it("creates one draft per approved item and nothing else", async () => {
    const r = await run();
    const approved = r.queue.filter((q) => q.status === "Approved").length;
    expect(r.drafts).toHaveLength(approved);
    expect(r.drafts.every((d) => d.sent === false)).toBe(true);
  });

  it("escalates the items nobody answered within two hours", async () => {
    const r = await run();
    const escalated = r.queue.filter((q) => q.status === "Escalated").map((q) => q.id);
    expect(escalated).toEqual(["Q-e13", "Q-e18", "Q-e20"]);
  });

  it("counts every category in the daily summary", async () => {
    const r = await run();
    expect(r.summary.byCategory).toEqual({ quote: 8, booking: 5, complaint: 3, spam: 4 });
    expect(r.summary.totalReceived).toBe(20);
  });

  it("reproduces the committed example output byte for byte", async () => {
    const committed = readFileSync(resolve(ROOT, "examples", "simulator-output.md"), "utf8");
    const fresh = await buildReport({ useClaude: false, env: {} as NodeJS.ProcessEnv });
    expect(fresh).toBe(committed);
  });

  it("exposes no send function anywhere in the simulator source", () => {
    const files = ["pipeline.ts", "drafts.ts", "queue.ts", "claude.ts", "cli.ts"];
    for (const f of files) {
      const src = readFileSync(resolve(ROOT, "simulator", "src", f), "utf8");
      expect(src).not.toMatch(/sendMail|sendEmail|\/send\b|nodemailer/i);
    }
  });
});
