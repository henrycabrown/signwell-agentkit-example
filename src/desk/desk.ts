import type { ToolRunner } from './runner';

export type DeskConfig = {
  /** The SignWell Template every Agreement is created from. */
  templateId: string;
  /** Send real Agreements instead of Test mode ones. */
  live: boolean;
};

export type Deal = { id: string; name: string };
export type Recipient = { email: string; name: string };
export type AgreementStatus =
  | { agreementId: string; name: string; status: string; signed: false }
  | { agreementId: string; name: string; status: string; signed: true; signedPdfUrl: string };

type Json = Record<string, unknown>;

const signedStatuses = new Set(['completed', 'manually completed']);

const asObject = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};

/** HubSpot list endpoints answer `{ results: [...] }`. */
const resultsOf = (value: unknown): Json[] => {
  const results = asObject(value).results;
  return Array.isArray(results) ? results.map(asObject) : [];
};

const str = (value: unknown): string => (value === undefined || value === null ? '' : String(value));

/**
 * What the agent can do for one Sender. Every call goes through the runner,
 * so the desk never holds anyone's SignWell or HubSpot credentials.
 */
export function createDesk(runner: ToolRunner, config: DeskConfig) {
  return {
    /** Finds a Deal by name and takes its first associated contact as the Recipient. */
    async findDeal(dealName: string): Promise<{ deal: Deal; recipient: Recipient }> {
      const search = await runner.run('hubspot', 'hubspot_deals_search', {
        query: dealName,
        limit: 5,
        properties: ['dealname'],
      });
      const deals = resultsOf(search).map((hit): Deal => ({ id: str(hit.id), name: str(asObject(hit.properties).dealname) }));
      if (deals.length === 0) throw new Error(`No Deal in HubSpot matches "${dealName}".`);
      const exact = deals.find((d) => d.name.toLowerCase() === dealName.trim().toLowerCase());
      if (!exact && deals.length > 1) {
        throw new Error(
          `Several Deals match "${dealName}": ${deals.map((d) => d.name).join(', ')}. Ask the Sender which one.`,
        );
      }
      const deal = exact ?? deals[0];

      const associations = await runner.run('hubspot', 'hubspot_record_associations_get', {
        object_type: 'deals',
        object_id: deal.id,
        to_object_type: 'contacts',
      });
      // "First" is the first contact in the order HubSpot returns them.
      const [firstContact] = resultsOf(associations);
      if (!firstContact) throw new Error(`The Deal "${deal.name}" has no associated contact.`);

      const contact = await runner.run('hubspot', 'hubspot_contact_get', {
        // HubSpot's v4 associations API calls it toObjectId; v3 calls it id.
        contact_id: str(firstContact.toObjectId ?? firstContact.id),
        properties: 'email,firstname,lastname',
      });
      const props = asObject(asObject(contact).properties);
      const email = str(props.email);
      if (!email) throw new Error(`The first contact on "${deal.name}" has no email address.`);
      const name = [props.firstname, props.lastname].map(str).filter(Boolean).join(' ') || email;

      return { deal, recipient: { email, name } };
    },

    /**
     * Creates the Agreement from the Template and sends it to the Recipient in
     * one call. It uses Test mode unless the desk is live. The draft-then-send
     * path is avoided because it's unverified whether Test mode survives it.
     */
    async sendAgreement({ deal, recipient }: { deal: Deal; recipient: Recipient }) {
      const testMode = !config.live;
      const name = `NDA for ${deal.name}`;
      const created = await runner.run('signwell', 'signwell_create_document_from_template', {
        template_id: config.templateId,
        draft: false,
        test_mode: testMode,
        name,
        recipients: [{ id: '1', placeholder_name: 'Client', email: recipient.email, name: recipient.name }],
        metadata: { hubspot_deal_id: deal.id },
      });
      const agreement = asObject(created);
      const agreementId = str(agreement.id);
      if (!agreementId) throw new Error('SignWell did not return an Agreement ID.');
      return { agreementId, name: str(agreement.name) || name, testMode };
    },

    /**
     * Adds a note to a Deal. HubSpot's note tool can't attach the note to a
     * record, so this takes two calls: create the note, then associate it.
     */
    async addDealNote({ dealId, body, at = new Date() }: { dealId: string; body: string; at?: Date }) {
      const created = await runner.run('hubspot', 'hubspot_note_create', {
        props: { hs_note_body: body, hs_timestamp: String(at.getTime()) },
      });
      const noteId = str(asObject(created).id);
      if (!noteId) throw new Error('HubSpot did not return a note ID.');
      await runner.run('hubspot', 'hubspot_association_create', {
        from_object_type: 'notes',
        from_object_id: noteId,
        to_object_type: 'deals',
        to_object_id: dealId,
      });
      return { noteId, dealId };
    },

    /** Checks whether an Agreement is signed, and if it is, gets the signed PDF link. */
    async checkAgreement(agreementId: string): Promise<AgreementStatus> {
      const document = asObject(await runner.run('signwell', 'signwell_get_document', { id: agreementId }));
      const status = str(document.status);
      const base = { agreementId, name: str(document.name), status };
      // SignWell reports "Completed" once every Recipient has signed, or "Manually completed" when marked as signed.
      if (!signedStatuses.has(status.toLowerCase())) return { ...base, signed: false };

      const pdf = asObject(
        await runner.run('signwell', 'signwell_get_completed_pdf', { id: agreementId, url_only: true }),
      );
      const signedPdfUrl = str(pdf.file_url);
      if (!signedPdfUrl) throw new Error(`The Agreement is signed, but SignWell returned no signed PDF link.`);
      return { ...base, signed: true, signedPdfUrl };
    },
  };
}

export type Desk = ReturnType<typeof createDesk>;
