# ALM Notes

How this solution should move between environments without hand editing.

## Environments

| Environment | Solution type | Who changes it | Purpose |
| --- | --- | --- | --- |
| Dev | Unmanaged | Makers | Build and edit. Source of every export |
| Test | Managed | Pipeline only | Smoke test with test mailbox, test channel, test list |
| Prod | Managed | Pipeline only | The real shared mailbox |

Never edit a flow in Test or Prod. A change made there is lost at the next import and creates an unmanaged layer that blocks upgrades.

## Managed Versus Unmanaged

- Export Unmanaged from Dev to keep source of truth. Export Managed for Test and Prod.
- Managed solutions can be removed cleanly, which is what you want for a customer environment.
- Use Upgrade (not Update) for imports so deleted components are removed. Stage the upgrade, check it, then apply.
- Keep one solution for this kit. Splitting flows from tables across solutions creates ordering problems unless you plan the dependencies.

## What Changes Per Environment

| Item | How it changes | Where it lives |
| --- | --- | --- |
| Mailbox, site, team, channel, approvers, manager name, Azure OpenAI endpoint and deployment | Environment variable values | Deployment settings file |
| Azure OpenAI key | Secret environment variable backed by Key Vault | Key Vault, one vault per environment |
| Connections | Connection references bound to that environment's service account | Deployment settings file |

Generate the settings file once, then keep one per environment.

```bash
pac solution create-settings --solution-zip M365AIIntakeKit_managed.zip --settings-file settings.test.json
```

Fill `EnvironmentVariables` and `ConnectionReferences` per environment and pass the file on import with `--settings-file`.

## Pipelines

Two workable routes, in order of effort.

1. Power Platform Pipelines (built in). Turn on a Pipelines host environment, add Dev, Test and Prod, then deploy from the solution view. Good for a small team that works in the maker portal. Deployment settings are entered in the deploy dialog.
2. Source control and CI (Power Platform Build Tools or the `microsoft/powerplatform-actions` GitHub Actions). Export, unpack with `pac solution unpack`, commit, then build, pack and import on a merge. Good when more than one person edits flows, because the unpacked JSON gives real diffs.

Whichever route you pick:

- Use a service principal or a dedicated deployment account to import, not a person.
- Have the flows owned by a service account in Test and Prod. A flow owned by a person stops when that person leaves or loses a licence.
- Turn flows on after import as a pipeline step, and run the smoke test from [the import guide](import-guide.md#7-smoke-test).

## Versioning And Release

- Bump the solution version on every export (`1.0.0.1` and so on). Tag the repo with the same number.
- Keep the flow JSON in this repo as the reviewable form. When a maker changes a flow in Dev, re-export, unpack, and commit the diff so the repo does not drift from the tenant.
- Write release notes in plain English: what changed for the people who approve replies.

## Rollback

- Keep the previous managed zip. Importing it as an upgrade restores the old flows.
- Because the kit only creates drafts and list rows, a bad release cannot send anything to a customer. The worst outcome is a bad draft or a missing card, both of which a person sees before anything leaves the building.
