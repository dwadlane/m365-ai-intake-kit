import { describe, expect, it, vi } from "vitest";
import { configFromEnv, createReplyDraft, getAppToken, listInboxMessages, type GraphConfig } from "../graph/src/graph.js";

const live: GraphConfig = { tenantId: "tenant-1", clientId: "client-1", clientSecret: "secret-1", mailbox: "hello@northline.example", mock: false };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("graph mailbox reader", () => {
  it("returns the 20 fixture emails in mock mode with no network", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const msgs = await listInboxMessages({ ...live, mock: true }, { top: 50 }, { fetchImpl });
    expect(msgs).toHaveLength(20);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("falls back to mock mode when credentials are missing", () => {
    expect(configFromEnv({} as NodeJS.ProcessEnv).mock).toBe(true);
    const cfg = configFromEnv({ GRAPH_TENANT_ID: "t", GRAPH_CLIENT_ID: "c", GRAPH_CLIENT_SECRET: "s" } as NodeJS.ProcessEnv);
    expect(cfg.mock).toBe(false);
  });

  it("asks for an app-only token with the client credentials grant", async () => {
    const fetchImpl = vi.fn(async () => json({ access_token: "tok" })) as unknown as typeof fetch;
    const token = await getAppToken(live, { fetchImpl });
    expect(token).toBe("tok");
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token");
    const body = String(init.body);
    expect(body).toContain("grant_type=client_credentials");
    expect(body).toContain("scope=https%3A%2F%2Fgraph.microsoft.com%2F.default");
  });

  it("reads only the one mailbox and follows paging", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("login.microsoftonline.com")) return json({ access_token: "tok" });
      if (!url.includes("page2")) {
        return json({ value: [{ id: "1", subject: "a", receivedDateTime: "2026-03-02T00:00:00Z", from: { emailAddress: { name: "A", address: "a@x.example" } } }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/page2" });
      }
      return json({ value: [{ id: "2", subject: "b", receivedDateTime: "2026-03-02T00:01:00Z", from: { emailAddress: { name: "B", address: "b@x.example" } } }] });
    }) as unknown as typeof fetch;
    const msgs = await listInboxMessages(live, { top: 10 }, { fetchImpl });
    expect(msgs.map((m) => m.id)).toEqual(["1", "2"]);
    expect(calls[1]).toContain("/users/hello%40northline.example/mailFolders/inbox/messages");
  });

  it("waits and retries when Graph throttles with 429", async () => {
    let n = 0;
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("login.microsoftonline.com")) return json({ access_token: "tok" });
      n += 1;
      return n === 1 ? json({}, 429, { "retry-after": "3" }) : json({ value: [] });
    }) as unknown as typeof fetch;
    await listInboxMessages(live, {}, { fetchImpl, sleep });
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it("explains a 403 as a likely access policy problem", async () => {
    const fetchImpl = vi.fn(async (url: string) => (url.includes("login.microsoftonline.com") ? json({ access_token: "tok" }) : json({}, 403))) as unknown as typeof fetch;
    await expect(listInboxMessages(live, {}, { fetchImpl })).rejects.toThrow(/application access policy/);
  });

  it("creates a reply draft through createReply and never calls a send endpoint", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url);
      return url.includes("login.microsoftonline.com") ? json({ access_token: "tok" }) : json({ id: "draft-1", isDraft: true }, 201);
    }) as unknown as typeof fetch;
    const draft = await createReplyDraft(live, "msg-1", "Hello", { fetchImpl });
    expect(draft).toEqual({ id: "draft-1", isDraft: true });
    expect(urls.some((u) => /\/send\b|sendMail/i.test(u))).toBe(false);
    expect(urls.some((u) => u.endsWith("/messages/msg-1/createReply"))).toBe(true);
  });
});
