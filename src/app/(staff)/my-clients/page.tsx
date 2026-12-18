import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'My clients' };

export default async function Page() {
  await requireAction('my_clients.view');
  return (
    <>
      <PageHead title="My clients" sub="The people you are treating or coaching" />
      <Coming what="Your own clients, their notes and how their pain is changing." step="6" />
    </>
  );
}
