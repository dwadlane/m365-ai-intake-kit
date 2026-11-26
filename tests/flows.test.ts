import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateFlow } from "../scripts/flow-validator.js";

const dir = resolve(import.meta.dirname, "..", "power-automate");
const load = (name: string) => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
const flowFiles = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("flow definitions", () => {
  it("ships three flows", () => {
    expect(flowFiles).toHaveLength(3);
  });

  it.each(flowFiles)("%s passes validation", (file) => {
    expect(validateFlow(load(file)).errors).toEqual([]);
  });

  it("catches a runAfter that points at a missing action", () => {
    const flow = load("flow-c-daily-summary.json");
    flow.properties.definition.actions.Scope_Summary.actions.Filter_Quotes.runAfter = { Nope: ["Succeeded"] };
    expect(validateFlow(flow).errors.join("\n")).toContain('runAfter "Nope"');
  });

  it("catches an invalid runAfter status", () => {
    const flow = load("flow-c-daily-summary.json");
    flow.properties.definition.actions.Scope_Summary.actions.Filter_Quotes.runAfter = { Get_Items_Last_24h: ["Done"] };
    expect(validateFlow(flow).errors.join("\n")).toContain('invalid status "Done"');
  });

  it("catches an expression that names a missing action or parameter", () => {
    const flow = load("flow-a-intake-and-classify.json");
    flow.properties.definition.actions.Scope_Intake.actions.Compose_Email_Excerpt.inputs = "@body('Ghost')";
    flow.properties.definition.actions.Scope_Intake.actions.Create_Intake_Item.inputs.parameters.table = "@parameters('Missing')";
    const text = validateFlow(flow).errors.join("\n");
    expect(text).toContain('unknown action "Ghost"');
    expect(text).toContain('undeclared parameter "Missing"');
  });

  it("catches a flow with no trigger", () => {
    const flow = load("flow-c-daily-summary.json");
    flow.properties.definition.triggers = {};
    expect(validateFlow(flow).errors.length).toBeGreaterThan(0);
  });

  it("fails the draft-only guard if an Outlook send action is added", () => {
    const flow = load("flow-b-approve-draft-escalate.json");
    const actions = flow.properties.definition.actions.Scope_Approval.actions.Condition_Approved.actions;
    actions.Create_Reply_Draft_In_Outlook.inputs.host.operationId = "SendEmailV2";
    expect(validateFlow(flow).errors.join("\n")).toContain("draft-only guard");
  });

  it("uses a 2 hour timeout before escalating and a draft action for the reply", () => {
    const flow = load("flow-b-approve-draft-escalate.json");
    const scope = flow.properties.definition.actions.Scope_Approval.actions;
    expect(scope.Wait_For_Approval.limit.timeout).toBe("PT2H");
    expect(scope.Escalate_To_Manager.runAfter.Wait_For_Approval).toEqual(["TimedOut"]);
    expect(scope.Condition_Approved.actions.Create_Reply_Draft_In_Outlook.inputs.host.operationId).toBe("DraftEmail");
  });

  it("waits for approvals with webhook actions and keeps the AI key out of plain parameters", () => {
    const a = load("flow-a-intake-and-classify.json");
    const b = load("flow-b-approve-draft-escalate.json");
    const scope = b.properties.definition.actions.Scope_Approval.actions;
    expect(scope.Wait_For_Approval.type).toBe("OpenApiConnectionWebhook");
    expect(scope.Wait_For_Approval_After_Escalation.type).toBe("OpenApiConnectionWebhook");
    for (const flow of [a, b]) {
      const params = Object.keys(flow.properties.definition.parameters);
      expect(params.some((p) => p.includes("g2g_AzureOpenAIKey"))).toBe(false);
    }
  });
});
