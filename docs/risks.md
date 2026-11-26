# Risk Table

The things that most often hurt a Power Automate and Copilot Studio rollout, and what this kit does about each. Limits change. Check the current numbers on Microsoft Learn (Power Platform requests limits and allocations, and each connector's own page) before you size a rollout.

## Looping Flows

| Risk | Why it happens | What the kit does |
| --- | --- | --- |
| Flow A triggers on its own output | The trigger watches the shared mailbox. If the flow wrote into the same mailbox it would fire again | Flow A only reads the Inbox folder. Drafts go to Drafts, which the trigger does not watch. A trigger condition also skips mail from the shared mailbox itself, from `noreply` senders and automatic replies |
| Flow B triggers on its own updates | A "created or modified" trigger fires on every PatchItem | Flow B uses "when an item is created" with a trigger condition on Status, so its own updates never restart it |
| Two flows feeding each other | A updates a row that B watches, B updates a row that A watches | Data flows one way: A creates, B updates, C reads. Nothing watches a modified event |
| A loop that is not caught for hours | Nobody checks run history | Each flow has a failure scope that posts a link to the failed run in Teams, so a bad run is seen the same day |

Add a concurrency limit on the trigger if a mailbox can receive bursts, and set it to a small number such as 5.

## Throttling And Limits

| Limit | Effect | Mitigation |
| --- | --- | --- |
| Connector call limits per connection (Outlook, SharePoint, Teams each have their own per minute caps) | HTTP 429 and slow or failed runs under a burst | Keep to one connection per connector, keep triggers at one minute polling, and avoid loops that call a connector per row. The Azure OpenAI call uses an exponential retry policy |
| Power Platform requests per 24 hours, set by licence (every action is a request) | Flows slow down or stop when the allocation is used up | Count actions per run times runs per day. Flow B is the heaviest because it waits. Use fewer actions per item, or a per flow licence for volume |
| Wait for an approval limit | A run can wait at most 30 days. This kit waits 2 hours, escalates, then waits 22 hours more | Expiry sets Status to `Expired` and creates no draft |
| Azure OpenAI tokens per minute | 429 from the model under a burst | Deployment quota sized for peak, short prompts (the email excerpt is cut at 4000 characters), retry policy on the action |
| SharePoint list view threshold | Large lists make filtered reads fail | Flow C filters on Created, which is indexed, and pages with a top of 500. Add an index on Status if the list passes several thousand rows |

## Data Loss Prevention (DLP) Policies

| Risk | Detail | Mitigation |
| --- | --- | --- |
| The `Http` connector is blocked or in the wrong group | Many tenants block HTTP, or place it in Non-business while SharePoint and Outlook are Business. A flow cannot mix the groups, so the flow fails to save or turn on | Ask the tenant admin early. Either move the connector, create an environment specific policy, or use the AI Builder alternative below |
| Teams, Outlook and SharePoint in different groups | Same problem for the core connectors | Confirm all five connectors in this kit (Outlook, SharePoint, Teams, Approvals, Dataverse) sit in the Business group of the environment's policy |
| Endpoint filtering | A policy can allow HTTP only to listed addresses | Add your Azure OpenAI endpoint host to the allow list |
| Customer text leaves Microsoft 365 for your Azure OpenAI resource | The classification and draft prompts contain email text | Use a resource in the region you need, set content logging to match your policy, and keep prompts to the excerpt, not whole threads |

## Licensing Gotchas

| Item | Gotcha |
| --- | --- |
| Premium connectors | The `Http` action is premium. Any flow using it needs a Power Automate Premium licence for its owner, or a per flow licence. A Microsoft 365 licence alone covers standard connectors only |
| Approvals | Needs a Dataverse database in the environment. Standard connector, but the environment must have Dataverse |
| Dataverse as the data store | Dataverse tables are a premium feature. SharePoint lists are not, which is why the kit defaults to a list |
| Service account licences | A flow owned by a service account needs a licence for that account. Unlicensed owners are a common reason a flow stops |
| AI Builder alternative | Replace the two `Http` steps with an AI Builder prompt action to stay inside Microsoft for billing. It consumes AI Builder credits (now sold as Copilot Credits in some plans), and removes the need for the premium `Http` action but adds the credit cost. Compare both on real volume |
| Copilot Studio | Billed by messages or credits, not per user. Estimate monthly chat sessions before agreeing a price. Generative answers count toward the allowance |
| Shared mailbox | A shared mailbox needs no licence for itself up to the storage limit, but the connection identity needs access. Read the current Exchange Online terms before adding archives or litigation hold |

## Operational Risks

| Risk | Mitigation |
| --- | --- |
| A model misclassifies and a customer waits | Low confidence and instruction-like text set `NeedsReview` and show on the card. A person sees every item either way |
| A prompt injection in an email | The prompts mark the email as untrusted data, the output is parsed against a fixed schema, an unknown category falls back to `quote`, and the reply is only ever a draft that a person reads |
| The approver is away | The 2 hour escalation posts to the channel naming the manager. Add a second approver in `g2g_ApproverEmails` |
| The draft lands in the wrong mailbox | `DraftEmail` writes to the connection owner's Drafts. If drafts must sit in the shared mailbox, create them with Microsoft Graph `createReply` against the shared mailbox (see the [Graph script](../graph/README.md)) |
| The agent is published to an anonymous web chat | SharePoint knowledge answers as the signed in user, so anonymous visitors get no SharePoint answers. Publish to Teams or an authenticated page, or add the public website as a knowledge source for the anonymous channel |
| A maker edits a flow in Prod | Managed solutions block this. See [ALM notes](alm.md) |
