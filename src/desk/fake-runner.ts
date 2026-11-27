import type { Connector, ToolRunner } from './runner';

export type RecordedCall = {
  connector: Connector;
  toolName: string;
  input: Record<string, unknown>;
};

type Reply = unknown | ((input: Record<string, unknown>) => unknown);

/**
 * A stand-in for Scalekit in tests. Each tool name maps to the data the real
 * tool would return. Response shapes here are modeled on the HubSpot and
 * SignWell REST APIs, not observed through Scalekit yet.
 */
export function fakeRunner(replies: Record<string, Reply>) {
  const calls: RecordedCall[] = [];
  const runner: ToolRunner = {
    async run(connector, toolName, input) {
      calls.push({ connector, toolName, input });
      if (!(toolName in replies)) {
        throw new Error(`fakeRunner: no reply for ${toolName}`);
      }
      const reply = replies[toolName];
      return typeof reply === 'function' ? reply(input) : reply;
    },
  };
  return { runner, calls, callsTo: (name: string) => calls.filter((c) => c.toolName === name) };
}
