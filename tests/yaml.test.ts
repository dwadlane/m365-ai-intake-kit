import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseYaml, validateAgentSpec } from "../scripts/yaml-validator.js";

const text = readFileSync(resolve(import.meta.dirname, "..", "copilot-studio", "agent.yaml"), "utf8");

describe("Copilot Studio agent spec", () => {
  it("parses and passes validation", () => {
    const { doc, error } = parseYaml(text);
    expect(error).toBeUndefined();
    expect(validateAgentSpec(doc)).toEqual([]);
  });

  it("has 10 test utterances for each of the 3 topics", () => {
    const doc = parseYaml(text).doc as { testing: { testUtterances: Record<string, string[]> } };
    const counts = Object.values(doc.testing.testUtterances).map((l) => l.length);
    expect(counts).toEqual([10, 10, 10]);
  });

  it("rejects a spec whose topic points at a missing node", () => {
    const doc = parseYaml(text).doc as { topics: { nodes: { next?: string }[] }[] };
    doc.topics[0]!.nodes[0]!.next = "nowhere";
    expect(validateAgentSpec(doc).join("\n")).toContain('unknown node "nowhere"');
  });

  it("rejects broken YAML", () => {
    expect(parseYaml("a: [unclosed").error).toBeDefined();
  });
});
