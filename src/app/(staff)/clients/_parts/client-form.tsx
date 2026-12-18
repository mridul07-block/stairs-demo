'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addClientAction, updateClientAction } from '@/modules/clients/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

/** Add a client, or change one. A new client's page opens as soon as they are saved. */
export function ClientForm({
  branches,
  branchId,
  client,
  done,
}: {
  branches: { id: string; name: string }[];
  branchId: string;
  client?: { id: string; fullName: string; phone: string | null; need: string | null };
  /** Where to go after a change is saved. */
  done?: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(client?.fullName ?? '');
  const [phone, setPhone] = useState(client?.phone ?? '');
  const [need, setNeed] = useState(client?.need ?? '');
  const [branch, setBranch] = useState(branchId);
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        const input = { fullName, phone, need, branchId: branch };
        if (client) {
          run(() => updateClientAction({ id: client.id, ...input }));
          return;
        }
        run(async () => {
          const result = await addClientAction(input);
          if (result.ok && result.data) router.replace(`/clients/${result.data.id}`);
          return result;
        });
      }}
    >
      <label className="label" htmlFor="client-name">
        Full name
      </label>
      <input
        id="client-name"
        value={fullName}
        onChange={(event) => {
          setFullName(event.target.value);
        }}
        required
        minLength={2}
        maxLength={80}
        autoComplete="off"
      />
      <label className="label" htmlFor="client-phone">
        Mobile number
      </label>
      <input
        id="client-phone"
        value={phone}
        onChange={(event) => {
          setPhone(event.target.value);
        }}
        inputMode="tel"
        maxLength={20}
        autoComplete="off"
        aria-describedby="client-phone-note"
      />
      <p className="note" id="client-phone-note">
        Ten digits. Leave empty if they did not give one.
      </p>
      <label className="label" htmlFor="client-need">
        Why they come, in a few words
      </label>
      <input
        id="client-need"
        value={need}
        onChange={(event) => {
          setNeed(event.target.value);
        }}
        maxLength={120}
        autoComplete="off"
      />
      {branches.length > 1 ? (
        <>
          <label className="label" htmlFor="client-branch">
            Home branch
          </label>
          <select
            id="client-branch"
            value={branch}
            onChange={(event) => {
              setBranch(event.target.value);
            }}
          >
            {branches.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </>
      ) : null}
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        {client ? 'Save' : 'Add client'}
      </button>
      <Problem text={problem} />
    </form>
  );
}
