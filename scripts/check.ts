import { scalekitClient, scalekitRunner } from '../src/desk';
import { senderFromArgs } from './sender';

const { config, sender } = senderFromArgs('check');
const runner = scalekitRunner(scalekitClient(config), config, sender);

// One read-only call per connector. Nothing is sent or changed.
const checks = [
  { name: 'SignWell (signwell_get_me)', run: () => runner.run('signwell', 'signwell_get_me', {}) },
  { name: 'HubSpot (hubspot_deals_search)', run: () => runner.run('hubspot', 'hubspot_deals_search', { limit: 1 }) },
];

let failed = false;
for (const check of checks) {
  try {
    await check.run();
    console.log(`pass  ${check.name}`);
  } catch (error) {
    failed = true;
    console.log(`fail  ${check.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
process.exit(failed ? 1 : 0);
