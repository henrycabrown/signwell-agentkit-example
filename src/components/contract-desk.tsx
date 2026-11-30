'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai';
import { CheckIcon, LoaderCircleIcon, XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
} from '@/components/ai-elements/confirmation';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import { Message, MessageContent, MessageResponse } from '@/components/ai-elements/message';
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from '@/components/ai-elements/prompt-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { DeskUIMessage } from '@/desk/agent';
import { cn } from '@/lib/utils';

type Props = { senders: string[]; templateId: string; testMode: boolean };

const suggestions = [
  'Send our NDA to the main contact on the Acme deal.',
  'Has Acme signed?',
] as const;

export function ContractDesk({ senders, templateId, testMode }: Props) {
  const [sender, setSender] = useState(senders[0] ?? '');
  const connections = useConnections(sender);

  return (
    <div className="mx-auto flex h-dvh w-full max-w-6xl flex-col px-4 sm:px-8">
      <header className="flex flex-col gap-4 border-b py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-semibold tracking-tight">SignWell Contract Desk</h1>
            <p className="text-sm text-muted-foreground">You approve every Agreement before it is sent.</p>
          </div>
          {testMode && (
            <Badge variant="outline" title="SignWell will not bill this, and the Agreement is not legally binding.">
              Test mode
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Sender</span>
            <select
              className="h-8 rounded-lg border bg-background px-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              title="Switching sender starts a new conversation"
              value={sender}
              onChange={(event) => setSender(event.target.value)}
            >
              {senders.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <ConnectionPills connections={connections} />
        </div>
        <SetupNotices connections={connections} sender={sender} templateId={templateId} />
      </header>
      {/* A new chat per Sender, so one Sender's conversation never reaches another's agent. */}
      <Chat key={sender} sender={sender} templateId={templateId} testMode={testMode} />
    </div>
  );
}

type ConnectionState = { connector: 'signwell' | 'hubspot'; active: boolean };
type Connections = { states: ConnectionState[] | null; error: boolean };

const appNames = { signwell: 'SignWell', hubspot: 'HubSpot' } as const;

function useConnections(sender: string): Connections {
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [states, setStates] = useState<ConnectionState[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch(`/api/connections?sender=${encodeURIComponent(sender)}`)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
        .then(
          (next: ConnectionState[]) => {
            if (cancelled) return;
            setStates(next);
            setError(false);
            setLoadedFor(sender);
          },
          () => {
            if (cancelled) return;
            setError(true);
            setLoadedFor(sender);
          },
        );
    void load();
    // Check again when the Sender comes back from a Connect tab.
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, [sender]);

  if (loadedFor !== sender) return { states: null, error: false };
  return { states, error };
}

function ConnectionPills({ connections }: { connections: Connections }) {
  if (connections.error) return <span className="text-sm text-muted-foreground">Connections unavailable</span>;
  if (!connections.states) return <span className="text-sm text-muted-foreground">Checking connections…</span>;

  return (
    <ul className="flex flex-wrap items-center gap-2">
      {connections.states.map(({ connector, active }) => (
        <li
          key={connector}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm"
          title={active ? `${appNames[connector]} is connected` : `${appNames[connector]} is not connected`}
        >
          {appNames[connector]}
          {active ? (
            <CheckIcon aria-hidden className="size-3.5" />
          ) : (
            <span className="text-muted-foreground">Not connected</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function SetupNotices({ connections, sender, templateId }: { connections: Connections; sender: string; templateId: string }) {
  const missing = connections.states?.filter((state) => !state.active) ?? [];
  if (!connections.error && !connections.states) return null;
  if (!connections.error && missing.length === 0 && templateId) return null;

  return (
    <div className="flex flex-col gap-2">
      {connections.error && <p className="text-sm text-destructive">Scalekit is unreachable. Check .env.</p>}
      {!templateId && <p className="text-sm text-destructive">Add SIGNWELL_TEMPLATE_ID to .env before sending an Agreement.</p>}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p className="text-muted-foreground">
            Connect {missing.map((state) => appNames[state.connector]).join(' and ')} for {sender}, then return to this tab.
          </p>
          {missing.map((state) => (
            <Button key={state.connector} asChild size="sm" variant="outline">
              <a
                href={`/api/connect?sender=${encodeURIComponent(sender)}&connector=${state.connector}`}
                target="_blank"
                rel="noreferrer"
              >
                Connect {appNames[state.connector]}
              </a>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function Chat({ sender, templateId, testMode }: { sender: string; templateId: string; testMode: boolean }) {
  const { messages, sendMessage, addToolApprovalResponse, status, error, stop } = useChat<DeskUIMessage>({
    transport: new DefaultChatTransport({ api: '/api/chat', body: { sender } }),
    // Once the Sender approves or declines, send the answer back so the agent carries on.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === 'submitted' || status === 'streaming';

  const ask = (text: string) => {
    if (busy || !text.trim()) return;
    void sendMessage({ text });
  };

  return (
    <>
      <Conversation className="flex-1">
        <ConversationContent className="gap-6 px-1 py-6">
          {messages.length === 0 && (
            <ConversationEmptyState className="mx-auto w-full max-w-xl items-stretch">
              <div className="space-y-1">
                <h2 className="font-medium">Send an Agreement as {sender}</h2>
                <p className="text-balance text-sm text-muted-foreground">
                  The agent finds the Deal and its Recipient, then waits for you to approve the send.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2">
                {suggestions.map((text) => (
                  <button
                    key={text}
                    type="button"
                    className="rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-muted disabled:opacity-50"
                    disabled={busy}
                    onClick={() => ask(text)}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </ConversationEmptyState>
          )}
          {messages.map((message) => (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                {message.parts.map((part, index) => {
                  const key = `${message.id}-${index}`;
                  switch (part.type) {
                    case 'text':
                      return part.text ? <MessageResponse key={key}>{part.text}</MessageResponse> : null;
                    case 'tool-sendAgreement':
                      return (
                        <SendApproval
                          key={key}
                          part={part}
                          templateId={templateId}
                          testMode={testMode}
                          onDecide={(approved) => {
                            if (!part.approval) return;
                            addToolApprovalResponse({ id: part.approval.id, approved });
                          }}
                        />
                      );
                    case 'tool-findDeal':
                    case 'tool-addDealNote':
                    case 'tool-checkAgreement':
                      return <Activity key={key} part={part} />;
                    default:
                      return null;
                  }
                })}
              </MessageContent>
            </Message>
          ))}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {error && (
        <Alert className="mb-3" variant="destructive">
          <AlertDescription>{errorMessage(error)}</AlertDescription>
        </Alert>
      )}
      <PromptInput
        className="mb-4"
        onSubmit={({ text }) => {
          ask(text);
        }}
      >
        <PromptInputBody>
          <PromptInputTextarea placeholder="Ask about a Deal, or send an Agreement." />
        </PromptInputBody>
        <PromptInputFooter>
          <span className="hidden truncate px-1 text-xs text-muted-foreground sm:inline">Nothing is sent until you approve it.</span>
          <PromptInputSubmit status={status} onStop={stop} />
        </PromptInputFooter>
      </PromptInput>
    </>
  );
}

type SendPart = Extract<DeskUIMessage['parts'][number], { type: 'tool-sendAgreement' }>;

function SendApproval({
  part,
  templateId,
  testMode,
  onDecide,
}: {
  part: SendPart;
  templateId: string;
  testMode: boolean;
  onDecide: (approved: boolean) => void;
}) {
  const recipient = part.input?.recipient;
  const dealName = part.input?.deal?.name;
  const failed = part.state === 'output-error';

  return (
    <Confirmation approval={part.approval} className="gap-3 px-3 py-3" state={part.state}>
      <ConfirmationTitle className="block space-y-1">
        <ConfirmationRequest>
          <span className="block text-xs text-muted-foreground">Waiting for you</span>
          <span className="block font-medium text-foreground">Send this Agreement?</span>
        </ConfirmationRequest>
        <ConfirmationAccepted>
          <span className="font-medium text-foreground">
            {part.state === 'output-available' ? 'Sent.' : 'Approved. Sending now.'}
          </span>
        </ConfirmationAccepted>
        <ConfirmationRejected>
          <span className="font-medium text-foreground">Declined. Nothing was sent.</span>
        </ConfirmationRejected>
      </ConfirmationTitle>
      {failed && <p className="font-medium text-destructive">The Agreement was not sent.</p>}
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted-foreground">Recipient</dt>
        <dd className="min-w-0">
          <span className="font-medium">{recipient?.name || 'Unknown recipient'}</span>
          {recipient?.email && <span className="block truncate text-muted-foreground">{recipient.email}</span>}
        </dd>
        <dt className="text-muted-foreground">Deal</dt>
        <dd className="font-medium">{dealName || 'Unknown Deal'}</dd>
        {dealName && (
          <>
            <dt className="text-muted-foreground">Document</dt>
            <dd>NDA for {dealName}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Template</dt>
        <dd className="font-mono text-xs leading-5" title={templateId || undefined}>
          {templateId ? shortenId(templateId) : 'Not set'}
        </dd>
        <dt className="text-muted-foreground">Mode</dt>
        <dd>{testMode ? 'Test. Not billed, and not legally binding.' : 'Live. The Recipient can sign this.'}</dd>
      </dl>
      {failed && part.errorText && <p className="text-sm text-destructive">{part.errorText}</p>}
      <ConfirmationActions>
        <ConfirmationAction variant="outline" onClick={() => onDecide(false)}>
          Decline
        </ConfirmationAction>
        <ConfirmationAction onClick={() => onDecide(true)}>Send Agreement</ConfirmationAction>
      </ConfirmationActions>
    </Confirmation>
  );
}

type ActivityPart = Extract<DeskUIMessage['parts'][number], { type: 'tool-findDeal' | 'tool-addDealNote' | 'tool-checkAgreement' }>;

function Activity({ part }: { part: ActivityPart }) {
  const copy = activityCopy(part);
  const failed = part.state === 'output-error';

  return (
    <div className="flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-sm">
      <ActivityIcon failed={failed} state={part.state} />
      <div className="min-w-0">
        <p className="font-medium">{copy.title}</p>
        <p className={cn('text-muted-foreground', failed && 'text-destructive')}>{copy.detail}</p>
        {copy.href && (
          <a className="underline underline-offset-3" href={copy.href} rel="noreferrer" target="_blank">
            {copy.hrefLabel}
          </a>
        )}
      </div>
    </div>
  );
}

function ActivityIcon({ failed, state }: { failed: boolean; state: ActivityPart['state'] }) {
  if (failed) return <XIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />;
  if (state === 'output-available') return <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />;
  return <LoaderCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground" />;
}

function activityCopy(part: ActivityPart): { title: string; detail: string; href?: string; hrefLabel?: string } {
  switch (part.type) {
    case 'tool-findDeal': {
      const title = 'Find Deal';
      if (part.state === 'output-error') return { title, detail: part.errorText || 'Could not find that Deal.' };
      if (part.state !== 'output-available') {
        const name = part.input?.dealName;
        return { title, detail: name ? `Looking up "${name}".` : 'Looking up the Deal.' };
      }
      const deal = part.output?.deal?.name;
      const recipient = part.output?.recipient;
      const who = recipient?.name || recipient?.email;
      return { title, detail: [deal, who].filter(Boolean).join(' · ') || 'Deal found.' };
    }
    case 'tool-addDealNote': {
      const title = 'Deal note';
      if (part.state === 'output-error') return { title, detail: part.errorText || 'Could not add the note.' };
      if (part.state !== 'output-available') return { title, detail: 'Adding a note to the Deal.' };
      return { title, detail: 'Note added to the Deal.' };
    }
    case 'tool-checkAgreement': {
      const title = 'Agreement status';
      if (part.state === 'output-error') return { title, detail: part.errorText || 'Could not check the Agreement.' };
      if (part.state !== 'output-available') return { title, detail: 'Checking whether it is signed.' };
      const output = part.output;
      if (!output) return { title, detail: 'No status returned.' };
      if (output.signed) {
        return {
          title,
          detail: `${output.name || 'Agreement'} is signed.`,
          href: output.signedPdfUrl,
          hrefLabel: 'Signed PDF',
        };
      }
      return { title, detail: `${output.name || 'Agreement'} is not signed yet.` };
    }
  }
}

function shortenId(id: string) {
  const trimmed = id.trim();
  if (trimmed.length <= 11) return trimmed;
  return `${trimmed.slice(0, 8)}…`;
}

/** The chat route answers setup problems as JSON, such as {"error": "Set SIGNWELL_TEMPLATE_ID in .env"}. */
function errorMessage(error: Error) {
  try {
    return (JSON.parse(error.message) as { error?: string }).error ?? error.message;
  } catch {
    return error.message;
  }
}
