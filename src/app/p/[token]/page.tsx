import { appDb } from '@/db';
import {
  BODY_AREAS,
  CONSENT_LINE,
  intakeStart,
  planForLink,
  SINCE_CHOICES,
  WARNING_SIGNS,
  WORSE_CHOICES,
} from '@/modules/care';
import { openLink } from '@/modules/links';
import { IntakeForm } from './_parts/intake-form';
import { Plan } from './_parts/plan';

/** Read fresh every time: a link can end between two visits to it. */
export const dynamic = 'force-dynamic';

/**
 * One calm page for every link that cannot be opened: wrong, expired or already used. It says
 * the same thing each time, so it never tells anyone whether a client exists.
 */
function Ended() {
  return (
    <section className="panel cp-ended">
      <h1>This link has ended</h1>
      <p>Please ask the front desk for a new one.</p>
    </section>
  );
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = appDb();
  const now = new Date();
  const link = await openLink(db, token, now);
  if (link?.purpose === 'intake') {
    const start = await intakeStart(db, link, now);
    if (start) {
      return (
        <IntakeForm
          token={token}
          firstName={start.firstName}
          areas={BODY_AREAS}
          sinceChoices={SINCE_CHOICES}
          worseChoices={WORSE_CHOICES}
          signs={WARNING_SIGNS.map((sign) => ({ key: sign.key, ask: sign.ask }))}
          consentLine={CONSENT_LINE}
        />
      );
    }
  }
  if (link?.purpose === 'plan') {
    const plan = await planForLink(db, link, now);
    if (plan) return <Plan plan={plan} />;
  }
  return <Ended />;
}
