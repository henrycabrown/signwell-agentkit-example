import { redirect } from 'next/navigation';
import { authorizationLink, connectors, loadConfig, scalekitClient } from '@/desk';
import type { Connector } from '@/desk/runner';

/** Sends the Sender to Scalekit to connect one app. Links expire quickly, so each click makes a fresh one. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sender = params.get('sender') ?? '';
  const connector = params.get('connector') as Connector;
  const config = loadConfig();
  if (!config.senders.includes(sender) || !connectors.includes(connector)) {
    return Response.json({ error: 'Unknown Sender or connector.' }, { status: 400 });
  }
  redirect(await authorizationLink(scalekitClient(config), config, sender, connector));
}
