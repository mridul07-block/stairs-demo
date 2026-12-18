import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser, homePath } from '@/modules/access';
import { Logo } from '@/ui/logo';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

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
      <div className="signin-box">
        <Logo />
        <div className="signin-body">
          <div>
            <h1>Sign in</h1>
            <p>Demo with sample data.</p>
          </div>
          <SignInForm next={typeof next === 'string' ? next : undefined} />
        </div>
      </div>
    </main>
  );
}
