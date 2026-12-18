import { describe, expect, it } from 'vitest';
import { pickBranches, pickCurrent } from './current-branch';

const all = [
  { id: 'k', slug: 'koramangala', name: 'Koramangala' },
  { id: 'i', slug: 'indiranagar', name: 'Indiranagar' },
  { id: 'w', slug: 'whitefield', name: 'Whitefield' },
];

describe('branches a person may look at', () => {
  it('gives every branch to someone not tied to one', () => {
    expect(pickBranches(all, [], true)).toEqual(all);
  });

  it('gives only their own branches to everyone else', () => {
    expect(pickBranches(all, ['w', 'k'], false).map((item) => item.id)).toEqual(['k', 'w']);
    expect(pickBranches(all, [], false)).toEqual([]);
  });
});

describe('the branch on screen', () => {
  it('keeps the one they chose', () => {
    expect(pickCurrent(all, 'i')?.id).toBe('i');
  });

  it('falls back to their first when the choice is not theirs or was never made', () => {
    const own = pickBranches(all, ['w'], false);
    expect(pickCurrent(own, 'k')?.id).toBe('w');
    expect(pickCurrent(all, undefined)?.id).toBe('k');
    expect(pickCurrent([], 'k')).toBeNull();
  });
});
