import 'server-only';
import { asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db, Tx } from '@/db';
import { packageType, packageTypeItem, service } from '@/db/schema';
import { UserError } from '@/lib/result';
import { assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import { packagePrice, pricingWarnings } from './rules';

/** What STAIRS sells: the price list, and the builder the owner changes it with. */

export interface TypeLine {
  serviceId: string;
  name: string;
  kind: string;
  unit: string;
  quantity: number;
  linePricePaise: number;
}

export interface ListedType {
  id: string;
  name: string;
  family: string | null;
  familySize: number | null;
  validityDays: number;
  active: boolean;
  lines: TypeLine[];
  /** The sum of the lines. Never typed. */
  pricePaise: number;
  /** A plain sentence when its price looks odd beside its smaller sizes. */
  warning: string | null;
  /** Clients holding one that has not reached its last day. */
  clientsNow: number;
}

/** "6 × Physiotherapy, 3 months of Nutrition plan" */
export function contentsOf(lines: readonly Pick<TypeLine, 'name' | 'unit' | 'quantity'>[]): string {
  return lines
    .map((line) =>
      line.unit === 'session'
        ? `${String(line.quantity)} × ${line.name}`
        : `${String(line.quantity)} ${line.quantity === 1 ? line.unit : `${line.unit}s`} of ${line.name}`,
    )
    .join(', ');
}

/** "about 3 months" for 92 days, "45 days" for 45. */
export function validityWords(days: number): string {
  if (days < 60) return `${String(days)} days`;
  const months = Math.round(days / 30.5);
  return months === 12 ? '1 year' : `${String(months)} months`;
}

export async function priceList(
  db: Db | Tx,
  input: { activeOnly?: boolean } = {},
): Promise<ListedType[]> {
  const types = await db
    .select()
    .from(packageType)
    .where(input.activeOnly ? eq(packageType.active, true) : undefined)
    .orderBy(asc(packageType.sortOrder), asc(packageType.name));
  const items = await db
    .select({
      packageTypeId: packageTypeItem.packageTypeId,
      serviceId: packageTypeItem.serviceId,
      name: service.name,
      kind: service.kind,
      unit: service.unit,
      quantity: packageTypeItem.quantity,
      linePricePaise: packageTypeItem.linePricePaise,
    })
    .from(packageTypeItem)
    .innerJoin(service, eq(service.id, packageTypeItem.serviceId))
    .orderBy(asc(service.sortOrder));
  const held = await db.execute<{ id: string; count: number }>(
    sql`select package_type_id as id, count(*)::int as count from client_package
         where expires_on >= (now() at time zone 'Asia/Kolkata')::date group by 1`,
  );
  const clientsNow = new Map([...held].map((row) => [row.id, row.count]));
  const listed = types.map((type) => {
    const lines = items
      .filter((item) => item.packageTypeId === type.id)
      .map(({ packageTypeId: _drop, ...line }) => line);
    return { ...type, lines, pricePaise: packagePrice(lines) };
  });
  // Only what is on sale is compared: a withdrawn size should not raise a warning.
  const warnings = pricingWarnings(listed.filter((type) => type.active));
  return listed.map((type) => ({
    id: type.id,
    name: type.name,
    family: type.family,
    familySize: type.familySize,
    validityDays: type.validityDays,
    active: type.active,
    lines: type.lines,
    pricePaise: type.pricePaise,
    warning: warnings.get(type.id) ?? null,
    clientsNow: clientsNow.get(type.id) ?? 0,
  }));
}

export interface BuilderService {
  id: string;
  name: string;
  unit: string;
  pricePaise: number;
}

/** The services a package can contain, with the list price of one. */
export async function builderServices(db: Db | Tx): Promise<BuilderService[]> {
  return db
    .select({
      id: service.id,
      name: service.name,
      unit: service.unit,
      pricePaise: service.pricePaise,
    })
    .from(service)
    .where(eq(service.active, true))
    .orderBy(asc(service.sortOrder));
}

export const typeSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(3, 'Give the package a name.').max(80),
  validityDays: z.number().int().min(1).max(1100),
  /** Packages that are the same thing in other sizes share these words, e.g. "physio". */
  family: z.string().trim().max(40).optional(),
  familySize: z.number().int().min(1).max(500).optional(),
  active: z.boolean(),
  lines: z
    .array(
      z.object({
        serviceId: z.uuid(),
        quantity: z.number().int().min(1).max(500),
        linePricePaise: z.number().int().min(0).max(100_000_000),
      }),
    )
    .min(1, 'Add at least one service.')
    .max(12),
});
export type TypeInput = z.input<typeof typeSchema>;

