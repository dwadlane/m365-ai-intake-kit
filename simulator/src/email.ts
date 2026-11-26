import { readFileSync } from "node:fs";
import type { Email, GraphMessage } from "./types.js";

export function stripHtml(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fromGraphMessage(m: GraphMessage): Email {
  const body = m.body.contentType.toLowerCase() === "html" ? stripHtml(m.body.content) : m.body.content.trim();
  return {
    id: m.id,
    receivedAt: m.receivedDateTime,
    fromName: m.from.emailAddress.name,
    fromAddress: m.from.emailAddress.address,
    subject: m.subject,
    body,
    hasAttachments: Boolean(m.hasAttachments)
  };
}

export function loadFixtureMessages(path: string): GraphMessage[] {
  const raw = JSON.parse(readFileSync(path, "utf8")) as { value: GraphMessage[] };
  return raw.value;
}

export function loadEmails(path: string): Email[] {
  return loadFixtureMessages(path)
    .map(fromGraphMessage)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
}
