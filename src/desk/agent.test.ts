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
});
