import 'dotenv/config';
import { loadConfig } from '../src/desk';

/** Reads the Sender named on the command line, such as `pnpm connect alice`. */
export function senderFromArgs(command: string) {
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  const sender = process.argv[2];
  if (!sender || !config.senders.includes(sender)) {
    console.error(`Usage: pnpm ${command} <sender>, where <sender> is one of: ${config.senders.join(', ')}`);
    process.exit(1);
  }
  return { config, sender };
}
