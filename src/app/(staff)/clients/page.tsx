import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Clients' };

export default async function Page() {
  await requireAction('clients.view');
  return (
    <>
      <PageHead title="Clients" sub="Click a name to see everything about them" />
      <Coming
        what="The client list, with the wallet of sessions left at the top of each client."
        step="4"
      />
    </>
  );
}
