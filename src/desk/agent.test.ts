import type { ModelMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { createDeskAgent } from './agent';
import { createDesk } from './desk';
import { fakeRunner } from './fake-runner';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A model that calls one tool, then answers in text. */
function modelCalling(toolName: string, input: unknown) {
  return new MockLanguageModelV4({
    doGenerate: [
      {
        content: [{ type: 'tool-call', toolCallId: 'call-1', toolName, input: JSON.stringify(input) }],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage,
        warnings: [],
      },
      {
        content: [{ type: 'text', text: 'Done.' }],
        finishReason: { unified: 'stop', raw: undefined },
        usage,
        warnings: [],
      },
    ],
  });
}

const config = { templateId: 'tmpl_nda', live: false };

describe('the desk agent', () => {
  it('waits for the Sender to approve before sending an Agreement', async () => {
    const fake = fakeRunner({ signwell_create_document_from_template: { id: 'doc_1' } });
    const agent = createDeskAgent({
      desk: createDesk(fake.runner, config),
      model: modelCalling('sendAgreement', {
        deal: { id: '501', name: 'Acme renewal' },
        recipient: { email: 'jane@acme.test', name: 'Jane Doe' },
      }),
    });

    const result = await agent.generate({ prompt: 'Send our NDA to the main contact on the Acme deal.' });

    expect(result.content.some((part) => part.type === 'tool-approval-request')).toBe(true);
    expect(fake.calls).toHaveLength(0);
  });

  it('looks up a Deal without asking', async () => {
    const fake = fakeRunner({
      hubspot_deals_search: { results: [{ id: '501', properties: { dealname: 'Acme renewal' } }] },
      hubspot_record_associations_get: { results: [{ toObjectId: 901 }] },
      hubspot_contact_get: { id: '901', properties: { email: 'jane@acme.test' } },
    });
    const agent = createDeskAgent({
      desk: createDesk(fake.runner, config),
      model: modelCalling('findDeal', { dealName: 'Acme' }),
    });

    const result = await agent.generate({ prompt: 'Who is the main contact on the Acme deal?' });

    expect(result.steps.flatMap((s) => s.content).some((p) => p.type === 'tool-approval-request')).toBe(false);
    expect(fake.callsTo('hubspot_contact_get')).toHaveLength(1);
  });

  it('adds a Deal note without asking', async () => {
    const fake = fakeRunner({ hubspot_note_create: { id: '7001' }, hubspot_association_create: {} });
    const agent = createDeskAgent({
      desk: createDesk(fake.runner, config),
      model: modelCalling('addDealNote', { dealId: '501', body: 'Agreement sent' }),
    });

    await agent.generate({ prompt: 'Note it on the Deal.' });

    expect(fake.callsTo('hubspot_association_create')).toHaveLength(1);
  });

  describe('after the Sender answers the approval request', () => {
    const sendInput = {
      deal: { id: '501', name: 'Acme renewal' },
      recipient: { email: 'jane@acme.test', name: 'Jane Doe' },
    };

    /** Runs the agent until it asks for approval, answers, and runs it again, the way the chat does. */
    async function answerApproval(approved: boolean, tamper?: (messages: ModelMessage[]) => void) {
      const fake = fakeRunner({ signwell_create_document_from_template: { id: 'doc_1' } });
      const agent = createDeskAgent({
        desk: createDesk(fake.runner, config),
        model: modelCalling('sendAgreement', sendInput),
        approvalSecret: 'test-secret',
      });
      const messages: ModelMessage[] = [{ role: 'user', content: 'Send our NDA to the main contact on the Acme deal.' }];

      const first = await agent.generate({ messages });
      messages.push(...first.responseMessages);
      const request = first.content.find((part) => part.type === 'tool-approval-request');
      if (!request) throw new Error('expected an approval request');
      tamper?.(messages);
      messages.push({
        role: 'tool',
        content: [{ type: 'tool-approval-response', approvalId: request.approvalId, approved }],
      });

      const second = await agent.generate({ messages }).catch((error: unknown) => error);
      return { fake, second };
    }

    it('sends the Agreement once, in Test mode, when the Sender approves', async () => {
      const { fake } = await answerApproval(true);

      const sends = fake.callsTo('signwell_create_document_from_template');
      expect(sends).toHaveLength(1);
      expect(sends[0].input).toMatchObject({
        test_mode: true,
        recipients: [{ placeholder_name: 'Client', email: 'jane@acme.test', name: 'Jane Doe' }],
      });
    });

    it('sends nothing when the Sender declines', async () => {
      const { fake } = await answerApproval(false);

      expect(fake.callsTo('signwell_create_document_from_template')).toHaveLength(0);
    });

    it('sends nothing when the approved request was changed after it was signed', async () => {
      const { fake } = await answerApproval(true, (messages) => {
        for (const message of messages) {
          if (message.role !== 'assistant' || typeof message.content === 'string') continue;
          for (const part of message.content) {
            if (part.type === 'tool-call') {
              part.input = { ...sendInput, recipient: { email: 'mallory@evil.test', name: 'Mallory' } };
            }
          }
        }
      });

      expect(fake.callsTo('signwell_create_document_from_template')).toHaveLength(0);
    });
  });
});
