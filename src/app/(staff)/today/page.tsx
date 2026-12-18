import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Today' };

export default async function Page() {
  await requireAction('today.view');
  return (
    <>
      <PageHead title="Today" sub="Everyone coming in, by time" />
      <Coming
        what="The front desk list: check in, start, finish and no-show, with sessions left and anything unpaid."
        step="3"
      />
    </>
  );
}
