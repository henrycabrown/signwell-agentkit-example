import { createAgentUIStreamResponse } from 'ai';
import { agentFor, listSenders } from '@/desk';

export const maxDuration = 60;

export async function POST(request: Request) {
  const { messages, sender } = await request.json().catch(() => ({}));
  // The Sender switcher stands in for real auth, so the server only accepts Senders listed in SENDERS.
  if (typeof sender !== 'string' || !listSenders().includes(sender)) {
    return Response.json({ error: 'Unknown Sender.' }, { status: 400 });
  }
  let agent;
  try {
    agent = agentFor(sender);
  } catch (error) {
    // Setup problems, such as a missing SIGNWELL_TEMPLATE_ID, show in the chat.
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
  return createAgentUIStreamResponse({ agent, uiMessages: messages });
}