/**
 * What the builder shows while someone types: the total, and the warning this package would get
 * beside the others on sale. Nothing is saved.
 */
export async function previewType(
  db: Db | Tx,
  input: Pick<TypeInput, 'id' | 'name' | 'family' | 'familySize' | 'lines'>,
): Promise<{ pricePaise: number; warning: string | null }> {
  const pricePaise = packagePrice(input.lines);
  const family = input.family?.trim() ?? '';
  if (!family || !input.familySize) return { pricePaise, warning: null };
  const others = (await priceList(db, { activeOnly: true })).filter((type) => type.id !== input.id);
  const id = input.id ?? 'new';
  const warnings = pricingWarnings([
    ...others,
    { id, name: input.name, family, familySize: input.familySize, pricePaise },
  ]);
  return { pricePaise, warning: warnings.get(id) ?? null };
}

/**
 * Adds a package to the price list or changes one. Packages already sold keep the name, price and
 * sessions they were sold with: only future sales change.
 */
export async function saveType(db: Db, actor: Actor, input: TypeInput): Promise<string> {
  assertActor(actor, 'catalogue.edit', {});
  const parsed = typeSchema.safeParse(input);
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? 'Check the package and try again.');
  }
  const ask = parsed.data;
  const family = ask.family ?? '';
  if (new Set(ask.lines.map((line) => line.serviceId)).size !== ask.lines.length) {
    throw new UserError('A service is in the package twice. Put it on one line.');
  }
  if (Boolean(family) !== Boolean(ask.familySize)) {
    throw new UserError('To compare sizes, fill in both the group and the size, or neither.');
  }
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: packageType.id })
      .from(packageType)
      .where(sql`lower(${packageType.name}) = ${ask.name.toLowerCase()}`)
      .limit(1);
    if (clash && clash.id !== ask.id) {
      throw new UserError('Another package already has that name.');
    }
    const values = {
      name: ask.name,
      validityDays: ask.validityDays,
      family: family || null,
      familySize: family ? (ask.familySize ?? null) : null,
      active: ask.active,
    };
    let id = ask.id;
    if (id) {
      const [changed] = await tx
        .update(packageType)
        .set(values)
        .where(eq(packageType.id, id))
        .returning({ id: packageType.id });
      if (!changed) throw new UserError('That package could not be found.');
      await tx.delete(packageTypeItem).where(eq(packageTypeItem.packageTypeId, id));
    } else {
      const [last] = await tx
        .select({ top: sql<number>`coalesce(max(${packageType.sortOrder}), 0)::int` })
        .from(packageType);
      const [made] = await tx
        .insert(packageType)
        .values({ ...values, sortOrder: (last?.top ?? 0) + 1 })
        .returning({ id: packageType.id });
      if (!made) throw new UserError('The package could not be saved.');
      id = made.id;
    }
    const typeId = id;
    await tx
      .insert(packageTypeItem)
      .values(ask.lines.map((line) => ({ ...line, packageTypeId: typeId })));
    await audit(
      tx,
      actor,
      ask.id ? 'package_type.change' : 'package_type.add',
      'package_type',
      id,
      {
        name: ask.name,
        pricePaise: packagePrice(ask.lines),
        lines: ask.lines.length,
      },
    );
    return id;
  });
}
