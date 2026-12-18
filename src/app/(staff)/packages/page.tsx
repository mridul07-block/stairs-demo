import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Packages' };

export default async function Page() {
  await requireAction('packages.view');
  return (
    <>
      <PageHead title="Packages" sub="What clients have bought, and what you sell" />
      <Coming
        what="Active, ending soon, gone quiet and finished packages, and the sessions still owed."
        step="4"
      />
    </>
  );
}
