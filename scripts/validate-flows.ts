import { readdirSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateFlow } from "./flow-validator.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = resolve(root, "power-automate");
const connectionsDoc = readFileSync(resolve(dir, "connections.md"), "utf8");

let failed = false;
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
if (files.length !== 3) {
  console.error(`Expected 3 flow files in power-automate/, found ${files.length}`);
  failed = true;
}

for (const file of files) {
  let flow: unknown;
  try {
    flow = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
  } catch (err) {
    console.error(`FAIL ${file}: not valid JSON (${(err as Error).message})`);
    failed = true;
    continue;
  }
  const report = validateFlow(flow);
  const undocumented = report.connectionNames.filter((c) => !connectionsDoc.includes(c));
  for (const c of undocumented) report.errors.push(`connection "${c}" is not listed in connections.md`);
  if (report.errors.length > 0) {
    failed = true;
    console.error(`FAIL ${file}`);
    for (const e of report.errors) console.error(`  - ${e}`);
  } else {
    console.log(`ok   ${file}  (${report.actionNames.length} actions, connectors: ${report.connectionNames.join(", ")})`);
  }
}

process.exit(failed ? 1 : 0);
