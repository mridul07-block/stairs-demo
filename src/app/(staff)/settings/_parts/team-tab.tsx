import Link from 'next/link';
import { appDb } from '@/db';
import { hrefWith, one } from '@/lib/params';
import { can, ROLE_LABEL } from '@/modules/access';
import { ADDABLE_ROLES, branchDetails, serviceDetails, teamPeople } from '@/modules/org';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { Sheet } from '@/ui/sheet';
import { BranchChips, chosenBranch } from './branch-chips';
import { PersonForm } from './person-form';
import type { TabProps } from './tab-props';

const FACE_TONE: Record<string, 'phy' | 'str' | 'mas'> = {
  physio: 'phy',
  strength: 'str',
  massage: 'mas',
};

/** What a new person's title starts as; it can be typed over. */
const FIRST_TITLE: Record<(typeof ADDABLE_ROLES)[number], string> = {
  physio: 'Physiotherapist',
  coach: 'Strength coach',
  front_desk: 'Front desk',
  branch_manager: 'Branch manager',
  marketing: 'Marketing',
};

/** Everyone on the team, a branch at a time: what they do, where, and whether they still work here. */
export async function TeamTab({ user, params, path }: TabProps) {
  const db = appDb();
  const [branches, services, people] = await Promise.all([
    branchDetails(db, user),
    serviceDetails(db, user),
    teamPeople(db, user),
  ]);
  const canEdit = can(user.role, 'team.edit');
  const unplaced = people.filter((person) => person.branchIds.length === 0);
  const current = chosenBranch(branches, one(params.branch), unplaced.length > 0);
  const here = current
    ? people.filter((person) => person.branchIds.includes(current.id))
    : unplaced;
  // People who work here now come first; those who have left stay on the list below them.
  const shown = [...here].sort(
    (a, b) => Number(b.active) - Number(a.active) || a.fullName.localeCompare(b.fullName),
  );
  const counts = new Map(
    branches.map((item) => [
      item.id,
      people.filter((person) => person.active && person.branchIds.includes(item.id)).length,
    ]),
  );
  const serviceOf = new Map(services.map((item) => [item.id, item]));
  const branchName = new Map(branches.map((item) => [item.id, item.name]));

  const openId = one(params.person);
  const editing = canEdit ? people.find((person) => person.id === openId) : undefined;
  const adding = canEdit && openId === 'new';
  const close = hrefWith(path, params, { person: null });
  /** A person can be given sessions that are booked and on sale, and keeps what they have. */
  const choices = (keep: string[]) =>
    services
      .filter((item) => (item.bookable && item.active) || keep.includes(item.id))
      .map((item) => ({ id: item.id, name: item.name }));
  const places = branches
    .filter((item) => item.active || editing?.branchIds.includes(item.id))
    .map((item) => ({ id: item.id, name: item.name, slug: item.slug }));

  return (
    <>
      <div className="set-bar">
        <BranchChips
          branches={branches}
          current={current}
          counts={counts}
          noBranchCount={unplaced.length}
          path={path}
          params={params}
        />
        {canEdit ? (
          <Link className="btn" href={hrefWith(path, params, { person: 'new' })} scroll={false}>
            <Icon name="plus" />
            Add a person
          </Link>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <section className="panel">
          <p className="note">Nobody works at {current?.name ?? 'this branch'} yet.</p>
        </section>
      ) : (
        <div className="panel table-wrap">
          <table className="set-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Gives</th>
                <th>Works at</th>
                <th>Sign-in</th>
                <th>Now</th>
                {canEdit ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((person) => {
                const gives = person.serviceIds.flatMap((id) => serviceOf.get(id) ?? []);
                return (
                  <tr key={person.id} className={person.active ? '' : 'off'}>
                    <td>
                      <span className="name">
                        <Face name={person.fullName} tone={FACE_TONE[gives[0]?.kind ?? '']} />
                        <span>
                          <strong>{person.fullName}</strong>
                          <span>{person.title}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label="Role">{ROLE_LABEL[person.role]}</td>
                    <td data-label="Gives">
                      {gives.length > 0 ? gives.map((item) => item.name).join(', ') : 'No sessions'}
                    </td>
                    <td data-label="Works at">
                      {person.branchIds.length > 0
                        ? person.branchIds.map((id) => branchName.get(id) ?? '').join(', ')
                        : 'Every branch'}
                    </td>
                    <td data-label="Sign-in" className="set-short">
                      {person.hasLogin ? 'Can sign in' : 'No sign-in'}
                    </td>
                    <td data-label="Now">
                      <span className={person.active ? 'tag c-ok' : 'tag'}>
                        {person.active ? 'Working' : 'Switched off'}
                      </span>
                    </td>
                    {canEdit ? (
                      <td>
                        <Link
                          className="btn small quiet"
                          href={hrefWith(path, params, { person: person.id })}
                          scroll={false}
                          aria-label={`Edit ${person.fullName}`}
                        >
                          Edit
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="note">
        Nobody is ever deleted. When someone leaves, switch them off: their past visits and notes
        stay, and nothing new can be booked with them.
      </p>
      {editing ? (
        <Sheet title={`Edit ${editing.fullName}`} closeHref={close}>
          <dl className="facts">
            <dt>Role</dt>
            <dd>{ROLE_LABEL[editing.role]}</dd>
            <dt>Sign-in</dt>
            <dd>{editing.hasLogin ? 'Can sign in' : 'No sign-in'}</dd>
          </dl>
          <PersonForm
            key={editing.id}
            person={{
              id: editing.id,
              fullName: editing.fullName,
              title: editing.title,
              branchIds: editing.branchIds,
              serviceIds: editing.serviceIds,
              active: editing.active,
              hasLogin: editing.hasLogin,
              placed: editing.role !== 'owner' && editing.role !== 'marketing',
            }}
            roles={[]}
            branches={places}
            services={choices(editing.serviceIds)}
            path={path}
            done={close}
          />
        </Sheet>
      ) : adding ? (
        <Sheet title="Add a person" closeHref={close}>
          <PersonForm
            roles={ADDABLE_ROLES.map((role) => ({
              value: role,
              label: ROLE_LABEL[role],
              title: FIRST_TITLE[role],
              // Marketing is not tied to a branch and gives no sessions.
              placed: role !== 'marketing',
            }))}
            branches={places}
            services={choices([])}
            firstBranchId={current?.id}
            path={path}
            done={close}
          />
        </Sheet>
      ) : null}
    </>
  );
}
