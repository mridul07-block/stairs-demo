import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOOKING_SCREENS, CHANGE_SCREENS } from './forms.screens';

/**
 * The two form files uploaded to Meta must agree with what our server answers. A screen the
 * server names but the file lacks, or a route the file does not allow, only shows up on a real
 * phone as a form that will not open, so it is checked here.
 */
interface FlowFile {
  version: string;
  data_api_version: string;
  routing_model: Record<string, string[]>;
  screens: {
    id: string;
    terminal?: boolean;
    data: Record<string, unknown>;
    layout: { children: { type: string; name?: string }[] };
  }[];
}

function load(name: 'booking' | 'change'): FlowFile {
  const path = join(process.cwd(), 'whatsapp', 'flows', `${name}.json`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- one of two fixed file names in this repository
  return JSON.parse(readFileSync(path, 'utf8')) as FlowFile;
}

describe.each([
  ['booking', BOOKING_SCREENS],
  ['change', CHANGE_SCREENS],
] as const)('the %s form file', (name, screens) => {
  const flow = load(name);
  const byId = new Map(flow.screens.map((screen) => [screen.id, screen]));

  it('has every screen the server can answer with, and no others', () => {
    expect([...byId.keys()].sort()).toEqual(Object.keys(screens).sort());
    expect(Object.keys(flow.routing_model).sort()).toEqual(Object.keys(screens).sort());
  });

  it('declares exactly the values the server sends for each screen', () => {
    const expected: Record<string, readonly string[]> = screens;
    for (const [id, keys] of Object.entries(expected)) {
      expect(Object.keys(byId.get(id)?.data ?? {}).sort(), id).toEqual([...keys].sort());
    }
  });

  it('only moves forwards, and ends on screens that can close the form', () => {
    const order = flow.screens.map((screen) => screen.id);
    for (const [from, next] of Object.entries(flow.routing_model)) {
      for (const to of next)
        expect(order.indexOf(to), `${from} to ${to}`).toBeGreaterThan(order.indexOf(from));
      expect(byId.get(from)?.terminal === true, from).toBe(next.length === 0);
    }
  });

  it('uses the versions the endpoint was written for', () => {
    expect(flow.version).toBe('7.3');
    expect(flow.data_api_version).toBe('3.0');
  });
});
