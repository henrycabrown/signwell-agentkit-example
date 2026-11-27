import { createAgentUIStreamResponse } from 'ai';
import { agentFor, listSenders } from '@/desk';

export const maxDuration = 60;

export async function POST(request: Request) {
  const { messages, sender } = await request.json();
  // The Sender switcher stands in for real auth, so the server only accepts Senders listed in SENDERS.
  if (typeof sender !== 'string' || !listSenders().includes(sender)) {
    return Response.json({ error: 'Unknown Sender.' }, { status: 400 });
  }
  return createAgentUIStreamResponse({ agent: agentFor(sender), uiMessages: messages });
}
