import { configFromEnv, listInboxMessages } from "./graph.js";

async function main() {
  const args = process.argv.slice(2);
  const cfg = configFromEnv();
  if (args.includes("--mock")) cfg.mock = true;
  const topIdx = args.indexOf("--top");
  const top = topIdx >= 0 ? Number(args[topIdx + 1]) || 10 : 10;

  console.error(
    cfg.mock
      ? `Mock mode: returning fixture emails for ${cfg.mailbox}`
      : `Live mode: reading ${cfg.mailbox} with an app-only token`
  );
  const messages = await listInboxMessages(cfg, { top });
  for (const m of messages) {
    console.log(`${m.receivedDateTime}  ${m.from.emailAddress.address.padEnd(38)}  ${m.subject}`);
  }
  console.error(`${messages.length} message(s)`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
