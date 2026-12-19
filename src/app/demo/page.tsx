import type { Metadata } from 'next';
import { appDb } from '@/db';
import { istDay } from '@/lib/ist';
import { one, type SearchParams } from '@/lib/params';
import { can, requireUser, ROLE_LABEL } from '@/modules/access';
import { signOut, stopViewingAsForDemo } from '@/modules/access/actions';
import { isPhoneId, phoneLateVisit, phoneStory } from '@/modules/messaging';
import { currentBranch } from '@/modules/org';
import { Showcase } from './_parts/showcase';
import { SCENES, type DemoContext } from './_parts/scenes';

export const metadata: Metadata = { title: 'Demo showcase' };

/** Read fresh on every scene: the story moves on with every press on the phone. */
export const dynamic = 'force-dynamic';

/**
 * The guided demo for a meeting: one person's journey, scene by scene, with the real screens and
 * the test phone side by side. For the owner's login only, as "View as" is.
 */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  // The owner's real role decides, not the role being viewed: the showcase shows owner screens.
  if (!can(user.actor.role, 'view_as.use')) {
    return (
      <main className="demo-gate">
        <section className="panel">
          <h1>The demo opens with the owner’s login</h1>
          <p>
            You are signed in as {user.actor.fullName}, {ROLE_LABEL[user.actor.role].toLowerCase()}.
            Sign out, then sign in as <strong>owner@stairs.test</strong>.
          </p>
          <form action={signOut}>
            <button className="btn">Sign out</button>
          </form>
        </section>
      </main>
    );
  }
  if (user.viewingAs) {
    return (
      <main className="demo-gate">
        <section className="panel">
          <h1>You are seeing the app as {user.staff.fullName}</h1>
          <p>
            The demo shows the owner’s screens. Go back to your own view and the demo opens straight
            away.
          </p>
          <form action={stopViewingAsForDemo}>
            <button className="btn">Back to my view and open the demo</button>
          </form>
        </section>
      </main>
    );
  }
  const params = await searchParams;
  const db = appDb();
  const asked = Number(one(params.scene) ?? '0');
  const index = Number.isInteger(asked) && asked >= 0 && asked < SCENES.length ? asked : 0;
  const askedRun = one(params.run);
  const run = askedRun && isPhoneId(askedRun) ? askedRun : null;
  const story = run ? await phoneStory(db, user, run) : null;
  const branch = await currentBranch(user);
  const late = branch ? await phoneLateVisit(db, user, branch.id) : null;
  const ctx: DemoContext = {
    run,
    say: one(params.say) ?? '',
    story,
    late: late
      ? {
          clientId: late.clientId,
          clientName: late.clientName,
          visitId: late.visitId,
          day: istDay(late.startsAt),
        }
      : null,
  };
  return <Showcase ctx={ctx} index={index} />;
}
