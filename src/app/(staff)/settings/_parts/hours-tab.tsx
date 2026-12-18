import Link from 'next/link';
import { appDb } from '@/db';
import { istDay } from '@/lib/ist';
import { hrefWith, one } from '@/lib/params';
import { can } from '@/modules/access';
import {
  branchDetails,
  hoursBoard,
  leaveWords,
  minToTime,
  teamPeople,
  WEEK_ORDER,
  WEEKDAY_NAMES,
  weekLines,
} from '@/modules/org';
import { removeLeaveAction } from '@/modules/org/actions';
import { ActButton } from '@/ui/act';
import { Face } from '@/ui/face';
import { Sheet } from '@/ui/sheet';
import { BranchChips, chosenBranch } from './branch-chips';
import { HoursForm } from './hours-form';
import { LeaveForm } from './leave-form';
import type { TabProps } from './tab-props';

/**
 * Each person's weekly hours and time off, a branch at a time. The calendar and both booking
 * forms offer only times inside these hours and outside time off.
 */
export async function HoursTab({ user, params, path }: TabProps) {
  const db = appDb();
  const now = new Date();
  const [branches, people, board] = await Promise.all([
    branchDetails(db, user),
    teamPeople(db, user),
    hoursBoard(db, user, now),
  ]);
  const canEdit = can(user.role, 'team.edit');
  const current = chosenBranch(branches, one(params.branch), false);
  const working = people.filter((person) => person.active);
  const shown = working
    .filter((person) => current !== null && person.branchIds.includes(current.id))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const counts = new Map(
    branches.map((item) => [
      item.id,
      working.filter((person) => person.branchIds.includes(item.id)).length,
    ]),
  );
  const branchName = (id: string) => branches.find((item) => item.id === id)?.name ?? '';

  const hoursFor = canEdit ? working.find((person) => person.id === one(params.hours)) : undefined;
  const leaveFor = canEdit ? working.find((person) => person.id === one(params.leave)) : undefined;
  const close = hrefWith(path, params, { hours: null, leave: null });

  return (
    <>
      <BranchChips
        branches={branches}
        current={current}
        counts={counts}
        path={path}
        params={params}
      />
      {shown.length === 0 ? (
        <section className="panel">
          <p className="note">Nobody works at {current?.name ?? 'this branch'} yet.</p>
        </section>
      ) : (
        <div className="panel table-wrap">
          <table className="set-table hours-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Weekly hours</th>
                <th>Time off</th>
                {canEdit ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((person) => {
                const week = board.hours.get(person.id) ?? [];
                const lines = weekLines(week, person.branchIds.length > 1 ? branchName : undefined);
                const away = board.timeOff.get(person.id) ?? [];
                return (
                  <tr key={person.id}>
                    <td>
                      <span className="name">
                        <Face name={person.fullName} />
                        <span>
                          <strong>{person.fullName}</strong>
                          <span>{person.title}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label="Weekly hours">
                      {lines.length === 0 ? (
                        'No weekly hours, so not in the calendar'
                      ) : (
                        <ul className="set-lines">
                          {lines.map((line) => (
                            <li key={line.days}>
                              <b>{line.days}</b> {line.hours}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td data-label="Time off">
                      {away.length === 0 ? (
                        'None coming up'
                      ) : (
                        <ul className="set-lines">
                          {away.map((item) => {
                            const words = leaveWords(item.startsAt, item.endsAt);
                            return (
                              <li key={item.id} className="set-away">
                                <span>
                                  <b>{words}</b>
                                  {item.reason ? ` · ${item.reason}` : ''}
                                  {item.canRemove ? '' : ' · Started, so it stays on record'}
                                </span>
                                {canEdit && item.canRemove ? (
                                  <ActButton
                                    className="btn small quiet"
                                    action={removeLeaveAction.bind(null, item.id)}
                                    label={`Remove time off for ${person.fullName}, ${words}`}
                                  >
                                    Remove
                                  </ActButton>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                    {canEdit ? (
                      <td>
                        <div className="set-acts">
                          <Link
                            className="btn small quiet"
                            href={hrefWith(path, params, { hours: person.id, leave: null })}
                            scroll={false}
                            aria-label={`Change hours for ${person.fullName}`}
                          >
                            Change hours
                          </Link>
                          <Link
                            className="btn small quiet"
                            href={hrefWith(path, params, { leave: person.id, hours: null })}
                            scroll={false}
                            aria-label={`Add time off for ${person.fullName}`}
                          >
                            Add time off
                          </Link>
                        </div>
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
        Booked visits are never cancelled or moved for you. If a change would leave booked visits
        outside someone&apos;s hours or inside their time off, you are told how many, and nothing
        changes until they are moved in the Calendar.
      </p>
      {hoursFor ? (
        <Sheet title={`Hours for ${hoursFor.fullName}`} closeHref={close}>
          <HoursForm
            key={hoursFor.id}
            staffId={hoursFor.id}
            days={WEEK_ORDER.map((weekday) => ({ weekday, name: WEEKDAY_NAMES[weekday] }))}
            branches={branches
              .filter((item) => hoursFor.branchIds.includes(item.id))
              .map((item) => ({ id: item.id, name: item.name }))}
            firstBranchId={current?.id}
            stretches={(board.hours.get(hoursFor.id) ?? []).map((stretch) => ({
              branchId: stretch.branchId,
              weekday: stretch.weekday,
              from: minToTime(stretch.startMin),
              to: minToTime(stretch.endMin),
            }))}
            done={close}
          />
        </Sheet>
      ) : leaveFor ? (
        <Sheet title={`Time off for ${leaveFor.fullName}`} closeHref={close}>
          <LeaveForm key={leaveFor.id} staffId={leaveFor.id} today={istDay(now)} done={close} />
        </Sheet>
      ) : null}
    </>
  );
}
