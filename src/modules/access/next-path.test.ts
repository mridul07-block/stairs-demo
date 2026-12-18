import { describe, expect, it } from 'vitest';
import { safeNextPath } from './next-path';

describe('safeNextPath', () => {
  it('keeps a page of this app, with its query', () => {
    expect(safeNextPath('/calendar?day=2026-12-18', '/home')).toBe('/calendar?day=2026-12-18');
  });

  it('never leaves this site', () => {
    for (const next of ['https://evil.example/x', '//evil.example/x', '/\\evil.example', 'x']) {
      expect(safeNextPath(next, '/home')).toBe('/home');
    }
    // Dot segments that tidy up into "//other.example".
    for (const next of [
      '/.//evil.example/x',
      '/..//evil.example',
      '/a/..//evil.example',
      '/%2e//evil.example',
    ]) {
      expect(safeNextPath(next, '/home'), next).toBe('/home');
    }
  });

  it('never returns to sign-in, an API address or a client link', () => {
    for (const next of ['/', '/sign-in', '/sign-in?next=/x', '/api/health', '/p/abc']) {
      expect(safeNextPath(next, '/today')).toBe('/today');
    }
  });

  it('falls back when nothing was asked for', () => {
    expect(safeNextPath(null, '/home')).toBe('/home');
    expect(safeNextPath(undefined, '/home')).toBe('/home');
  });
});
