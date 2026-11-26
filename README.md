Shared inbox to approved reply in Microsoft 365: Power Automate flows, a Copilot Studio agent and a local simulator you can run in 30 seconds.

[![CI](https://github.com/dwadlane/m365-ai-intake-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/dwadlane/m365-ai-intake-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Status, said plainly.** The flows are authored as exportable definitions and are not yet exported from a live tenant. CI proves every file is well formed and internally consistent. It cannot prove a connector accepts it. The simulator, the Graph script and the tests do run, and that is what the Quick Start uses. The first import into a real tenant is a build and test pass, and the [import guide](docs/import-guide.md) says what to expect.

## How It Works

```mermaid
flowchart LR
  A[Customer emails<br/>shared mailbox] --> B[Flow A<br/>classify with AI]
  B -->|spam| H[Logged and held back]
  B -->|quote, booking,<br/>complaint| C[SharePoint list row]
  C --> D[Teams card<br/>for the team]
  C --> E[Flow B<br/>Teams approval]
  E -->|no answer<br/>in 2 hours| F[Escalate to manager]
  F --> E
  E -->|approved| G[Outlook DRAFT<br/>a person sends it]
  E -->|rejected or<br/>expired| I[Recorded, no draft]
  C --> J[Flow C<br/>daily summary in Teams]
  W[Staff or signed-in customer<br/>in Teams or a portal] --> K[Copilot Studio agent<br/>answers from SharePoint]
  K -->|asks for a person| C
```

## What's Inside

```text
power-automate/   3 cloud flows (Logic Apps definition JSON) and connections.md
copilot-studio/   agent spec in YAML: 3 topics, grounded answers, escalation, 30 test utterances
graph/            TypeScript Graph script: app-only token, one mailbox, mock mode
simulator/        node TypeScript CLI that runs the same logic on 20 fixture emails
fixtures/         20 invented emails, a scripted reviewer, expected labels
examples/         simulator-output.md, a real run committed to the repo
docs/             import guide, ALM notes, risk table
scripts/          flow and YAML validators used by CI
```

| Part | What it shows |
| --- | --- |
| Flow A | Shared mailbox trigger, AI classification into quote, booking, complaint or spam, SharePoint row, Teams adaptive card, failure scope |
| Flow B | Teams approval, 2 hour timeout, escalation, Outlook draft only, Rejected and Expired handling |
| Flow C | Daily summary built with Filter array and Select, posted to Teams |
| Copilot Studio agent | Get a Quote, Booking Status and Talk to a Person topics, SharePoint knowledge, no price in chat, escalation rule |
| Graph script | App-only token, reading one mailbox, the Exchange application access policy that keeps it to one mailbox |
| Simulator | Deterministic classifier, optional Claude, approval queue with a 2 hour escalation clock, draft replies, daily summary |

## Quick Start (The Simulator)

You need Node 22 or newer.

```bash
git clone https://github.com/dwadlane/m365-ai-intake-kit.git
cd m365-ai-intake-kit
npm install
npm run simulate
```

That runs 20 invented emails through classification, the approval queue, draft replies and the daily summary, and prints the result. The committed run is in [examples/simulator-output.md](examples/simulator-output.md).

```bash
npm test                      # 57 tests
npm run validate              # flow JSON and YAML checks
npm run graph -- --mock       # read the fixture mailbox through the Graph script
npm run simulate:write        # regenerate examples/simulator-output.md
```

Want the model to classify instead of the keyword rules? Set `ANTHROPIC_API_KEY` and run `npm run simulate -- --claude`. The model name comes from `ANTHROPIC_MODEL` and falls back to `claude-haiku-5-5`. If the call fails or the answer is malformed, the simulator falls back to the keyword classifier. If the model and the keyword rules disagree, the item is flagged for a person.

## How To Import Into A Real Tenant

The short version, with the full steps in the [import guide](docs/import-guide.md):

1. Create a solution with the `g2g` publisher prefix in a Dev environment that has Dataverse.
2. Create the SharePoint list, the Teams channel, the shared mailbox and the Azure OpenAI deployment.
3. Add the environment variables and five connection references listed in [power-automate/connections.md](power-automate/connections.md).
4. Load the three flow files (Dataverse Web API with `npm run payload`, or pack a solution with the Power Platform CLI).
5. Build the agent in Copilot Studio from [copilot-studio/agent.yaml](copilot-studio/agent.yaml).
6. Run the smoke test at the end of the guide.

Moving it from Dev to Test to Prod is in the [ALM notes](docs/alm.md). What tends to go wrong (looping flows, throttling, DLP policies, premium connector licensing) is in the [risk table](docs/risks.md).

## When It Stops

Humans approve every reply. This kit creates drafts only.

- No flow contains a send action. CI fails the build if an Outlook operation with "send", "reply" or "forward" in its id is added.
- Flow B creates an Outlook draft. A person edits it and presses send.
- The Graph script has no send function. It can create a reply draft and nothing more.
- The simulator has no send path. Its draft type is `sent: false` and a test checks the source.
- Escalation goes to a person in Teams. It never sends an automatic reply to the customer.
- Spam is held back and never reaches the approval queue. Low confidence and instruction-like text in an email are flagged on the card.
- The Copilot Studio agent never quotes a price and hands over on the first sign of a complaint.

## Licence And Security

MIT, see [LICENSE](LICENSE). To report a security problem, see [SECURITY.md](SECURITY.md) (dwad@gaps2gains.com).

Built by Gaps2Gains. [Book a Free Discovery Call](https://gaps2gains.com/diagnosis)
