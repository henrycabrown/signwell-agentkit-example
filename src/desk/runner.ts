/** The two apps a Sender connects. */
export type Connector = 'signwell' | 'hubspot';

/**
 * Runs one AgentKit tool as one Sender. The desk only talks to Scalekit
 * through this interface, so tests can swap in a fake.
 */
export interface ToolRunner {
  run(connector: Connector, toolName: string, input: Record<string, unknown>): Promise<unknown>;
}
