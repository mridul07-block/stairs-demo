import Link from 'next/link';
import { hrefWith, type SearchParams } from '@/lib/params';

export interface ChipBranch {
  id: string;
  slug: string;
  name: string;
}

/** In the address, the people who are not tied to any branch. */
export const NO_BRANCH = 'none';

/** The branch a tab shows: the one in the address, otherwise the first. Null for "no branch". */
export function chosenBranch<B extends ChipBranch>(
  branches: readonly B[],
  wanted: string | undefined,
  allowNone: boolean,
): B | null {
  if (allowNone && wanted === NO_BRANCH) return null;
  return branches.find((item) => item.slug === wanted) ?? branches[0] ?? null;
}

/** One chip per branch, kept in the address so Back works and a link can point at a branch. */
export function BranchChips({
  branches,
  current,
  counts,
  noBranchCount,
  path,
  params,
}: {
  branches: readonly ChipBranch[];
  /** The branch shown, or null for the people without one. */
  current: ChipBranch | null;
  /** How many people each chip holds, by branch. */
  counts: ReadonlyMap<string, number>;
  /** People not tied to a branch. Left out, or 0, hides that chip. */
  noBranchCount?: number;
  path: string;
  params: SearchParams;
}) {
  // Choosing another branch closes whatever side panel was open.
  const to = (slug: string) =>
    hrefWith(path, params, { branch: slug, person: null, hours: null, leave: null });
  return (
    <div className="chips" role="group" aria-label="Which branch">
      {branches.map((item) => (
        <Link
          key={item.id}
          href={to(item.slug)}
          aria-pressed={current?.id === item.id}
          scroll={false}
        >
          {item.name} <span className="count">{counts.get(item.id) ?? 0}</span>
        </Link>
      ))}
      {noBranchCount ? (
        <Link href={to(NO_BRANCH)} aria-pressed={current === null} scroll={false}>
          No branch <span className="count">{noBranchCount}</span>
        </Link>
      ) : null}
    </div>
  );
}
