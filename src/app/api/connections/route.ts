import { connectionStates, loadConfig, scalekitClient } from '@/desk';

/** Whether the Sender has connected SignWell and HubSpot. */
export async function GET(request: Request) {
  const sender = new URL(request.url).searchParams.get('sender') ?? '';
  const config = loadConfig();
  if (!config.senders.includes(sender)) {
    return Response.json({ error: 'Unknown Sender.' }, { status: 400 });
  }
  return Response.json(await connectionStates(scalekitClient(config), config, sender));
}
