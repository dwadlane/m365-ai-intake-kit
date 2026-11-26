import { describe, expect, it, vi } from "vitest";
import { classify } from "../src/classify.js";
import { classifyWithClaude, DEFAULT_MODEL, parseClaudeJson, resolveModel } from "../src/claude.js";
import { byId } from "./helpers.js";

const reply = (text: string) =>
  vi.fn(async () => new Response(JSON.stringify({ content: [{ type: "text", text }] }), { status: 200 })) as unknown as typeof fetch;

describe("optional Claude classifier", () => {
  it("falls back to the default model name when the env value is empty", () => {
    expect(resolveModel({ ANTHROPIC_MODEL: "" } as NodeJS.ProcessEnv)).toBe(DEFAULT_MODEL);
    expect(resolveModel({} as NodeJS.ProcessEnv)).toBe("claude-haiku-5-5");
    expect(resolveModel({ ANTHROPIC_MODEL: "custom-model" } as NodeJS.ProcessEnv)).toBe("custom-model");
  });

  it("sends the model, key and version headers to the Messages API", async () => {
    const fetchImpl = reply('{"category":"quote","confidence":0.9,"urgency":"normal","summary":"Wants a quote"}');
    await classifyWithClaude(byId("e01"), { apiKey: "test-key", fetchImpl });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    expect(JSON.parse(init.body as string).model).toBe("claude-haiku-5-5");
  });

  it("rejects malformed or out of range model output", () => {
    const email = byId("e01");
    expect(parseClaudeJson("not json", email)).toBeNull();
    expect(parseClaudeJson('{"category":"refund","confidence":0.9,"urgency":"normal","summary":"x"}', email)).toBeNull();
    expect(parseClaudeJson('{"category":"quote","confidence":4,"urgency":"normal","summary":"x"}', email)).toBeNull();
  });

  it("falls back to the deterministic result when the API call fails", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const c = await classify(byId("e03"), { apiKey: "k", fetchImpl });
    expect(c.source).toBe("deterministic-fallback");
    expect(c.category).toBe("booking");
  });

  it("sends a human the item when Claude and the keyword rules disagree", async () => {
    const fetchImpl = reply('{"category":"complaint","confidence":0.95,"urgency":"normal","summary":"Unhappy"}');
    const c = await classify(byId("e01"), { apiKey: "k", fetchImpl });
    expect(c.source).toBe("claude");
    expect(c.needsReview).toBe(true);
  });
});
