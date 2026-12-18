import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Calendar' };

export default async function Page() {
  await requireAction('calendar.view');
  return (
    <>
      <PageHead title="Calendar" sub="One column per physio or coach" />
      <Coming
        what="The day by person. Click a free time to book, or a booking to move or cancel it."
        step="3"
      />
    </>
  );
}
