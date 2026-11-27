import { describe, expect, it } from 'vitest';
import { createDesk } from './desk';
import { fakeRunner } from './fake-runner';

const config = { templateId: 'tmpl_nda', live: false };

const acmeDeal = {
  results: [{ id: '501', properties: { dealname: 'Acme renewal', dealstage: 'contractsent' } }],
  total: 1,
};
const acmeContacts = { results: [{ toObjectId: 901 }, { toObjectId: 902 }] };
const jane = { id: '901', properties: { email: 'jane@acme.test', firstname: 'Jane', lastname: 'Doe' } };

describe('findDeal', () => {
  it('finds the Deal by name and takes its first associated contact as the Recipient', async () => {
    const fake = fakeRunner({
      hubspot_deals_search: acmeDeal,
      hubspot_record_associations_get: acmeContacts,
      hubspot_contact_get: jane,
    });
    const desk = createDesk(fake.runner, config);

    const found = await desk.findDeal('Acme');

    expect(found).toEqual({
      deal: { id: '501', name: 'Acme renewal' },
      recipient: { email: 'jane@acme.test', name: 'Jane Doe' },
    });
    expect(fake.callsTo('hubspot_deals_search')[0].input).toMatchObject({ query: 'Acme' });
    expect(fake.callsTo('hubspot_record_associations_get')[0].input).toMatchObject({
      object_type: 'deals',
      object_id: '501',
      to_object_type: 'contacts',
    });
    expect(fake.callsTo('hubspot_contact_get')[0].input).toMatchObject({ contact_id: '901' });
  });
});

describe('sendAgreement', () => {
  const deal = { id: '501', name: 'Acme renewal' };
  const recipient = { email: 'jane@acme.test', name: 'Jane Doe' };

  it('creates and sends the Agreement from the Template in one call, in Test mode', async () => {
    const fake = fakeRunner({
      signwell_create_document_from_template: { id: 'doc_1', name: 'NDA for Acme renewal', status: 'Pending' },
    });
    const desk = createDesk(fake.runner, config);

    const sent = await desk.sendAgreement({ deal, recipient });

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toEqual({
      connector: 'signwell',
      toolName: 'signwell_create_document_from_template',
      input: {
        template_id: 'tmpl_nda',
        draft: false,
        test_mode: true,
        name: 'NDA for Acme renewal',
        recipients: [{ id: '1', placeholder_name: 'Client', email: 'jane@acme.test', name: 'Jane Doe' }],
        metadata: { hubspot_deal_id: '501' },
      },
    });
    expect(sent).toMatchObject({ agreementId: 'doc_1', testMode: true });
  });

  it('sends a real Agreement when the desk is live', async () => {
    const fake = fakeRunner({ signwell_create_document_from_template: { id: 'doc_2' } });
    const desk = createDesk(fake.runner, { ...config, live: true });

    const sent = await desk.sendAgreement({ deal, recipient });

    expect(fake.calls[0].input).toMatchObject({ test_mode: false, draft: false });
    expect(sent.testMode).toBe(false);
  });
});

describe('addDealNote', () => {
  it('creates a note and attaches it to the Deal', async () => {
    const fake = fakeRunner({
      hubspot_note_create: { id: '7001', properties: { hs_note_body: 'Agreement sent' } },
      hubspot_association_create: {},
    });
    const desk = createDesk(fake.runner, config);
    const at = new Date('2026-11-27T10:00:00Z');

    const note = await desk.addDealNote({ dealId: '501', body: 'Agreement sent', at });

    expect(fake.calls.map((c) => c.toolName)).toEqual(['hubspot_note_create', 'hubspot_association_create']);
    expect(fake.calls[0].input).toEqual({
      props: { hs_note_body: 'Agreement sent', hs_timestamp: '1795773600000' },
    });
    expect(fake.calls[1].input).toEqual({
      from_object_type: 'notes',
      from_object_id: '7001',
      to_object_type: 'deals',
      to_object_id: '501',
    });
    expect(note).toEqual({ noteId: '7001', dealId: '501' });
  });
});

describe('checkAgreement', () => {
  it('reports an unsigned Agreement without fetching the PDF', async () => {
    const fake = fakeRunner({
      signwell_get_document: { id: 'doc_1', name: 'NDA for Acme renewal', status: 'Pending' },
    });
    const desk = createDesk(fake.runner, config);

    const status = await desk.checkAgreement('doc_1');

    expect(status).toEqual({ agreementId: 'doc_1', name: 'NDA for Acme renewal', status: 'Pending', signed: false });
    expect(fake.callsTo('signwell_get_completed_pdf')).toHaveLength(0);
  });

  it('fetches the signed PDF link once the Agreement is completed', async () => {
    const fake = fakeRunner({
      signwell_get_document: { id: 'doc_1', name: 'NDA for Acme renewal', status: 'Completed' },
      signwell_get_completed_pdf: { file_url: 'https://files.signwell.test/doc_1.pdf' },
    });
    const desk = createDesk(fake.runner, config);

    const status = await desk.checkAgreement('doc_1');

    expect(fake.callsTo('signwell_get_completed_pdf')[0].input).toEqual({ id: 'doc_1', url_only: true });
    expect(status).toEqual({
      agreementId: 'doc_1',
      name: 'NDA for Acme renewal',
      status: 'Completed',
      signed: true,
      signedPdfUrl: 'https://files.signwell.test/doc_1.pdf',
    });
  });

  it('treats a manually completed Agreement as signed', async () => {
    const fake = fakeRunner({
      signwell_get_document: { id: 'doc_1', name: 'NDA', status: 'Manually completed' },
      signwell_get_completed_pdf: { file_url: 'https://files.signwell.test/doc_1.pdf' },
    });
    const desk = createDesk(fake.runner, config);

    const status = await desk.checkAgreement('doc_1');

    expect(status.signed).toBe(true);
  });
});

describe('findDeal when the name is ambiguous', () => {
  const twoAcmeDeals = {
    results: [
      { id: '502', properties: { dealname: 'Acme expansion' } },
      { id: '501', properties: { dealname: 'Acme renewal' } },
    ],
  };

  it('asks which Deal when several match and none matches exactly', async () => {
    const fake = fakeRunner({ hubspot_deals_search: twoAcmeDeals });
    const desk = createDesk(fake.runner, config);

    await expect(desk.findDeal('Acme')).rejects.toThrow(/Acme expansion.*Acme renewal/);
    expect(fake.callsTo('hubspot_record_associations_get')).toHaveLength(0);
  });

  it('takes the exact match when there is one', async () => {
    const fake = fakeRunner({
      hubspot_deals_search: twoAcmeDeals,
      hubspot_record_associations_get: { results: [{ id: '901' }] },
      hubspot_contact_get: jane,
    });
    const desk = createDesk(fake.runner, config);

    const found = await desk.findDeal('acme renewal');

    expect(found.deal).toEqual({ id: '501', name: 'Acme renewal' });
    expect(fake.callsTo('hubspot_contact_get')[0].input).toMatchObject({ contact_id: '901' });
  });
});

describe('checkAgreement without a PDF link', () => {
  it('fails rather than report a signed Agreement with a blank link', async () => {
    const fake = fakeRunner({
      signwell_get_document: { id: 'doc_1', name: 'NDA', status: 'Completed' },
      signwell_get_completed_pdf: {},
    });
    const desk = createDesk(fake.runner, config);

    await expect(desk.checkAgreement('doc_1')).rejects.toThrow(/signed PDF/);
  });
});
