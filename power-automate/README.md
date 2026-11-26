# Power Automate Flows

Three cloud flows in the workflow definition format that Power Automate stores: `properties.connectionReferences`, `properties.definition` (triggers, actions, `runAfter`, expressions) and `schemaVersion`.

These are authored as exportable definitions. They have not yet been exported from a live tenant. See [docs/import-guide.md](../docs/import-guide.md) for how to load them and what to expect on first import.

| Flow | Trigger | What it does |
| --- | --- | --- |
| A, Intake And Classify | New email in the shared mailbox (polls every minute) | Calls Azure OpenAI to classify the email as quote, booking, complaint or spam, writes a row to the SharePoint list, posts an adaptive card to the Teams channel. Spam is logged and held back with no card |
| B, Approve, Draft And Escalate | New row with Status `Awaiting Review` | Drafts reply text, creates a Teams approval, waits 2 hours, escalates to the manager if nobody answers, waits 22 hours more, then creates an Outlook draft if approved or records Rejected or Expired |
| C, Daily Summary | Weekdays at 5 pm | Counts the last 24 hours by category and status and posts the summary to Teams |

## Reading The Definitions

- Names are in the form `Display Name (g2g_SchemaName)` for environment variables and are read with `@parameters('...')`.
- `runAfter` chains actions. The escalation uses `"TimedOut"` on the first approval wait.
- Every flow wraps its work in a Scope, and a second Scope runs only on `Failed` or `TimedOut` and posts a link to the failed run in Teams.
- The Azure OpenAI key is a secret environment variable. Each flow reads it with the Dataverse unbound action `RetrieveEnvironmentVariableSecretValue`, and `runtimeConfiguration.secureData` hides it from run history.
- The approval waits are `OpenApiConnectionWebhook` actions with a `limit.timeout`, the shape Power Automate uses for "Wait for an approval".
- No action sends email. Flow B uses `DraftEmail`. CI fails if any Outlook operation with "send", "reply" or "forward" in its id is added.

Check the files any time with `npm run validate:flows`.
