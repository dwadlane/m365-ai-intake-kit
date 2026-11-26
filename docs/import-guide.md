# Import Guide

How to take the flows and the agent from this repo into a real Microsoft 365 tenant.

> The flows in `power-automate/` are authored as exportable definitions. They have not yet been exported from a live tenant. Treat the first import as a build and test pass: connector operation ids and parameter names are written from the connector reference, and the import step will tell you quickly if one needs a small fix. CI proves the files are well formed and consistent. It cannot prove a connector accepts them.

## What You Need First

| Item | Notes |
| --- | --- |
| A Power Platform environment with a Dataverse database | Needed for solutions and for the Approvals connector. Start with a Developer or Sandbox environment, never Production |
| A shared mailbox | For example `hello@yourcompany.com`. The service account needs Full Access to read it |
| A SharePoint site | One site for the intake list, one library for approved Copilot Studio answers |
| A Teams team and channel | Where cards, escalations and the daily summary post |
| An Azure OpenAI resource with a chat deployment | Or swap the two `Http` steps for AI Builder prompts, see [risks](risks.md) |
| Licences | See the licensing rows in [risks](risks.md). The `Http` action is premium |

## 1. Create The Solution

1. Open make.powerapps.com, pick the environment, then Solutions, then New solution.
2. Name it `M365 AI Intake Kit`. Create a publisher with the prefix `g2g`. The prefix must be `g2g` so the environment variable and connection reference names in the flow files match.
3. Keep the solution unmanaged in Dev. Managed versions are produced later, see [ALM notes](alm.md).

## 2. Create The SharePoint List

Create a list called `Intake Items` on the intake site with these columns.

| Column | Type | Notes |
| --- | --- | --- |
| Title | Single line | Email subject |
| Category | Choice | `quote`, `booking`, `complaint`, `spam` |
| Urgency | Choice | `normal`, `high` |
| Confidence | Number | 0 to 1 |
| Summary | Multiple lines (plain text) | One sentence |
| FromAddress | Single line | Sender |
| ReceivedAt | Date and time | |
| MessageId | Single line | Outlook message id |
| BodyExcerpt | Multiple lines (plain text) | First 1500 characters |
| NeedsReview | Yes or No | Low confidence or instruction-like text |
| Status | Choice | `Awaiting Review`, `Escalated`, `Drafted`, `Rejected`, `Expired`, `Held Back` |

The internal column names must match the names above, because the flows write to `item/Category/Value`, `item/Status/Value` and so on. Create each column with the exact name first, then rename the display name if you want.

Prefer Dataverse? Create a table with the same columns and replace the three SharePoint operations (`PostItem`, `PatchItem`, `GetItems`) and the trigger (`GetOnNewItems`) with their Dataverse equivalents (add a row, update a row, list rows, when a row is added). The expressions that read `Category/Value` become plain choice reads.

## 3. Add Environment Variables

In the solution, add one environment variable per row in the table in [connections.md](../power-automate/connections.md#environment-variables). Use the schema names exactly, for example `g2g_SharedMailboxAddress`. Text variables are read in the flows as `@parameters('Display Name (schema_name)')`. The Azure OpenAI key is different: give it the type Secret, back it with Azure Key Vault, and let the service account read it. The flows fetch it at run time with the Dataverse action `RetrieveEnvironmentVariableSecretValue`, because a secret cannot be read through a plain parameter. Grant the Dataverse environment access to the vault first (see Microsoft Learn, environment variables with Azure Key Vault secrets).

## 4. Add Connection References

Add five connection references to the solution and bind each to a connection owned by the service account.

| Display name | Logical name | Connector |
| --- | --- | --- |
| Intake Outlook | `g2g_sharedoffice365_intake` | Office 365 Outlook |
| Intake SharePoint | `g2g_sharedsharepointonline_intake` | SharePoint |
| Intake Teams | `g2g_sharedteams_intake` | Microsoft Teams |
| Intake Approvals | `g2g_sharedapprovals_intake` | Approvals |
| Intake Dataverse | `g2g_shareddataverse_intake` | Microsoft Dataverse |

## 5. Bring In The Flows

Each file in `power-automate/` has the same shape as the `clientdata` that Power Automate stores for a solution flow: `properties.connectionReferences`, `properties.definition` and `schemaVersion`. There are two ways to load one.

### Option A: Dataverse Web API (quickest to try)

Cloud flows are rows in the `workflows` table. Generate the request body, then post it with a token for your environment.

```bash
npm run payload -- power-automate/flow-a-intake-and-classify.json > flow-a.payload.json
```

```powershell
$env  = "https://yourorg.crm.dynamics.com"
$tok  = (az account get-access-token --resource $env --query accessToken -o tsv)
Invoke-RestMethod -Method Post -Uri "$env/api/data/v9.2/workflows" `
  -Headers @{ Authorization = "Bearer $tok"; "Content-Type" = "application/json" } `
  -InFile flow-a.payload.json
```

Then add the new flow to the solution with Add existing, Automation, Cloud flow. Flows created this way arrive turned off. Open each one, fix any connection warnings, and turn it on in the order B, C, A so the downstream flows are ready when A starts creating items.

### Option B: Pack a solution with the Power Platform CLI

1. `pac solution init --publisher-name Gaps2Gains --publisher-prefix g2g` in an empty folder.
2. Export your empty `M365 AI Intake Kit` solution with `pac solution export --unmanaged`, unzip it, and place each flow JSON under `Workflows/` using the file name pattern the export uses (`<FlowName>-<GUID>.json`), adding a matching `<Workflow>` entry for each in `customizations.xml`.
3. `pac solution pack` then `pac solution import`.

Option B is the right route for a team, because the result is a single versioned solution you can check in and deploy through a pipeline.

## 6. Import The Copilot Studio Agent

The agent spec in `copilot-studio/agent.yaml` is a build guide, not an import file.

1. In Copilot Studio create a new agent, add the instructions from the spec, and add the SharePoint knowledge source with the approved answers library.
2. Turn on generative answers and keep the answer source limited to the knowledge source.
3. Set the agent authentication to Authenticate with Microsoft and publish to Teams or an authenticated page. SharePoint knowledge answers as the signed in user, so anonymous website visitors get no SharePoint answers (see the note in `copilot-studio/README.md`). Then create the three topics in the designer using the trigger phrases and nodes in the spec. The three agent flows named in the spec (Create Quote Request, Get Booking Status, Create Callback Request) are small Power Automate flows that write to the same `Intake Items` list.
4. Paste the 30 test utterances into the test pane and check each lands on the right topic.
5. Add the escalation rules from the `escalation` block. Publish to a test channel first.

## 7. Smoke Test

1. Send an email to the shared mailbox from a personal address: "Can I get a quote to repaint a bathroom?"
2. Within a couple of minutes an item should appear in `Intake Items` with Category `quote` and Status `Awaiting Review`, and a card should land in the Teams channel.
3. An approval request should arrive in the Approvals app with the proposed reply. Approve it.
4. A draft reply should appear in the Drafts folder of the connection owner's mailbox. Nothing is sent. A person edits and sends it.
5. Leave a second request unanswered for 2 hours and check that the escalation post appears and the item Status becomes `Escalated`.
6. Run Flow C by hand with Run now and check the summary post.

If a step fails, open the run history, find the failed action, and compare its inputs against the connector's own action in the designer. That comparison is the fastest way to fix an operation id or parameter name.
