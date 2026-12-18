'use client';

import { useActionState } from 'react';
import { signIn, type SignInState } from '@/modules/access/actions';
import { Icon } from '@/ui/icon';

const start: SignInState = {};

export function SignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, start);
  return (
    <form action={action}>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <label>
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          required
          autoFocus
        />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state.error ? (
        <p className="field-error" role="alert">
          <Icon name="warn" />
          {state.error}
        </p>
      ) : null}
      <button className="btn wide" type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
