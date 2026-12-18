import Link from 'next/link';
import { appDb } from '@/db';
import { hrefWith, one } from '@/lib/params';
import { can } from '@/modules/access';
import { branchDetails } from '@/modules/org';
import { Sheet } from '@/ui/sheet';
import { BranchForm } from './branch-form';
import type { TabProps } from './tab-props';

/** The branches, with the address and map pin clients are sent. */
export async function BranchesTab({ user, params, path }: TabProps) {
  const branches = await branchDetails(appDb(), user);
  const canEdit = can(user.role, 'settings.edit');
  const openId = one(params.place);
  const open = canEdit ? branches.find((item) => item.id === openId) : undefined;
  const close = hrefWith(path, params, { place: null });
  return (
    <>
      <div className="panel table-wrap">
        <table className="set-table">
          <thead>
            <tr>
              <th>Branch</th>
              <th>Map pin</th>
              <th>People</th>
              <th>Open or closed</th>
              {canEdit ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {branches.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.name}</strong>
                  <span>{item.address ?? 'No address yet'}</span>
                </td>
                <td data-label="Map pin">
                  {item.latitude !== null && item.longitude !== null ? 'Set' : 'Not set'}
                </td>
                <td data-label="People">{item.people}</td>
                <td data-label="Open or closed">
                  <span className={item.active ? 'tag c-ok' : 'tag'}>
                    {item.active ? 'Open' : 'Closed'}
                  </span>
                </td>
                {canEdit ? (
                  <td>
                    <Link
                      className="btn small quiet"
                      href={hrefWith(path, params, { place: item.id })}
                      scroll={false}
                      aria-label={`Edit ${item.name}`}
                    >
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        The address and the map pin go to clients with their WhatsApp confirmation. Opening a new
        branch or closing one is not done on this screen.
      </p>
      {open ? (
        <Sheet title={`Edit ${open.name}`} closeHref={close}>
          <BranchForm
            key={open.id}
            branch={{
              id: open.id,
              name: open.name,
              address: open.address ?? '',
              latitude: open.latitude === null ? '' : String(open.latitude),
              longitude: open.longitude === null ? '' : String(open.longitude),
            }}
            done={close}
          />
        </Sheet>
      ) : null}
    </>
  );
}
