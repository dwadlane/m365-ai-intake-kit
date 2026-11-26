import { readFileSync } from "node:fs";
import { basename } from "node:path";

/**
 * Wraps a flow file in the body Dataverse expects for a cloud flow row in the `workflows` table.
 * category 5 = modern flow, type 1 = definition, clientdata = the flow JSON as a string.
 * The flow files in power-automate/ already have the clientdata shape.
 */
export function buildPayload(flowJson: string, displayName: string) {
  JSON.parse(flowJson); // fail early on invalid JSON
  return {
    category: 5,
    type: 1,
    primaryentity: "none",
    name: displayName,
    statecode: 0,
    clientdata: JSON.stringify(JSON.parse(flowJson))
  };
}

const NAMES: Record<string, string> = {
  "flow-a-intake-and-classify.json": "Intake Kit - A - Intake And Classify",
  "flow-b-approve-draft-escalate.json": "Intake Kit - B - Approve, Draft And Escalate",
  "flow-c-daily-summary.json": "Intake Kit - C - Daily Summary"
};

if (process.argv[1] && process.argv[1].endsWith("make-dataverse-payload.ts")) {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: npm run payload -- power-automate/flow-a-intake-and-classify.json");
    process.exit(2);
  }
  const name = NAMES[basename(file)] ?? basename(file, ".json");
  console.log(JSON.stringify(buildPayload(readFileSync(file, "utf8"), name), null, 2));
}
