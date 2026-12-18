'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { chooseBranch } from '@/modules/org/actions';
import { Icon } from '../icon';

interface Option {
  id: string;
  name: string;
}

/** Which branch the screens show. Someone with one branch sees its name, with nothing to pick. */
export function BranchPicker({ branches, currentId }: { branches: Option[]; currentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [only] = branches;
  if (branches.length === 1 && only) {
    return (
      <span className="branch-name">
        <Icon name="pin" />
        {only.name}
      </span>
    );
  }
  return (
    <label className="branch">
      <Icon name="pin" />
      <span className="sr">Branch</span>
      <select
        value={currentId}
        disabled={pending}
        onChange={(event) => {
          const id = event.target.value;
          startTransition(async () => {
            await chooseBranch(id);
            router.refresh();
          });
        }}
      >
        {branches.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}
