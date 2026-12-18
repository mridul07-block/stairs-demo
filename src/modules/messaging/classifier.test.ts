import { describe, expect, it, vi } from 'vitest';
import { secondOpinion, type Ask } from './classifier';

vi.mock('server-only', () => ({}));

describe('secondOpinion', () => {
  it('is not asked when the word rules already know', async () => {
    const ask = vi.fn<Ask>(() => Promise.resolve('prices'));
    expect(await secondOpinion('I want to book a visit', null, ask)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('is not asked about a message too short to judge', async () => {
    const ask = vi.fn<Ask>(() => Promise.resolve('prices'));
    expect(await secondOpinion('hmm ok', null, ask)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('sees the message only after names and numbers are taken out', async () => {
    const ask = vi.fn<Ask>(() => Promise.resolve('services'));
    const label = await secondOpinion(
      'This is Rohan Kapoor 98450 12345, can your team help a marathon runner?',
      'Rohan K',
      ask,
    );
    expect(label).toBe('services');
    const seen = ask.mock.calls[0]?.[0] ?? '';
    expect(seen).not.toMatch(/Rohan|Kapoor|98450|12345/);
    expect(seen).toContain('marathon runner');
  });

  it('treats "unknown" and no answer as nothing to add', async () => {
    const text = 'what should i do about my swollen ankle';
    expect(await secondOpinion(text, null, () => Promise.resolve('unknown'))).toBeNull();
    expect(await secondOpinion(text, null, () => Promise.resolve(null))).toBeNull();
  });
});
