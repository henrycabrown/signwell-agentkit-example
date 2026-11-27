import { ConnectorStatus, ScalekitClient } from '@scalekit-sdk/node';
import type { Config } from './config';
import type { Connector, ToolRunner } from './runner';

export const connectors: Connector[] = ['signwell', 'hubspot'];

export function scalekitClient(config: Config) {
  const { environmentUrl, clientId, clientSecret } = config.scalekit;
  return new ScalekitClient(environmentUrl, clientId, clientSecret);
}

/** Gets the Sender's Connected account for one connector, creating it if needed. */
async function connectedAccount(client: ScalekitClient, config: Config, sender: string, connector: Connector) {
  const { connectedAccount } = await client.actions.getOrCreateConnectedAccount({
    connectionName: config.connections[connector],
    identifier: sender,
  });
  if (!connectedAccount) throw new Error(`Scalekit returned no ${connector} Connected account for ${sender}.`);
  return connectedAccount;
}

export type ConnectionState = { connector: Connector; active: boolean };

/** Whether each of the Sender's Connected accounts is ready to use. Read-only: it never creates an account. */
export async function connectionStates(client: ScalekitClient, config: Config, sender: string) {
  return Promise.all(
    connectors.map(async (connector): Promise<ConnectionState> => {
      const { connectedAccounts } = await client.actions.listConnectedAccounts({
        connectionName: config.connections[connector],
        identifier: sender,
      });
      const active = connectedAccounts.some((a) => a.identifier === sender && a.status === ConnectorStatus.ACTIVE);
      return { connector, active };
    }),
  );
}

/** A link the Sender opens to connect one app: OAuth for HubSpot, an API key form for SignWell. */
export async function authorizationLink(client: ScalekitClient, config: Config, sender: string, connector: Connector) {
  await connectedAccount(client, config, sender, connector);
  const { link } = await client.actions.getAuthorizationLink({
    connectionName: config.connections[connector],
    identifier: sender,
  });
  return link;
}

/** Runs AgentKit tools as one Sender, through their Connected accounts. */
export function scalekitRunner(client: ScalekitClient, config: Config, sender: string): ToolRunner {
  const accountIds = new Map<Connector, string>();
  return {
    async run(connector, toolName, toolInput) {
      let connectedAccountId = accountIds.get(connector);
      if (!connectedAccountId) {
        const account = await connectedAccount(client, config, sender, connector);
        if (account.status !== ConnectorStatus.ACTIVE) {
          throw new Error(`${sender} hasn't connected ${connector} yet. Connect it from the header, or run: pnpm connect ${sender}`);
        }
        connectedAccountId = account.id;
        accountIds.set(connector, connectedAccountId);
      }
      const result = await client.actions.executeTool({ toolName, toolInput, connectedAccountId });
      if (process.env.DESK_DEBUG === 'true') console.log(`[${toolName}]`, JSON.stringify(result.data, null, 2));
      return result.data ?? {};
    },
  };
}
