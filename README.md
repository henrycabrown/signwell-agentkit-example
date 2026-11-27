# SignWell Contract Desk

A chat agent that sends SignWell Agreements to the contacts on your HubSpot Deals. It's built with the [Vercel AI SDK](https://ai-sdk.dev) and [Scalekit AgentKit](https://docs.scalekit.com/agentkit/overview/). Each Sender connects their own SignWell and HubSpot accounts, and the agent acts as that Sender without ever seeing their credentials.

Scalekit provides auth and actions on behalf of users, with 1,100+ connectors and 55,000+ tools.

## What it does

Ask the agent to send an Agreement. It finds the Deal in HubSpot, asks you to confirm, sends the Agreement through SignWell, and notes it on the Deal:

```
Sender: Send our NDA to the main contact on the Acme deal.

  findDeal          Acme renewal → Jane Doe <jane@acme.example>
  sendAgreement     Send this Agreement in Test mode?
                    Recipient  Jane Doe <jane@acme.example>
                    Template   9f1c…
                    Deal       Acme renewal
                    [Decline] [Send Agreement]  ← you approve
  addDealNote       Note added to Acme renewal

Agent: Sent "NDA for Acme renewal" to Jane Doe in Test mode and noted it on the Deal.

Sender: Has Acme signed?

  checkAgreement    Completed, signed PDF ready
  addDealNote       Signed PDF link added to Acme renewal

Agent: Yes. Jane signed it. I added the signed PDF link to the Deal.
```

| Step | AgentKit tool | Needs approval |
|------|---------------|----------------|
| Find the Deal and its first contact | `hubspot_deals_search`, `hubspot_record_associations_get`, `hubspot_contact_get` | No |
| Create and send the Agreement in one call | `signwell_create_document_from_template` | **Yes** |
| Add a note to the Deal | `hubspot_note_create`, `hubspot_association_create` | No |
| Check whether it's signed and get the signed PDF | `signwell_get_document`, `signwell_get_completed_pdf` | No |

The agent never changes a Deal's stage. It has no tool that can.

## Prerequisites

- A [Scalekit account](https://app.scalekit.com). Under **AgentKit → Connections**, create a **SignWell** connection and a **HubSpot** connection. For HubSpot, choose **Use Scalekit credentials**, so you don't need to register an OAuth app.
- A [SignWell](https://www.signwell.com) account with API access. Create a Template with one Recipient placeholder named `Client`, and copy the Template ID from its URL.
- A HubSpot account with a Deal that has at least one associated contact. Use a contact whose email you can read, because the Agreement is really sent.
- An OpenAI API key (or an Anthropic API key, see below).
- Node.js 20.9+ and [pnpm](https://pnpm.io).

## Setup

**1. Add credentials**

```bash
cp .env.example .env
```

Fill in `.env`:

```env
SCALEKIT_ENVIRONMENT_URL=https://your-env.scalekit.dev
SCALEKIT_CLIENT_ID=skc_...
SCALEKIT_CLIENT_SECRET=...
SENDERS=alice,bob
SIGNWELL_TEMPLATE_ID=...
OPENAI_API_KEY=sk-...
```

> Get your Scalekit credentials at [app.scalekit.com](https://app.scalekit.com) → select your environment → Settings → API Credentials.

Agreements go out in SignWell **Test mode**, which is unbilled and not legally binding. Set `SIGNWELL_LIVE=true` to send real Agreements. To use Claude instead of OpenAI, set `MODEL_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`.

**2. Install**

```bash
pnpm install
```

**3. Connect a Sender's accounts**

```bash
pnpm connect alice
```

This prints a link for each app. The SignWell link asks for the Sender's SignWell API key, and the HubSpot link runs OAuth. The command waits until both Connected accounts are active.

**4. Check the connections**

```bash
pnpm check alice
```

This makes one read-only call to each app and checks that the response has the shape the agent expects:

```
pass  SignWell (signwell_get_me): fields: ...
pass  HubSpot (hubspot_deals_search): 1 Deal(s) returned
```

**5. Run the app**

```bash
pnpm dev
```

Open [localhost:3000](http://localhost:3000), pick a Sender in the header, and type: *Send our NDA to the main contact on the Acme deal.* The header shows each Sender's connections, such as "SignWell ✓ · HubSpot ✗", with a **Connect** link for any app that's missing.

## How it works

```
src/desk/            the agent and its tools, shared by the web app and the CLI
  desk.ts            what the agent can do: findDeal, sendAgreement, addDealNote, checkAgreement
  agent.ts           wraps each one as an AI SDK tool; only sendAgreement needs approval
  scalekit.ts        Connected accounts, authorization links, and running AgentKit tools
  runner.ts          the one interface between the desk and Scalekit (tests use a fake)
src/app/api/chat     streams the agent to the browser
src/components/      the chat, built with AI Elements (Conversation, Message, Tool, Confirmation, Prompt Input)
scripts/             pnpm connect and pnpm check
```

**Each Sender acts as themselves.** A Sender's name is their Scalekit identifier. `scalekit.ts` looks up that Sender's Connected account for each app, then calls `actions.executeTool` with its ID. SignWell and HubSpot tokens and keys stay in Scalekit.

**Sending needs approval.** The agent sets `toolApproval: { sendAgreement: 'user-approval' }`. When the model calls `sendAgreement`, the AI SDK pauses and the browser shows a Confirmation card with the Recipient, Template and Deal. The Agreement is sent only after the Sender approves. Approvals are HMAC-signed, so a browser can't forge one.

**One call creates and sends.** `signwell_create_document_from_template` runs with `draft: false` and `test_mode: true`, so the Agreement is created and sent in the same request.

**Signed status is checked when asked.** There are no webhooks, so the app needs no public URL. When the Sender asks, the agent calls `signwell_get_document`, and once the Agreement is completed, it calls `signwell_get_completed_pdf` for the signed PDF link.

**Bring your own auth.** The header Sender switcher stands in for your app's own auth. In your app, take the Sender's identifier from your session instead. The server only accepts Senders listed in `SENDERS`.

## Tests

```bash
pnpm test
```

The tests drive the desk and the agent against a fake Scalekit runner and a mock model. They check each tool's calls and that only `sendAgreement` waits for approval.

## Learn more

- [Scalekit AgentKit overview](https://docs.scalekit.com/agentkit/overview/)
- [SignWell connector](https://docs.scalekit.com/agentkit/connectors/signwell/)
- [HubSpot connector](https://docs.scalekit.com/agentkit/connectors/hubspot/)
- [SignWell API reference](https://developers.signwell.com/reference)
- [AI SDK tool approvals](https://ai-sdk.dev/docs/agents/tool-approvals)
- [AI Elements](https://ui.shadcn.com/docs/ai-elements)
