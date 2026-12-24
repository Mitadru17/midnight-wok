import { describe, expect, it } from 'vitest';
import { buildMutationMatrix } from '../rng';
import { evaluateRecipe, getMaxMixSteps, getMysteryGraph } from '../spiceLab';

describe('Spice Lab Mutation Engine', () => {
  const canonical = buildMutationMatrix(null);

  it('triggers multi-step order-sensitive mutation chains (Mala Trance)', () => {
    // Charcoal Skewers (charred) -> Black Garlic (deep_umami) -> Sichuan Peppercorn (mala_trance)
    const rightOrder = evaluateRecipe(
      'charcoal_skewers',
      ['fermented_black_garlic', 'sichuan_peppercorn'],
      canonical,
    );
    expect(rightOrder.traits).toContain('mala_trance');
    expect(rightOrder.mutationsTriggered.length).toBe(2);
    expect(rightOrder.reactionVfx).toBe('mala_trance');
    expect(rightOrder.tipBonus).toBeGreaterThanOrEqual(0.4);

    // Reverse order fails to produce Mala Trance because deep_umami doesn't exist yet!
    const wrongOrder = evaluateRecipe(
      'charcoal_skewers',
      ['sichuan_peppercorn', 'fermented_black_garlic'],
      canonical,
    );
    expect(wrongOrder.traits).not.toContain('mala_trance');
    expect(wrongOrder.traits).toContain('deep_umami');
    expect(rightOrder.unitPrice).toBeGreaterThan(wrongOrder.unitPrice);
  });

  it('chains Street Ramen -> Smoked Bonito -> Ghost Chili -> Truffle Ash (Inferno Truffle)', () => {
    const ev = evaluateRecipe(
      'street_ramen',
      ['smoked_bonito', 'ghost_chili_oil', 'truffle_ash'],
      canonical,
    );
    expect(ev.traits).toContain('inferno_truffle');
    expect(ev.reactionVfx).toBe('dragon_breath');
    expect(ev.mutationsTriggered.map((m) => m.toTrait)).toEqual([
      'smoky',
      'dragon_breath',
      'inferno_truffle',
    ]);
    expect(ev.priceMultiplier).toBeGreaterThan(2.5);
  });

  it('triggers Frost Shatter, Hypnotic Broth, and Electric Citrus reaction VFX', () => {
    const frost = evaluateRecipe('crispy_bao', ['liquid_nitrogen'], canonical);
    expect(frost.reactionVfx).toBe('frost_shatter');
    expect(frost.drinkUpsellChance).toBeGreaterThanOrEqual(0.65);

    const hypno = evaluateRecipe('soup_dumplings', ['smoked_bone_marrow'], canonical);
    expect(hypno.reactionVfx).toBe('hypnotic_broth');
    expect(hypno.pullPassersby).toBeGreaterThanOrEqual(2);

    const elec = evaluateRecipe(
      'street_ramen',
      ['ghost_chili_oil', 'yuzu_zest'],
      canonical,
    );
    expect(elec.reactionVfx).toBe('electric_citrus');
    expect(elec.eatSpeedMult).toBeGreaterThanOrEqual(2.0);
  });

  it('enforces tier step caps properly', () => {
    expect(getMaxMixSteps(1, false)).toBe(2);
    expect(getMaxMixSteps(2, false)).toBe(4);
    expect(getMaxMixSteps(3, false)).toBe(6);
    expect(getMaxMixSteps(1, true)).toBe(6);
  });

  it('produces reproducible seeded matrices distinct from canonical', () => {
    const mA = buildMutationMatrix(424242);
    const mB = buildMutationMatrix(424242);
    const mC = buildMutationMatrix(999999);
    expect(mA).toEqual(mB);
    expect(mA).not.toEqual(mC);
    expect(mA).not.toEqual(canonical);

    const graph = getMysteryGraph([], canonical);
    expect(graph.totalCount).toBeGreaterThan(20);
    expect(graph.discoveredCount).toBe(0);
  });
});
