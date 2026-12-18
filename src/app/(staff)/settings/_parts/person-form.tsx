'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addPersonAction, savePersonAction } from '@/modules/org/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

interface RoleChoice {
  value: string;
  label: string;
  /** The title a new person of this role starts with. */
  title: string;
  /** False for a role that is not tied to branches and gives no sessions. */
  placed: boolean;
}

interface Editing {
  id: string;
  fullName: string;
  title: string;
  branchIds: string[];
  serviceIds: string[];
  active: boolean;
  hasLogin: boolean;
  /** False for the owner and marketing, who are not tied to branches and give no sessions. */
  placed: boolean;
}

const flip = (list: string[], id: string) =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

/**
 * Add a person, or change one: their title, where they work, what they give, and whether they
 * still work here. A new person gets no sign-in and no hours from this form.
 */
export function PersonForm({
  person,
  roles,
  branches,
  services,
  firstBranchId,
  path,
  done,
}: {
  person?: Editing;
  /** The roles a new person can have. Not used when changing someone. */
  roles: RoleChoice[];
  branches: { id: string; name: string; slug: string }[];
  services: { id: string; name: string }[];
  /** The branch ticked to begin with for a new person. */
  firstBranchId?: string;
  /** The Settings screen's address, to show the new person's branch afterwards. */
  path: string;
  done: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState(roles[0]?.value ?? '');
  const [title, setTitle] = useState(person?.title ?? roles[0]?.title ?? '');
  const [branchIds, setBranchIds] = useState(
    person?.branchIds ?? (firstBranchId ? [firstBranchId] : []),
  );
  const [serviceIds, setServiceIds] = useState(person?.serviceIds ?? []);
  const [active, setActive] = useState(person?.active ?? true);
  // A new person's branch is shown afterwards, so the page is chosen when the answer comes back.
  const { run, pending, problem } = useAct(person ? done : undefined);
  const chosenRole = roles.find((item) => item.value === role);
  const placed = person ? person.placed : (chosenRole?.placed ?? true);

  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (person) {
          run(() => savePersonAction({ id: person.id, title, branchIds, serviceIds, active }));
          return;
        }
        const slug = placed ? branches.find((item) => branchIds.includes(item.id))?.slug : 'none';
        run(
          () => addPersonAction({ fullName, role, title, branchIds, serviceIds }),
          () => {
            router.replace(`${path}?tab=team${slug ? `&branch=${slug}` : ''}`, { scroll: false });
          },
        );
      }}
    >
      {person ? null : (
        <>
          <label className="label" htmlFor="person-name">
            Full name
          </label>
          <input
            id="person-name"
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
            }}
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
          />
          <label className="label" htmlFor="person-role">
            Role
          </label>
          <select
            id="person-role"
            value={role}
            onChange={(event) => {
              const next = roles.find((item) => item.value === event.target.value);
              // The title follows the role until someone types their own.
              if (title === '' || title === chosenRole?.title) setTitle(next?.title ?? '');
              setRole(event.target.value);
            }}
            aria-describedby="person-role-note"
          >
            {roles.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="note" id="person-role-note">
            The role decides what they could see in the app. It cannot be changed here later.
          </p>
        </>
      )}
      <label className="label" htmlFor="person-title">
        Title, as clients see it
      </label>
      <input
        id="person-title"
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
        required
        minLength={2}
        maxLength={60}
        autoComplete="off"
      />
      {placed ? (
        <>
          <fieldset className="set-checks">
            <legend className="label">Works at</legend>
            {branches.map((item) => (
              <label key={item.id} className="check">
                <input
                  type="checkbox"
                  checked={branchIds.includes(item.id)}
                  onChange={() => {
                    setBranchIds((now) => flip(now, item.id));
                  }}
                />
                <span>{item.name}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="set-checks">
            <legend className="label">Sessions they give</legend>
            {services.map((item) => (
              <label key={item.id} className="check">
                <input
                  type="checkbox"
                  checked={serviceIds.includes(item.id)}
                  onChange={() => {
                    setServiceIds((now) => flip(now, item.id));
                  }}
                />
                <span>{item.name}</span>
              </label>
            ))}
            <p className="note">Leave these empty for someone who does not see clients.</p>
          </fieldset>
        </>
      ) : (
        <p className="note">This role is not tied to a branch and gives no sessions.</p>
      )}
      {person ? (
        <fieldset className="set-checks">
          <legend className="label">Still at STAIRS</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => {
                setActive(event.target.checked);
              }}
            />
            <span>Works here now</span>
          </label>
          <p className="note">
            Untick when they leave. They are never deleted: their past visits and notes stay.
            Nothing new can be booked with them
            {person.hasLogin ? ', and they can no longer sign in.' : '.'}
          </p>
        </fieldset>
      ) : (
        <p className="note">
          This adds them to the team, but they cannot sign in yet: sign-ins are set up separately by
          whoever looks after the app. Give them weekly hours under &quot;Hours and leave&quot; so
          they appear in the calendar.
        </p>
      )}
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        {person ? 'Save' : 'Add to the team'}
      </button>
      <Problem text={problem} />
    </form>
  );
}
