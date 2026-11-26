import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml, validateAgentSpec } from "./yaml-validator.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skip = new Set(["node_modules", ".git"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.ya?ml$/.test(name)) out.push(full);
  }
  return out;
}

let failed = false;
for (const file of walk(root)) {
  const rel = relative(root, file);
  const { doc, error } = parseYaml(readFileSync(file, "utf8"));
  if (error) {
    failed = true;
    console.error(`FAIL ${rel}: ${error}`);
    continue;
  }
  if (rel === "copilot-studio/agent.yaml") {
    const errors = validateAgentSpec(doc);
    if (errors.length > 0) {
      failed = true;
      console.error(`FAIL ${rel}`);
      for (const e of errors) console.error(`  - ${e}`);
      continue;
    }
  }
  console.log(`ok   ${rel}`);
}
process.exit(failed ? 1 : 0);
