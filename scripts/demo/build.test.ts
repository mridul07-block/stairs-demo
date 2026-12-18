import { describe, expect, it } from 'vitest';
import { addDays, istDay, mondayOf } from '@/lib/ist';
import { buildDemo } from './build';
import { PACKAGES } from './catalogue';

const branches = ['koramangala', 'indiranagar', 'ulsoor', 'new-bel-road', 'whitefield'].map(
  (slug, index) => ({ id: `00000000-0000-4000-8000-00000000000${index}`, slug }),
);
const logins = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    role: 'physio',
    fullName: 'Kavya Narayan',
    branchSlug: 'koramangala',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    role: 'coach',
    fullName: 'Dev Kulkarni',
    branchSlug: 'koramangala',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    role: 'branch_manager',
    fullName: 'Farhan Sheikh',
    branchSlug: 'koramangala',
  },
];
// A Friday at 10:20 in India.
const now = new Date('2026-12-18T04:50:00Z');
const data = buildDemo({ seed: 7, now, branches, logins });
const live = data.appointments.filter((visit) => visit.status !== 'cancelled');

describe('the sample story', () => {
  it('prices their packages exactly as their website does', () => {
    const total = (name: string) =>
      PACKAGES.find((item) => item.name === name)?.items.reduce((sum, [, , line]) => sum + line, 0);
    expect(total('Fit2Run all-inclusive, 3 months')).toBe(45_000);
    expect(total('Fit2Run all-inclusive, 6 months')).toBe(91_600);
    expect(total('Online strength, 36 sessions')).toBe(12_500);
    expect(
      PACKAGES.find((item) => item.name === 'Fit2Run all-inclusive, 3 months')?.items,
    ).toHaveLength(5);
  });

  it('never books one person twice at the same time', () => {
    const seen = new Set<string>();
    for (const visit of live) {
      const key = `${visit.staffId} ${visit.startsAt.toISOString()}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it('never lets a balance go below zero, at any moment', () => {
    const balance = new Map<string, number>();
    for (const line of data.credits) {
      const key = `${line.clientPackageId} ${line.serviceId}`;
      const next = (balance.get(key) ?? 0) + line.delta;
      expect(next, key).toBeGreaterThanOrEqual(0);
      balance.set(key, next);
    }
  });

  it('writes nothing dated in the future, apart from the visits still to come', () => {
    const limit = now.getTime();
    for (const line of data.credits) expect(line.createdAt.getTime()).toBeLessThanOrEqual(limit);
    for (const pay of data.payments)
      expect((pay.receivedAt as Date).getTime()).toBeLessThanOrEqual(limit);
    for (const pack of data.clientPackages)
      expect((pack.soldAt as Date).getTime()).toBeLessThanOrEqual(limit);
    for (const visit of data.appointments) {
      expect((visit.createdAt as Date).getTime()).toBeLessThanOrEqual(limit);
      if (visit.cancelledAt) expect(visit.cancelledAt.getTime()).toBeLessThanOrEqual(limit);
      if (visit.status === 'done') expect(visit.endsAt.getTime()).toBeLessThanOrEqual(limit);
      if (visit.status === 'booked') expect(visit.endsAt.getTime()).toBeGreaterThan(limit);
    }
  });

  it('charges a fee only for a late cancellation, and the senior consultant costs double', () => {
    const byId = new Map(data.appointments.map((visit) => [visit.id, visit]));
    expect(data.fees.length).toBeGreaterThan(20);
    for (const item of data.fees) {
      const visit = byId.get(item.appointmentId);
      expect(visit?.status).toBe('cancelled');
      const notice = (visit?.startsAt.getTime() ?? 0) - (visit?.cancelledAt?.getTime() ?? 0);
      expect(notice).toBeLessThan(24 * 3_600_000);
      expect([60_000, 120_000]).toContain(item.amountPaise);
    }
  });

  it('comes out with Koramangala too full and Whitefield with room, this week', () => {
    const monday = mondayOf(data.today);
    const week = new Set(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
    const fullness = (slug: string) => {
      const id = branches.find((item) => item.slug === slug)?.id;
      const people = data.team.filter(
        (person) => person.branchId === id && person.kind === 'physio',
      );
      const ids = new Set(people.map((person) => person.id));
      const hours = people.reduce(
        (sum, person) => sum + (person.days.length * (person.endMin - person.startMin)) / 60,
        0,
      );
      const booked = live.filter(
        (visit) => ids.has(visit.staffId) && week.has(istDay(visit.startsAt)),
      ).length;
      return booked / hours;
    };
    expect(fullness('koramangala')).toBeGreaterThan(0.87);
    expect(fullness('koramangala')).toBeLessThan(0.91);
    expect(fullness('whitefield')).toBeGreaterThan(0.56);
    expect(fullness('whitefield')).toBeLessThan(0.6);
  });

  it('counts ad chats from the leads themselves', () => {
    for (const item of data.ads) {
      const chats = data.adDays
        .filter((day) => day.adId === item.id)
        .reduce((sum, day) => sum + day.conversationsStarted, 0);
      expect(chats).toBe(data.leads.filter((lead) => lead.adId === item.id).length);
    }
    const massage = data.ads.find((item) => item.code === 'MSG');
    expect(data.leads.some((lead) => lead.adId === massage?.id)).toBe(true);
    expect(data.leads.some((lead) => lead.adId === massage?.id && lead.stage === 'bought')).toBe(
      false,
    );
  });

  it('gives no sample person a phone number, so no message can ever reach a stranger', () => {
    expect(data.clients.every((person) => person.phone === undefined)).toBe(true);
    expect(data.leads.every((person) => person.phone === undefined)).toBe(true);
    expect(data.conversations.every((chat) => chat.phone === undefined)).toBe(true);
  });

  it('tells the same story every time for the same seed', () => {
    const again = buildDemo({ seed: 7, now, branches, logins });
    expect(again.appointments.length).toBe(data.appointments.length);
    expect(again.clients[10]?.fullName).toBe(data.clients[10]?.fullName);
    expect(again.payments.reduce((sum, pay) => sum + pay.amountPaise, 0)).toBe(
      data.payments.reduce((sum, pay) => sum + pay.amountPaise, 0),
    );
  });
});
