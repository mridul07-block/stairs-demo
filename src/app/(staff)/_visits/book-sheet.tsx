import { appDb } from '@/db';
import { addDays, isDay, istDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import type { CurrentUser } from '@/modules/access';
import { bookableServices, visitDetail } from '@/modules/scheduling';
import { Sheet } from '@/ui/sheet';
import { BookForm } from './book-form';

/** How far ahead the desk's date field lets someone pick. The server has the final say. */
const DAYS_AHEAD = 90;

/**
 * The side panel for a new booking (?book=...) or for moving a visit (?move=...). `book` is
 * "new", or the id of the person whose column was clicked, with `at` the minute clicked.
 */
export async function BookSheet({
  user,
  branchId,
  path,
  params,
  day,
  client,
}: {
  user: CurrentUser;
  branchId: string;
  path: string;
  params: SearchParams;
  day: string;
  client?: { id: string; fullName: string };
}) {
  const closeHref = hrefWith(path, params, { book: null, move: null, at: null, service: null });
  const services = await bookableServices(appDb(), branchId);
  const today = istDay(new Date());
  const moveId = one(params.move);
  const at = Number(one(params.at));
  const startMin = Number.isInteger(at) && at >= 0 && at < 1440 ? at : undefined;

  if (moveId) {
    const visit = await visitDetail(appDb(), user, moveId);
    if (visit?.status !== 'booked') {
      return (
        <Sheet title="Move a visit" closeHref={closeHref}>
          <p className="note">This visit can no longer be moved.</p>
        </Sheet>
      );
    }
    const note = visit.change?.late
      ? visit.change.feePaise > 0
        ? `It is inside the notice period, so moving it adds a late fee of ${rupees(visit.change.feePaise)}. A manager can waive it.`
        : 'It is inside the notice period.'
      : 'It is in time, so moving it is free.';
    return (
      <Sheet title="Move a visit" closeHref={closeHref}>
        <BookForm
          branchId={branchId}
          services={services}
          today={today}
          lastDay={addDays(today, DAYS_AHEAD)}
          done={closeHref}
          preset={{ day: visit.day < today ? today : visit.day, serviceId: visit.serviceId }}
          moving={{
            appointmentId: visit.id,
            clientName: visit.clientName,
            serviceName: visit.serviceName,
            note,
          }}
        />
      </Sheet>
    );
  }

  const book = one(params.book);
  const wanted = one(params.service);
  const staffId = book && book !== 'new' ? book : undefined;
  const first = services.find((item) => item.id === wanted) ?? services[0];
  if (!first) {
    return (
      <Sheet title="New booking" closeHref={closeHref}>
        <p className="note">
          Nobody at this branch has working hours yet, so nothing can be booked.
        </p>
      </Sheet>
    );
  }
  return (
    <Sheet title="New booking" closeHref={closeHref}>
      <BookForm
        branchId={branchId}
        services={services}
        today={today}
        lastDay={addDays(today, DAYS_AHEAD)}
        done={closeHref}
        preset={{
          day: isDay(day) && day >= today ? day : today,
          serviceId: first.id,
          staffId,
          startMin,
          client,
        }}
      />
    </Sheet>
  );
}
