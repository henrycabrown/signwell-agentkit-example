import { type InferAgentUIMessage, type LanguageModel, ToolLoopAgent, isStepCount, tool } from 'ai';
import { z } from 'zod';
import type { Desk } from './desk';

const instructions = `You are SignWell Contract Desk. You send Agreements for the Sender from their SignWell account and keep their HubSpot Deals up to date.

To send an Agreement:
1. Call findDeal to find the Deal and its Recipient (the Deal's first associated contact).
2. Call sendAgreement with that Deal and Recipient. The Sender approves or declines in the confirmation card, which already shows the Recipient, Deal, document name, and Test mode. Do not ask them again in your reply, and do not repeat those details or the Deal ID.
3. Once it's sent, call addDealNote on the Deal. Say the Agreement was sent through SignWell, to whom, its name and its Agreement ID, and whether it's in Test mode.

To check whether an Agreement is signed, call checkAgreement with its Agreement ID. You can find the ID earlier in this conversation. If you can't, ask the Sender for it. If it's signed and you haven't already noted that in this conversation, call addDealNote on its Deal with the signed PDF link. If you don't know the Deal, call findDeal first.

Rules:
- Never change a Deal's stage or any other Deal property. You can only add notes.
- If the Sender declines a sendAgreement call, don't retry it. Ask what they'd like to change.
- Say "Agreement" and "Recipient", not "contract" or "signer".
- Keep replies short.`;

const dealSchema = z.object({ id: z.string(), name: z.string() });
const recipientSchema = z.object({ email: z.email(), name: z.string() });

/** The only tools the model sees. There's no Deal-update tool, so the agent can't change a Deal stage. */
export function deskTools(desk: Desk) {
  return {
    findDeal: tool({
      description: "Find a HubSpot Deal by name and its first associated contact, who becomes the Agreement's Recipient.",
      inputSchema: z.object({ dealName: z.string().describe('The Deal name, or part of it, such as "Acme".') }),
      execute: ({ dealName }) => desk.findDeal(dealName),
    }),
    sendAgreement: tool({
      description:
        "Create an Agreement from the Sender's NDA Template and send it to the Recipient for signature. The Sender must approve it first.",
      inputSchema: z.object({ deal: dealSchema, recipient: recipientSchema }),
      execute: (input) => desk.sendAgreement(input),
    }),
    addDealNote: tool({
      description: 'Add a note to a HubSpot Deal. Use it to record a sent or signed Agreement.',
      inputSchema: z.object({ dealId: z.string(), body: z.string() }),
      execute: (input) => desk.addDealNote(input),
    }),
    checkAgreement: tool({
      description: 'Check whether a SignWell Agreement is signed. If it is, this also returns the signed PDF link.',
      inputSchema: z.object({ agreementId: z.string() }),
      execute: ({ agreementId }) => desk.checkAgreement(agreementId),
    }),
  };
}

export function createDeskAgent({
  desk,
  model,
  approvalSecret,
}: {
  desk: Desk;
  model: LanguageModel;
  /** Signs approval requests, so a client can't forge a Sender's approval. */
  approvalSecret?: string;
}) {
  return new ToolLoopAgent({
    model,
    instructions,
    tools: deskTools(desk),
    // Only sending an Agreement needs the Sender's approval. Lookups, status checks and Deal notes run straight away.
    toolApproval: { sendAgreement: 'user-approval' },
    experimental_toolApprovalSecret: approvalSecret,
    stopWhen: isStepCount(10),
  });
}

export type DeskAgent = ReturnType<typeof createDeskAgent>;
export type DeskUIMessage = InferAgentUIMessage<DeskAgent>;
