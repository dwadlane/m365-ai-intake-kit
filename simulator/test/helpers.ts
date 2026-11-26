import { resolve } from "node:path";
import { loadEmails } from "../src/email.js";
import { ROOT } from "../src/cli.js";
import type { Email } from "../src/types.js";

export const emails = loadEmails(resolve(ROOT, "fixtures", "emails.json"));

export function byId(short: string): Email {
  const found = emails.find((e) => e.id.endsWith(`-${short}`));
  if (!found) throw new Error(`no fixture ${short}`);
  return found;
}

export function makeEmail(overrides: Partial<Email> = {}): Email {
  return {
    id: "AAMkTest-x01",
    receivedAt: "2026-03-02T09:00:00Z",
    fromName: "Test Person",
    fromAddress: "test.person@mail.example",
    subject: "Hello",
    body: "Hello there.",
    hasAttachments: false,
    ...overrides
  };
}
