import { describe, expect, it } from 'vitest';
import { createInitialState, parseAndValidateState, serializeState } from '../storage';

describe('Save / Load Serialization', () => {
  it('roundtrips valid state cleanly', () => {
    const initial = createInitialState({ now: 1_700_000_000_000, seededMatrix: true, seed: 777123 });
    initial.cash = 987.5;
    initial.discoveredMutations = ['charred+fermented_black_garlic->deep_umami'];

    const json = serializeState(initial);
    const loaded = parseAndValidateState(json);
    expect(loaded).not.toBeNull();
    expect(loaded!.cash).toBe(987.5);
    expect(loaded!.matrixSeed).toBe(777123);
    expect(loaded!.slots).toHaveLength(12);
    expect(loaded!.discoveredMutations).toEqual(['charred+fermented_black_garlic->deep_umami']);
  });

  it('rejects malformed or incomplete JSON payloads', () => {
    expect(parseAndValidateState('{bad json')).toBeNull();
    expect(parseAndValidateState(JSON.stringify({ cash: 'nope' }))).toBeNull();
    expect(parseAndValidateState(JSON.stringify({ cash: 100, slots: [] }))).toBeNull();
  });
});
