import { ContractDesk } from '@/components/contract-desk';
import { listSenders } from '@/desk';

export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <ContractDesk
      senders={listSenders()}
      templateId={process.env.SIGNWELL_TEMPLATE_ID ?? ''}
      testMode={process.env.SIGNWELL_LIVE !== 'true'}
    />
  );
}
