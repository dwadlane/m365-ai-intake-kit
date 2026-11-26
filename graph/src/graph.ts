import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Minimal Microsoft Graph client for ONE shared mailbox, using an app-only token.
 *
 * The app registration holds the Mail.Read (or Mail.ReadWrite for drafts) APPLICATION permission,
 * which on its own covers every mailbox in the tenant. An Exchange application access policy
 * narrows it to the intake mailbox. See graph/README.md.
 *
 * There is deliberately no send function in this file.
 */

export interface GraphConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  mailbox: string;
  mock: boolean;
}

export interface GraphDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface GraphMailMessage {
  id: string;
  subject: string;
  receivedDateTime: string;
  bodyPreview?: string;
  from: { emailAddress: { name: string; address: string } };
  body?: { contentType: string; content: string };
  hasAttachments?: boolean;
}

const GRAPH = "https://graph.microsoft.com/v1.0";
const FIXTURE_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "emails.json");

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): GraphConfig {
  const mailbox = env.GRAPH_MAILBOX?.trim() || "hello@northline.example";
  const missing = ["GRAPH_TENANT_ID", "GRAPH_CLIENT_ID", "GRAPH_CLIENT_SECRET"].filter((k) => !env[k]?.trim());
  const forcedMock = env.GRAPH_MOCK === "1" || env.GRAPH_MOCK === "true";
  return {
    tenantId: env.GRAPH_TENANT_ID?.trim() ?? "",
    clientId: env.GRAPH_CLIENT_ID?.trim() ?? "",
    clientSecret: env.GRAPH_CLIENT_SECRET?.trim() ?? "",
    mailbox,
    // Missing credentials means mock mode, so the script never half-runs against a real tenant.
    mock: forcedMock || missing.length > 0
  };
}

export async function getAppToken(cfg: GraphConfig, deps: GraphDeps = {}): Promise<string> {
  const doFetch = deps.fetchImpl ?? fetch;
  const res = await doFetch(`https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials"
    })
  });
  if (!res.ok) throw new Error(`Token request failed with HTTP ${res.status}`);
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Token response had no access_token");
  return json.access_token;
}

async function graphGet<T>(url: string, token: string, deps: GraphDeps, attempt = 0): Promise<T> {
  const doFetch = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const res = await doFetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (res.status === 429 || res.status === 503) {
    if (attempt >= 3) throw new Error(`Graph throttled the request ${attempt + 1} times, giving up`);
    const retryAfter = Number(res.headers.get("retry-after") ?? "2");
    await sleep(Math.max(1, retryAfter) * 1000);
    return graphGet<T>(url, token, deps, attempt + 1);
  }
  if (res.status === 403) {
    throw new Error(
      "Graph returned 403. If the token is valid, the application access policy probably does not include this mailbox."
    );
  }
  if (!res.ok) throw new Error(`Graph request failed with HTTP ${res.status}`);
  return (await res.json()) as T;
}

export interface ListOptions {
  top?: number;
  /** ISO timestamp. Only messages received at or after this time are returned. */
  since?: string;
}

export async function listInboxMessages(
  cfg: GraphConfig,
  opts: ListOptions = {},
  deps: GraphDeps = {}
): Promise<GraphMailMessage[]> {
  const top = opts.top ?? 25;
  if (cfg.mock) {
    const all = (JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as { value: GraphMailMessage[] }).value;
    const filtered = opts.since ? all.filter((m) => m.receivedDateTime >= (opts.since as string)) : all;
    return filtered.slice(0, top);
  }

  const token = await getAppToken(cfg, deps);
  const params = new URLSearchParams({
    $top: String(Math.min(top, 50)),
    $select: "id,subject,receivedDateTime,bodyPreview,from,hasAttachments,body",
    $orderby: "receivedDateTime desc"
  });
  if (opts.since) params.set("$filter", `receivedDateTime ge ${opts.since}`);

  const results: GraphMailMessage[] = [];
  let next: string | undefined = `${GRAPH}/users/${encodeURIComponent(cfg.mailbox)}/mailFolders/inbox/messages?${params}`;
  while (next && results.length < top) {
    const page: { value: GraphMailMessage[]; "@odata.nextLink"?: string } = await graphGet(next, token, deps);
    results.push(...page.value);
    next = page["@odata.nextLink"];
  }
  return results.slice(0, top);
}

/**
 * Creates a reply DRAFT in the mailbox. It lands in Drafts and is never sent by this code.
 * Needs the Mail.ReadWrite application permission, covered by the same access policy.
 */
export async function createReplyDraft(
  cfg: GraphConfig,
  messageId: string,
  comment: string,
  deps: GraphDeps = {}
): Promise<{ id: string; isDraft: boolean }> {
  if (cfg.mock) return { id: `mock-draft-for-${messageId}`, isDraft: true };
  const doFetch = deps.fetchImpl ?? fetch;
  const token = await getAppToken(cfg, deps);
  const res = await doFetch(
    `${GRAPH}/users/${encodeURIComponent(cfg.mailbox)}/messages/${encodeURIComponent(messageId)}/createReply`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ comment })
    }
  );
  if (!res.ok) throw new Error(`createReply failed with HTTP ${res.status}`);
  const draft = (await res.json()) as { id: string; isDraft?: boolean };
  return { id: draft.id, isDraft: draft.isDraft ?? true };
}
