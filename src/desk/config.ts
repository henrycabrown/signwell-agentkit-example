import type { Connector } from './runner';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} in .env (see .env.example).`);
  return value;
}

/** Reads the desk's settings from the environment. */
export function loadConfig() {
  return {
    scalekit: {
      environmentUrl: required('SCALEKIT_ENVIRONMENT_URL'),
      clientId: required('SCALEKIT_CLIENT_ID'),
      clientSecret: required('SCALEKIT_CLIENT_SECRET'),
    },
    /** The connection name of each connector in your Scalekit dashboard. */
    connections: {
      signwell: process.env.SIGNWELL_CONNECTION_NAME || 'signwell',
      hubspot: process.env.HUBSPOT_CONNECTION_NAME || 'hubspot',
    } satisfies Record<Connector, string>,
    senders: listSenders(),
    /** Checked when the agent is built, so `pnpm connect` works before you have a Template. */
    templateId: process.env.SIGNWELL_TEMPLATE_ID || '',
    live: process.env.SIGNWELL_LIVE === 'true',
  };
}

export type Config = ReturnType<typeof loadConfig>;

/** The Senders in the header switcher. Each name is a Scalekit identifier. */
export function listSenders(): string[] {
  return (process.env.SENDERS || 'alice,bob')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}
