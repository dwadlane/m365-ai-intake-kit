# Copilot Studio Agent Spec

`agent.yaml` describes the front door chat agent: instructions, one SharePoint knowledge source, generative answers limited to that source, three topics, the escalation rule and 10 test utterances per topic.

It is a spec, not an export. Build it in the designer by working down the file.

| Spec block | Where it goes in Copilot Studio |
| --- | --- |
| `instructions` | Agent, Overview, Instructions |
| `knowledge` | Agent, Knowledge, Add knowledge, SharePoint |
| `generativeAnswers` | Settings, Generative AI. Turn off general knowledge |
| `topics[].triggerPhrases` | Topic, Trigger, Phrases |
| `topics[].nodes` | Topic canvas. `Question` is a Question node, `SearchAndSummarize` is Generative answers, `CallFlow` is Call an action with a Power Automate flow, `Redirect` is Go to another topic |
| `escalation` | The Talk to a Person topic plus the Escalate system topic pointed at it |
| `testing.testUtterances` | Test your agent pane |

## Who Can Talk To It

SharePoint knowledge runs as the signed in user, and the agent is set to Authenticate with Microsoft. Published to Teams or an authenticated page, it works for people with Read on the knowledge library. An anonymous web chat cannot read SharePoint. For that channel, add the public website as a knowledge source (the optional `public-site` entry in the spec) and keep the SharePoint answers for signed in users.

## Topics

- **Get a Quote** collects service, suburb and email, checks the service area against the knowledge source, then writes an `Intake Items` row. It never quotes a price in chat.
- **Booking Status** looks a booking up by reference or email and reads back status and date only. Changes and cancellations go to a person.
- **Talk to a Person** takes a name, number and reason, creates a callback request and alerts the Teams channel.

## The Escalation Rule

The agent hands over, in plain terms, when: the customer asks for a person, two answers in a row have no grounded source, frustration shows twice, the message mentions a complaint, refund, lawyer, damage or injury, or a booking lookup finds nothing. Handing over means a callback request and a Teams alert. The agent never replies as a person and never sends email.

Run `npm run validate:yaml` to check the spec: three topics, 10 test utterances each, valid node links, a SharePoint source and an escalation rule.
