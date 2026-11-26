import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(resolve(here, "..", "schemas", "flow.schema.json"), "utf8"));
const ajv = new Ajv({ allErrors: true, strict: false });
const validateShape = ajv.compile(schema);

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
const isObj = (v: Json | undefined): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const STATUSES = new Set(["Succeeded", "Failed", "Skipped", "TimedOut"]);

/** Collect every string value, so expression references are checked wherever they sit. */
function collectStrings(value: Json, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (isObj(value)) Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/** Child action sets of one action: scope bodies, condition branches, loops, switch cases. */
function childSets(action: Obj): Obj[] {
  const sets: Obj[] = [];
  if (isObj(action.actions)) sets.push(action.actions);
  if (isObj(action.else) && isObj(action.else.actions)) sets.push(action.else.actions);
  if (isObj(action.default) && isObj(action.default.actions)) sets.push(action.default.actions);
  if (isObj(action.cases)) {
    for (const c of Object.values(action.cases)) if (isObj(c) && isObj(c.actions)) sets.push(c.actions);
  }
  return sets;
}

export interface FlowReport {
  errors: string[];
  actionNames: string[];
  connectionNames: string[];
}

export function validateFlow(flow: unknown): FlowReport {
  const errors: string[] = [];
  const actionNames: string[] = [];
  const connectionNames = new Set<string>();

  if (!validateShape(flow)) {
    for (const e of validateShape.errors ?? []) errors.push(`schema: ${e.instancePath || "/"} ${e.message}`);
    return { errors, actionNames, connectionNames: [] };
  }

  const props = (flow as Obj).properties as Obj;
  const def = props.definition as Obj;
  const declaredParams = new Set(Object.keys(def.parameters as Obj));
  const connectionRefs = new Set(Object.keys(props.connectionReferences as Obj));
  const initializedVars = new Set<string>();
  const seen = new Set<string>();

  const walk = (actions: Obj, where: string) => {
    for (const [name, raw] of Object.entries(actions)) {
      if (!isObj(raw)) continue;
      if (seen.has(name)) errors.push(`duplicate action name "${name}"`);
      seen.add(name);
      actionNames.push(name);

      if (typeof raw.type !== "string") errors.push(`action "${name}" has no type`);

      if (raw.type === "InitializeVariable" && isObj(raw.inputs) && Array.isArray(raw.inputs.variables)) {
        for (const v of raw.inputs.variables) if (isObj(v) && typeof v.name === "string") initializedVars.add(v.name);
      }

      const runAfter = isObj(raw.runAfter) ? raw.runAfter : {};
      for (const [dep, statuses] of Object.entries(runAfter)) {
        if (dep === name) errors.push(`action "${name}" runs after itself`);
        if (!(dep in actions)) errors.push(`action "${name}" runAfter "${dep}", which is not a sibling in ${where}`);
        if (!Array.isArray(statuses) || statuses.length === 0) errors.push(`action "${name}" runAfter "${dep}" has no statuses`);
        else for (const s of statuses) if (typeof s !== "string" || !STATUSES.has(s)) errors.push(`action "${name}" runAfter "${dep}" has invalid status "${String(s)}"`);
      }

      for (const set of childSets(raw)) walk(set, `${where}/${name}`);
    }

    // Cycle check among siblings.
    const visiting = new Set<string>();
    const done = new Set<string>();
    const visit = (n: string) => {
      if (done.has(n)) return;
      if (visiting.has(n)) {
        errors.push(`runAfter cycle involving "${n}" in ${where}`);
        return;
      }
      visiting.add(n);
      const a = actions[n];
      if (isObj(a) && isObj(a.runAfter)) for (const dep of Object.keys(a.runAfter)) if (dep in actions) visit(dep);
      visiting.delete(n);
      done.add(n);
    };
    Object.keys(actions).forEach(visit);
  };

  const triggers = def.triggers as Obj;
  for (const [name, t] of Object.entries(triggers)) {
    if (!isObj(t) || typeof t.type !== "string") errors.push(`trigger "${name}" has no type`);
  }
  walk(def.actions as Obj, "root");

  const everyString = collectStrings(def as Json);

  // Expression references.
  const nameRef = /\b(?:body|outputs|actions|result)\('([^']+)'\)/g;
  const paramRef = /\bparameters\('([^']+)'\)/g;
  const varRef = /\bvariables\('([^']+)'\)/g;
  for (const s of everyString) {
    for (const m of s.matchAll(nameRef)) if (!seen.has(m[1]!)) errors.push(`expression refers to unknown action "${m[1]}"`);
    for (const m of s.matchAll(paramRef)) if (!declaredParams.has(m[1]!)) errors.push(`expression refers to undeclared parameter "${m[1]}"`);
    for (const m of s.matchAll(varRef)) if (!initializedVars.has(m[1]!)) errors.push(`expression refers to uninitialized variable "${m[1]}"`);
  }

  // Connections used must have a connection reference.
  const usesConnection = (node: Json) => {
    if (isObj(node)) {
      const host = isObj(node.inputs) && isObj(node.inputs.host) ? node.inputs.host : undefined;
      if (host && typeof host.connectionName === "string") {
        connectionNames.add(host.connectionName);
        if (!connectionRefs.has(host.connectionName)) errors.push(`connection "${host.connectionName}" is used but has no connection reference`);
        const op = typeof host.operationId === "string" ? host.operationId : "";
        // Draft-only guard: no Outlook operation may send, reply or forward.
        if (host.connectionName === "shared_office365" && /send|reply|forward/i.test(op) && !/^draft/i.test(op)) {
          errors.push(`draft-only guard: Outlook operation "${op}" can send mail`);
        }
      }
      Object.values(node).forEach(usesConnection);
    } else if (Array.isArray(node)) node.forEach(usesConnection);
  };
  usesConnection(def as Json);
  usesConnection(triggers as Json);

  // Draft-only guard for raw HTTP calls to a send endpoint.
  for (const s of everyString) {
    if (/\/(sendMail|send|forward)\b/i.test(s) && /graph\.microsoft\.com|outlook\.office/i.test(s)) {
      errors.push(`draft-only guard: string "${s.slice(0, 60)}" targets a send endpoint`);
    }
  }

  return { errors, actionNames, connectionNames: [...connectionNames].sort() };
}
