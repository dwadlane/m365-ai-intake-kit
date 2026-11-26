import { parse } from "yaml";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export const REQUIRED_TOPICS = ["Get a Quote", "Booking Status", "Talk to a Person"];
export const UTTERANCES_PER_TOPIC = 10;

/** Parses YAML text. Returns the document or an error message. */
export function parseYaml(text: string): { doc?: unknown; error?: string } {
  try {
    return { doc: parse(text) as unknown };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export function validateAgentSpec(doc: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(doc)) return ["agent spec is not a mapping"];

  for (const key of ["name", "instructions", "knowledge", "generativeAnswers", "topics", "escalation", "testing"]) {
    if (!(key in doc)) errors.push(`missing top level key "${key}"`);
  }

  const knowledge = Array.isArray(doc.knowledge) ? doc.knowledge : [];
  if (knowledge.length === 0) errors.push("no knowledge source");
  const knowledgeIds = new Set(knowledge.filter(isObj).map((k) => String(k.id)));
  if (!knowledge.some((k) => isObj(k) && k.kind === "SharePoint")) errors.push("no SharePoint knowledge source");

  const gen = isObj(doc.generativeAnswers) ? doc.generativeAnswers : {};
  if (gen.enabled !== true) errors.push("generativeAnswers.enabled must be true");
  if (gen.groundedOnly !== true) errors.push("generativeAnswers.groundedOnly must be true");

  const topics = Array.isArray(doc.topics) ? doc.topics.filter(isObj) : [];
  const names = topics.map((t) => String(t.name));
  for (const required of REQUIRED_TOPICS) if (!names.includes(required)) errors.push(`missing topic "${required}"`);

  const allTrigger = new Map<string, string>();
  for (const topic of topics) {
    const tname = String(topic.name);
    const nodes = Array.isArray(topic.nodes) ? topic.nodes.filter(isObj) : [];
    if (nodes.length === 0) errors.push(`topic "${tname}" has no nodes`);
    const ids = new Set(nodes.map((n) => String(n.id)));
    if (ids.size !== nodes.length) errors.push(`topic "${tname}" has duplicate node ids`);

    const phrases = Array.isArray(topic.triggerPhrases) ? topic.triggerPhrases.map(String) : [];
    if (phrases.length < 5) errors.push(`topic "${tname}" needs at least 5 trigger phrases`);
    for (const p of phrases) {
      const key = p.toLowerCase();
      const owner = allTrigger.get(key);
      if (owner && owner !== tname) errors.push(`trigger phrase "${p}" appears in "${owner}" and "${tname}"`);
      allTrigger.set(key, tname);
    }

    const refTargets = (n: Obj): string[] => {
      const out: string[] = [];
      for (const k of ["next", "then", "else", "onNoMatch"]) {
        const v = n[k];
        if (typeof v === "string") out.push(v);
      }
      return out;
    };
    for (const n of nodes) {
      for (const target of refTargets(n)) {
        if (!ids.has(target)) errors.push(`topic "${tname}" node "${String(n.id)}" points at unknown node "${target}"`);
      }
      if (n.kind === "Redirect" && typeof n.topic === "string" && !names.includes(n.topic)) {
        errors.push(`topic "${tname}" redirects to unknown topic "${n.topic}"`);
      }
      if (n.kind === "SearchAndSummarize" && !knowledgeIds.has(String(n.source))) {
        errors.push(`topic "${tname}" node "${String(n.id)}" uses unknown knowledge source "${String(n.source)}"`);
      }
    }
    if (!nodes.some((n) => n.kind === "EndDialog" || n.kind === "Redirect")) errors.push(`topic "${tname}" never ends`);
  }

  const esc = isObj(doc.escalation) ? doc.escalation : {};
  if (!Array.isArray(esc.triggers) || esc.triggers.length === 0) errors.push("escalation has no triggers");
  if (typeof esc.action !== "string") errors.push("escalation has no action");

  const testing = isObj(doc.testing) ? doc.testing : {};
  const tests = isObj(testing.testUtterances) ? testing.testUtterances : {};
  for (const required of REQUIRED_TOPICS) {
    const list = Array.isArray(tests[required]) ? tests[required].map(String) : [];
    if (list.length !== UTTERANCES_PER_TOPIC) errors.push(`topic "${required}" needs exactly ${UTTERANCES_PER_TOPIC} test utterances, found ${list.length}`);
    if (new Set(list.map((s) => s.toLowerCase())).size !== list.length) errors.push(`topic "${required}" has duplicate test utterances`);
  }

  return errors;
}
