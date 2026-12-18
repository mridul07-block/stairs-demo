import { describe, expect, it } from 'vitest';
import { readSettings, withSetting } from './hosted-env';

describe('the hosted settings file', () => {
  it('reads names and values, keeping every "=" inside a value', () => {
    const found = readSettings('# note\nAPP_URL=https://x.test\nKEY=a=b==\n\nnot a setting\n');
    expect([...found]).toEqual([
      ['APP_URL', 'https://x.test'],
      ['KEY', 'a=b=='],
    ]);
  });

  it('adds a new setting at the end and leaves the rest alone', () => {
    expect(withSetting('A=1\nB=2\n', 'C', '3')).toBe('A=1\nB=2\nC=3\n');
    expect(withSetting('A=1', 'C', '3')).toBe('A=1\nC=3\n');
  });

  it('replaces a setting in place, and not one whose name only starts the same', () => {
    expect(withSetting('KEY_OLD=1\nKEY=2\nZ=9\n', 'KEY', 'new')).toBe('KEY_OLD=1\nKEY=new\nZ=9\n');
  });
});
