'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai';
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
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from '@/components/ai-elements/tool';
import type { DeskUIMessage } from '@/desk/agent';

type Props = { senders: string[]; templateId: string; testMode: boolean };

export function ContractDesk({ senders, templateId, testMode }: Props) {
  const [sender, setSender] = useState(senders[0] ?? '');

  return (
    <div className="mx-auto flex h-dvh w-full max-w-3xl flex-col px-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b py-3">
        <h1 className="font-semibold">SignWell Contract Desk</h1>
        <div className="flex items-center gap-3 text-sm">
          {/* Replace the Sender switcher with your own auth. */}
          <label className="flex items-center gap-2">
            Sender
            <select
              className="rounded-md border bg-background px-2 py-1"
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
          <ConnectionStatus key={sender} sender={sender} />
        </div>
      </header>
      {/* A new chat per Sender, so one Sender's conversation never reaches another's agent. */}
      <Chat key={sender} sender={sender} templateId={templateId} testMode={testMode} />
    </div>
  );
}

type ConnectionState = { connector: 'signwell' | 'hubspot'; active: boolean };
const appNames = { signwell: 'SignWell', hubspot: 'HubSpot' } as const;

function ConnectionStatus({ sender }: { sender: string }) {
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
          },
          () => {
            if (!cancelled) setError(true);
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

  if (error) return <span className="text-destructive">Scalekit is unreachable. Check .env.</span>;
  if (!states) return <span className="text-muted-foreground">Checking…</span>;

  return (
    <span className="flex items-center gap-2">
      {states.map(({ connector, active }, index) => (
        <span key={connector} className="flex items-center gap-1">
          {index > 0 && <span className="text-muted-foreground">·</span>}
          {appNames[connector]} {active ? '✓' : '✗'}
          {!active && (
            <a
              className="underline"
              href={`/api/connect?sender=${encodeURIComponent(sender)}&connector=${connector}`}
              target="_blank"
              rel="noreferrer"
            >
              Connect
            </a>
          )}
        </span>
      ))}
    </span>
  );
}

function Chat({ sender, templateId, testMode }: { sender: string; templateId: string; testMode: boolean }) {
  const { messages, sendMessage, addToolApprovalResponse, status, error } = useChat<DeskUIMessage>({
    transport: new DefaultChatTransport({ api: '/api/chat', body: { sender } }),
    // Once the Sender approves or declines, send the answer back so the agent carries on.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });

  return (
    <>
      <Conversation className="flex-1">
        <ConversationContent>
          {messages.length === 0 && (
            <ConversationEmptyState
              title={`Send an Agreement as ${sender}`}
              description='Try "Send our NDA to the main contact on the Acme deal." Later, ask "Has Acme signed?"'
            />
          )}
          {messages.map((message) => (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                {message.parts.map((part, index) => {
                  const key = `${message.id}-${index}`;
                  switch (part.type) {
                    case 'text':
                      return <MessageResponse key={key}>{part.text}</MessageResponse>;
                    case 'tool-sendAgreement':
                      return (
                        <Confirmation key={key} approval={part.approval} state={part.state}>
                          <ConfirmationTitle>
                            <ConfirmationRequest>Send this Agreement{testMode ? ' in Test mode' : ''}?</ConfirmationRequest>
                            <ConfirmationAccepted>Approved.</ConfirmationAccepted>
                            <ConfirmationRejected>You declined to send this Agreement.</ConfirmationRejected>
                          </ConfirmationTitle>
                          {part.input && (
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                              <dt className="text-muted-foreground">Recipient</dt>
                              <dd>
                                {part.input.recipient?.name} &lt;{part.input.recipient?.email}&gt;
                              </dd>
                              <dt className="text-muted-foreground">Template</dt>
                              <dd className="font-mono text-xs leading-5">{templateId}</dd>
                              <dt className="text-muted-foreground">Deal</dt>
                              <dd>{part.input.deal?.name}</dd>
                            </dl>
                          )}
                          <ConfirmationActions>
                            <ConfirmationAction
                              variant="outline"
                              onClick={() => addToolApprovalResponse({ id: part.approval!.id, approved: false })}
                            >
                              Decline
                            </ConfirmationAction>
                            <ConfirmationAction
                              onClick={() => addToolApprovalResponse({ id: part.approval!.id, approved: true })}
                            >
                              Send Agreement
                            </ConfirmationAction>
                          </ConfirmationActions>
                        </Confirmation>
                      );
                    case 'tool-findDeal':
                    case 'tool-addDealNote':
                    case 'tool-checkAgreement':
                      return (
                        <Tool key={key}>
                          <ToolHeader type={part.type} state={part.state} />
                          <ToolContent>
                            <ToolInput input={part.input} />
                            <ToolOutput output={part.output} errorText={part.errorText} />
                          </ToolContent>
                        </Tool>
                      );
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
      {error && <p className="mb-2 text-sm text-destructive">{errorMessage(error)}</p>}
      <PromptInput
        className="mb-4"
        onSubmit={({ text }) => {
          if (text.trim()) void sendMessage({ text });
        }}
      >
        <PromptInputBody>
          <PromptInputTextarea placeholder="Send our NDA to the main contact on the Acme deal." />
        </PromptInputBody>
        <PromptInputFooter className="justify-end">
          <PromptInputSubmit status={status} />
        </PromptInputFooter>
      </PromptInput>
    </>
  );
}

/** The chat route answers setup problems as JSON, such as {"error": "Set SIGNWELL_TEMPLATE_ID in .env"}. */
function errorMessage(error: Error) {
  try {
    return (JSON.parse(error.message) as { error?: string }).error ?? error.message;
  } catch {
    return error.message;
  }
}
