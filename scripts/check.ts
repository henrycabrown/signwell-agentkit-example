import { scalekitClient, scalekitRunner } from '../src/desk';
import { senderFromArgs } from './sender';

const { config, sender } = senderFromArgs('check');
const runner = scalekitRunner(scalekitClient(config), config, sender);

const keysOf = (data: unknown) => Object.keys((data ?? {}) as object).join(', ') || 'none';

// One read-only call per connector. Nothing is sent or changed. Each check also
// confirms the response has the shape the desk reads, so connector surprises show up here.
const checks = [
  {
    name: 'SignWell (signwell_get_me)',
    run: async () => {
      const data = await runner.run('signwell', 'signwell_get_me', {});
      return `fields: ${keysOf(data)}`;
    },
  },
  {
    name: 'HubSpot (hubspot_deals_search)',
    run: async () => {
      const data = await runner.run('hubspot', 'hubspot_deals_search', { limit: 1, properties: ['dealname'] });
      const results = (data as { results?: unknown }).results;
      if (!Array.isArray(results)) {
        throw new Error(`expected a "results" array, got fields: ${keysOf(data)}`);
      }
      return `${results.length} Deal(s) returned`;
    },
  },
];

let failed = false;
for (const check of checks) {
  try {
    console.log(`pass  ${check.name}: ${await check.run()}`);
  } catch (error) {
    failed = true;
    console.log(`fail  ${check.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
process.exit(failed ? 1 : 0);
