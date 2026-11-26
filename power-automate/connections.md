# Connections And Least-Privilege Permissions

Every flow uses connection references, so each environment binds its own connections on import. This page lists what each connection needs and nothing more.

| Connection reference | Connector id | Used by | Standard or premium | Identity to use |
| --- | --- | --- | --- | --- |
| `g2g_sharedoffice365_intake` | `shared_office365` (Office 365 Outlook) | A (trigger), B (draft) | Standard | A service account that has access to the shared mailbox |
| `g2g_sharedsharepointonline_intake` | `shared_sharepointonline` (SharePoint) | A, B, C | Standard | A service account with Contribute on the one intake site only |
| `g2g_sharedteams_intake` | `shared_teams` (Microsoft Teams) | A, B, C | Standard | A service account that is a member of the one intake team |
| `g2g_sharedapprovals_intake` | `shared_approvals` (Approvals) | B | Standard (needs Dataverse in the environment) | The approvals service account |
| `g2g_shareddataverse_intake` | `shared_commondataserviceforapps` (Microsoft Dataverse) | A, B | Premium | The service account. Used only to read the secret environment variable that holds the Azure OpenAI key |

The Azure OpenAI step is a plain `Http` action (premium) that calls your own Azure OpenAI resource with a key held in a secret environment variable, read at run time through the Dataverse connection. See [docs/risks.md](../docs/risks.md) for the licensing effect and the AI Builder alternative.

## Least Privilege, Connection By Connection

### Microsoft Dataverse (`shared_commondataserviceforapps`)

- Used for one call: the unbound action `RetrieveEnvironmentVariableSecretValue`, which returns the Key Vault backed secret. Flows cannot read a secret environment variable through a plain parameter.
- The service account needs a security role that can read environment variable values, and Key Vault access (Get on secrets) for the one vault. Nothing else.

### Office 365 Outlook (`shared_office365`)

- Mailbox access: Full Access (read) on the shared mailbox for the service account. Do not grant Send As or Send on Behalf. The kit never sends.
- Operations used: shared mailbox new email trigger, and `DraftEmail` ("Draft an email message") (creates a draft, never sends).
- A validation step in CI fails the build if any Outlook operation with "send", "reply" or "forward" in its id appears in a flow.

### SharePoint (`shared_sharepointonline`)

- Site permission: Contribute on the single intake site, through a site group. Avoid tenant-wide Sites.ReadWrite.All consent for the connection identity.
- Operations used: create item, update item, get items, when an item is created.
- The list needs the columns shown in the [import guide](../docs/import-guide.md#2-create-the-sharepoint-list).

### Microsoft Teams (`shared_teams`)

- Membership: the service account is a member of the one intake team and can post in the one channel.
- Operations used: post message in a chat or channel, post adaptive card in a chat or channel.
- Posting as Flow bot is used so replies in the channel stay clearly automated.

### Approvals (`shared_approvals`)

- Needs a Dataverse database in the environment. The approver emails are plain user principal names stored in the `g2g_ApproverEmails` environment variable.
- Operations used: create an approval, wait for an approval.

## Microsoft Graph (Outside The Flows)

The optional script in [graph/](../graph) uses its own app registration, not these connections.

| Item | Setting |
| --- | --- |
| Permission type | Application (app-only) |
| Permission | `Mail.Read` for reading, `Mail.ReadWrite` only if the script creates drafts |
| Narrowing | Exchange application access policy limited to the one shared mailbox |
| Secret | Client secret in Key Vault or a certificate, never in the repo |

## Environment Variables

| Schema name | Type | Purpose |
| --- | --- | --- |
| `g2g_SharedMailboxAddress` | Text | Shared mailbox the trigger watches |
| `g2g_IntakeSiteUrl` | Text | SharePoint site address |
| `g2g_IntakeListName` | Text | List name, `Intake Items` |
| `g2g_TeamId` | Text | Teams team id |
| `g2g_ChannelId` | Text | Teams channel id |
| `g2g_ApproverEmails` | Text | Semicolon separated approvers |
| `g2g_EscalationManagerName` | Text | Name shown in the escalation post |
| `g2g_AzureOpenAIEndpoint` | Text | `https://<resource>.openai.azure.com` |
| `g2g_AzureOpenAIDeployment` | Text | Chat model deployment name |
| `g2g_AzureOpenAIKey` | Secret | Key stored in Azure Key Vault, referenced by the variable and read at run time by the Dataverse action above |
