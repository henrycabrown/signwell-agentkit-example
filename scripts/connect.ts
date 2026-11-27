import { authorizationLink, connectionStates, scalekitClient } from '../src/desk';
import { senderFromArgs } from './sender';

const { config, sender } = senderFromArgs('connect');
const client = scalekitClient(config);
const timeoutMs = 10 * 60 * 1000;

let states = await connectionStates(client, config, sender);
for (const { connector, active } of states) {
  if (active) {
    console.log(`✓ ${connector} is already connected for ${sender}.`);
  } else {
    console.log(`\nConnect ${connector} for ${sender} by opening:\n  ${await authorizationLink(client, config, sender, connector)}`);
  }
}

const startedAt = Date.now();
while (!states.every((s) => s.active)) {
  if (Date.now() - startedAt > timeoutMs) {
    console.error('\nTimed out after 10 minutes. Run `pnpm connect` again for fresh links.');
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 3000));
  let next: typeof states;
  try {
    next = await connectionStates(client, config, sender);
  } catch (error) {
    console.warn(`Couldn't check the connections, retrying: ${error instanceof Error ? error.message : error}`);
    continue;
  }
  for (const s of next) {
    if (s.active && !states.find((prev) => prev.connector === s.connector)?.active) {
      console.log(`✓ ${s.connector} connected.`);
    }
  }
  states = next;
}
console.log(`\n${sender} is ready. Try: pnpm check ${sender}`);
