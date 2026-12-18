import { describe, expect, it } from 'vitest';
import { SETTINGS } from '@/modules/settings';
import { adCodeIn, intentOf, isUrgent, serviceForCampaign, yesNo } from './intent';

const WORDS = SETTINGS['bot.emergency_words'].default;

describe('urgent words', () => {
  it('spots them inside a sentence, whatever the case or punctuation', () => {
    expect(isUrgent('My father has CHEST PAIN, what do I do?', WORDS)).toBe(true);
    expect(isUrgent('I can’t breathe properly', WORDS)).toBe(true);
    expect(isUrgent('he fainted in the gym', WORDS)).toBe(true);
  });

  it('does not fire on ordinary messages or on parts of words', () => {
    expect(isUrgent('I have knee pain when I run', WORDS)).toBe(false);
    expect(isUrgent('Can I book for Saturday?', WORDS)).toBe(false);
    expect(isUrgent('The backstroke hurts my shoulder', WORDS)).toBe(false);
  });
});

describe('what a message is about', () => {
  it.each([
    ['I want to book an appointment', 'book'],
    ['any slot tomorrow morning?', 'book'],
    ['Need to reschedule my visit', 'change'],
    ["Sorry I can't come today", 'change'],
    ['please cancel', 'change'],
    ['How many sessions do I have left?', 'balance'],
    ['how much is physio', 'prices'],
    ['what are your charges', 'prices'],
    ['Where is the Indiranagar branch', 'where'],
    ['Are you open on Sunday?', 'hours'],
    ['Do you do sports massage', 'services'],
    ['can I talk to someone', 'person'],
    ['thanks!', 'thanks'],
    ['Hi', 'greeting'],
    ['asdf qwer', 'unknown'],
  ] as const)('%s → %s', (text, intent) => {
    expect(intentOf(text)).toBe(intent);
  });
});

describe('small answers', () => {
  it('reads yes and no', () => {
    expect(yesNo('Yes I have')).toBe(true);
    expect(yesNo('no, first time')).toBe(false);
    expect(yesNo('maybe')).toBeNull();
  });

  it('finds the ad code the demo link puts in the first message', () => {
    expect(adCodeIn('Hi, I saw your ad (ref: fit2run-dec)')).toBe('FIT2RUN-DEC');
    expect(adCodeIn('Hello there')).toBeNull();
  });
});

describe('the service an ad is for', () => {
  const services = [
    { id: 'physio', title: 'Physiotherapy' },
    { id: 'massage', title: 'Sports massage' },
    { id: 'strength', title: 'Strength, one to one' },
  ];
  it('matches the campaign on a shared word', () => {
    expect(serviceForCampaign('Physiotherapy, Bengaluru', services)).toBe('physio');
    expect(serviceForCampaign('Massage', services)).toBe('massage');
  });
  it('picks nothing when no word is shared', () => {
    expect(serviceForCampaign('Fit2Run', services)).toBeUndefined();
  });
});
