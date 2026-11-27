import { randomBytes } from 'node:crypto';
import { createDeskAgent } from './agent';
import { type Config, loadConfig } from './config';
import { createDesk } from './desk';
import { deskModel } from './model';
import { scalekitClient, scalekitRunner } from './scalekit';

export { createDeskAgent, type DeskUIMessage } from './agent';
export { type Config, listSenders, loadConfig } from './config';
export { authorizationLink, connectionStates, connectors, scalekitClient, scalekitRunner } from './scalekit';

// Signs approval requests so a browser can't forge a Sender's approval. Without
// TOOL_APPROVAL_SECRET, a random secret per server process is enough for local use.
const approvalSecret = process.env.TOOL_APPROVAL_SECRET || randomBytes(32).toString('base64');

/** The desk agent acting as one Sender. The web app builds it here, and the CLI uses the same Scalekit helpers. */
export function agentFor(sender: string, config: Config = loadConfig()) {
  if (!config.senders.includes(sender)) {
    throw new Error(`"${sender}" isn't in SENDERS (${config.senders.join(', ')}).`);
  }
  if (!config.templateId) throw new Error('Set SIGNWELL_TEMPLATE_ID in .env (see .env.example).');
  const desk = createDesk(scalekitRunner(scalekitClient(config), config, sender), config);
  return createDeskAgent({ desk, model: deskModel(), approvalSecret });
}
