import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import { redirect } from 'next/navigation';
import { currentUser, homePath } from '@/modules/access';
import { HUE } from '@/ui/charts';
import { Logo } from '@/ui/logo';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

/** A physio at work on the STAIRS floor, from their own site. */
const STUDIO_PHOTO = 'https://www.stairsphysiotherapy.in/images-optimized/DSC01806.webp';

const SERVICES = [
  { name: 'Physiotherapy', color: HUE.phy },
  { name: 'Strength', color: HUE.str },
  { name: 'Running', color: HUE.run },
  { name: 'Massage', color: HUE.mas },
];

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const user = await currentUser();
  if (user) redirect(homePath(user.actor.role));
  const { next } = await searchParams;
  return (
    <main className="signin">
      <section className="signin-art">
        {/* eslint-disable-next-line @next/next/no-img-element -- their own studio photo from their site, shown as a backdrop; nothing for the image optimiser to do */}
        <img className="signin-photo" src={STUDIO_PHOTO} alt="" referrerPolicy="no-referrer" />
        <Logo />
        <div>
          <h2>
            Every client, every session, <em>one step up.</em>
          </h2>
          <p>
            The day at all five branches, the money to collect and the people waiting for a reply.
          </p>
          <ul className="signin-services">
            {SERVICES.map((service) => (
              <li key={service.name}>
                <i style={{ '--c': service.color } as CSSProperties} />
                {service.name}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="signin-side">
        <div className="signin-box">
          <div className="signin-body">
            <div>
              <h1>Sign in</h1>
              <p>Sign in to the demo. It runs on sample data.</p>
            </div>
            <SignInForm next={typeof next === 'string' ? next : undefined} />
          </div>
        </div>
      </div>
    </main>
  );
}
