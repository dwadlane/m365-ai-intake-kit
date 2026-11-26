import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveModel } from "./claude.js";
import { loadEmails } from "./email.js";
import { runPipeline } from "./pipeline.js";
import { renderReport } from "./report.js";
import { renderSummaryText } from "./summary.js";
import type { ReviewerDecision } from "./types.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SIMULATED_NOW = "2026-03-02T18:00:00.000Z";

export function loadDecisions(path = resolve(ROOT, "fixtures", "reviewer-decisions.json")): Record<string, ReviewerDecision> {
  return (JSON.parse(readFileSync(path, "utf8")) as { decisions: Record<string, ReviewerDecision> }).decisions;
}

export async function buildReport(opts: { useClaude: boolean; env?: NodeJS.ProcessEnv }): Promise<string> {
  const env = opts.env ?? process.env;
  const emails = loadEmails(resolve(ROOT, "fixtures", "emails.json"));
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  const claude = opts.useClaude && apiKey ? { apiKey, model: resolveModel(env) } : undefined;
  const result = await runPipeline({ emails, decisions: loadDecisions(), now: SIMULATED_NOW, claude });
  const mode = claude
    ? `Claude (${claude.model}) with deterministic fallback`
    : "deterministic keyword classifier (no API key, no network)";
  return renderReport(result, { mode, now: SIMULATED_NOW });
}

function parseArgs(argv: string[]) {
  const flags = new Set(argv.filter((a) => a.startsWith("--") && !a.includes("=")));
  const values = new Map(argv.filter((a) => a.includes("=")).map((a) => a.split("=", 2) as [string, string]));
  const outIndex = argv.indexOf("--out");
  const out = outIndex >= 0 ? argv[outIndex + 1] : values.get("--out");
  return { flags, out };
}

async function main() {
  const [command = "run", ...rest] = process.argv.slice(2);
  const { flags, out } = parseArgs(rest);
  if (command !== "run") {
    console.error("Usage: simulate run [--claude] [--summary-only] [--out <file>]");
    process.exit(2);
  }
  const useClaude = flags.has("--claude");
  if (useClaude && !process.env.ANTHROPIC_API_KEY) {
    console.error("No ANTHROPIC_API_KEY set, using the deterministic classifier instead.");
  }

  if (flags.has("--summary-only")) {
    const emails = loadEmails(resolve(ROOT, "fixtures", "emails.json"));
    const result = await runPipeline({ emails, decisions: loadDecisions(), now: SIMULATED_NOW });
    console.log(renderSummaryText(result.summary));
    return;
  }

  const report = await buildReport({ useClaude });
  if (out) {
    const target = resolve(process.cwd(), out);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, report);
    console.error(`Wrote ${target}`);
  } else {
    console.log(report);
  }
}

// Run only when executed directly, not when imported by tests.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
