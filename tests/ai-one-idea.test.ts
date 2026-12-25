import { afterEach, describe, expect, it } from 'vitest';
import { createLamplighter, createOneTrick } from '../src/ai/sparring';
import { scriptWins } from './script-wins';

// Long matches hog the thread: let the test runner get a word in.
afterEach(() => new Promise<void>((r) => { setTimeout(r); }));

describe('one idea is not enough', () => {
  it('pane and beam loses to level 7 on an open roof', () => {
    expect(scriptWins(7, 32, (s) => createLamplighter(s), 'fresnel', 'bareroof')).toBeLessThanOrEqual(0.3);
  }, 60000);
  it.each(['ftilt', 'dash', 'fheavy', 'grab', 'nspecial', 'sspecial', 'dspecial'] as const)('repeating %s loses to level 7', (slot) => {
    expect(scriptWins(7, 16, (s) => createOneTrick(slot, s))).toBeLessThanOrEqual(0.25);
  }, 60000);
});
