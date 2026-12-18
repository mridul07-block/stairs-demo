import Link from 'next/link';
import { appDb } from '@/db';
import { rupees } from '@/lib/money';
import { hrefWith, one } from '@/lib/params';
import { can } from '@/modules/access';
import { serviceDetails } from '@/modules/org';
import { Sheet } from '@/ui/sheet';
import { ServiceForm } from './service-form';
import type { TabProps } from './tab-props';

/** Each service with the price of one and, for sessions, how long one lasts. */
export async function ServicesTab({ user, params, path }: TabProps) {
  const services = await serviceDetails(appDb(), user);
  const canEdit = can(user.role, 'catalogue.edit');
  const openId = one(params.service);
  const open = canEdit ? services.find((item) => item.id === openId) : undefined;
  const close = hrefWith(path, params, { service: null });
  return (
    <>
      <div className="panel table-wrap">
        <table className="set-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Price of one</th>
              <th>Length</th>
              <th>People who give it</th>
              {canEdit ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {services.map((item) => (
              <tr key={item.id} className={item.active ? '' : 'off'}>
                <td>
                  <strong>{item.name}</strong>
                  <span>
                    {item.bookable
                      ? 'Booked with a person'
                      : 'Runs by the calendar, not booked with a person'}
                    {item.active ? '' : '. Not on sale now'}
                  </span>
                </td>
                <td data-label="Price of one">
                  {rupees(item.pricePaise)} a {item.unit}
                </td>
                <td data-label="Length">
                  {item.bookable ? `${String(item.durationMin)} minutes` : 'Not timed'}
                </td>
                <td data-label="People who give it">
                  {item.bookable ? item.people : 'Not booked with a person'}
                </td>
                {canEdit ? (
                  <td>
                    <Link
                      className="btn small quiet"
                      href={hrefWith(path, params, { service: item.id })}
                      scroll={false}
                      aria-label={`Change ${item.name}`}
                    >
                      Change
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        This is the price of one session or one month bought on its own. Packages have their own
        prices: change those under{' '}
        <Link className="link" href="/packages?view=prices">
          Packages, Price list
        </Link>
        .
      </p>
      {open ? (
        <Sheet title={`Change ${open.name}`} closeHref={close}>
          <ServiceForm
            key={open.id}
            service={{
              id: open.id,
              unit: open.unit,
              bookable: open.bookable,
              price: String(open.pricePaise / 100),
              minutes: String(open.durationMin),
            }}
            done={close}
          />
        </Sheet>
      ) : null}
    </>
  );
}
