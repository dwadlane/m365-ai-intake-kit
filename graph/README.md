# Graph: Read One Shared Mailbox, App Only

A small TypeScript script that reads the intake shared mailbox with Microsoft Graph REST (`fetch`, no SDK) using an app-only token. It exists to show how to do the same job as the flow trigger from code, and how to keep the permission scoped to one mailbox.

```bash
npm install
npm run graph -- --mock --top 5     # fixture emails, no tenant needed
```

Live mode needs the environment variables in `.env.example`. If any credential is missing the script runs in mock mode, so it never half-runs against a real tenant.

## Files

| File | What it does |
| --- | --- |
| `src/graph.ts` | Token request, inbox read with paging and throttling retry, reply draft creation |
| `src/cli.ts` | Prints the newest messages |

There is deliberately no send function. `createReplyDraft` calls `createReply`, which leaves a draft in the mailbox for a person.

## The Important Part: Scope The App To One Mailbox

An app registration with the application permission `Mail.Read` can read every mailbox in the tenant. That is almost never what a customer wants. Narrow it with an Exchange Online application access policy.

1. Create the app registration. Add the Microsoft Graph application permission `Mail.Read` (add `Mail.ReadWrite` only if the script must create drafts). Grant admin consent.
2. Create a mail-enabled security group that contains only the intake shared mailbox, for example `intake-mailbox-scope@yourcompany.com`.
3. In Exchange Online PowerShell, restrict the app to that group.

```powershell
New-ApplicationAccessPolicy -AppId <app-client-id> `
  -PolicyScopeGroupId intake-mailbox-scope@yourcompany.com `
  -AccessRight RestrictAccess `
  -Description "Intake app may only reach the intake shared mailbox"
```

4. Test it. Expect `Granted` for the intake mailbox and `Denied` for anyone else.

```powershell
Test-ApplicationAccessPolicy -Identity hello@yourcompany.com -AppId <app-client-id>
Test-ApplicationAccessPolicy -Identity someone.else@yourcompany.com -AppId <app-client-id>
```

5. Allow time for the policy to take effect (it can take a while), then run the script. A 403 on the shared mailbox usually means the policy has not caught up or the mailbox is not in the group. A script that works for other mailboxes means the policy is missing.

Microsoft is moving this control to Role Based Access Control for Applications in Exchange Online. Application access policies still work today, but check the current guidance on Microsoft Learn before building a new rollout and prefer RBAC for Applications where your tenant supports it. The goal is the same either way: the app can reach one mailbox, not all of them.

## Secrets

Use a certificate or a client secret stored in Key Vault. Never commit it. This repo reads `GRAPH_CLIENT_SECRET` from the environment only.
