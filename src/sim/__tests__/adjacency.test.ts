import { describe, expect, it } from 'vitest';
import { evaluateAlleySynergies, getAdjacentSlots } from '../adjacency';
import { buildMutationMatrix } from '../rng';
import { createRecipeFromEvaluation, evaluateRecipe } from '../spiceLab';
import { createInitialSlots } from '../storage';
import type { Recipe } from '../types';

describe('Alley Adjacency Synergies', () => {
  const matrix = buildMutationMatrix(null);

  it('computes across-alley and vertical neighbors properly', () => {
    expect(getAdjacentSlots(0)).toEqual(expect.arrayContaining([1, 2]));
    expect(getAdjacentSlots(0)).not.toContain(4);
    expect(getAdjacentSlots(3)).toEqual(expect.arrayContaining([1, 2, 5]));
  });

  it('activates Drink Bar +60% upsell only for spicy/mala/frost adjacent dishes', () => {
    const slots = createInitialSlots();
    const mala = createRecipeFromEvaluation(
      'Mala Skewers',
      evaluateRecipe('charcoal_skewers', ['fermented_black_garlic', 'sichuan_peppercorn'], matrix),
      1000,
      'rec_mala',
    );
    const plain = createRecipeFromEvaluation(
      'Plain Ramen',
      evaluateRecipe('street_ramen', [], matrix),
      1000,
      'rec_plain',
    );
    const recipesById: Record<string, Recipe> = { rec_mala: mala, rec_plain: plain };

    slots[0] = { ...slots[0], itemType: 'skewer_grill', assignedRecipeId: 'rec_mala' };
    slots[1] = { ...slots[1], itemType: 'drink_bar', assignedRecipeId: null };
    slots[2] = { ...slots[2], itemType: 'noodle_stall', assignedRecipeId: 'rec_plain' };

    const res = evaluateAlleySynergies(slots, recipesById);
    expect(res.slotBonuses[0].drinkUpsellBonus).toBe(0.6);
    expect(res.slotBonuses[2].drinkUpsellBonus).toBe(0);
    expect(res.synergyLinks.some((l) => l.kind === 'drink_upsell' && l.toSlot === 0)).toBe(true);
  });

  it('activates Lantern Arch, Scooter Pad, and Auto-Flavor Mixer synergies and isolates non-adjacent slots', () => {
    const slots = createInitialSlots();
    slots[0] = { ...slots[0], itemType: 'noodle_stall', assignedRecipeId: null };
    slots[1] = { ...slots[1], itemType: 'lantern_arch', assignedRecipeId: null };
    slots[2] = { ...slots[2], itemType: 'scooter_pad', assignedRecipeId: null };
    slots[11] = { ...slots[11], itemType: 'noodle_stall', assignedRecipeId: null }; // far corner
    slots[9] = { ...slots[9], itemType: 'auto_mixer', assignedRecipeId: null }; // adjacent to 11

    const res = evaluateAlleySynergies(slots, {});
    expect(res.slotBonuses[0].queuePatienceBonus).toBe(0.35);
    expect(res.slotBonuses[0].footTrafficBonus).toBe(0.2);
    expect(res.slotBonuses[0].scooterDispatchActive).toBe(true);
    expect(res.slotBonuses[0].ingredientCostReduction).toBe(0);
    expect(res.slotBonuses[11].ingredientCostReduction).toBe(0.35);
    expect(res.slotBonuses[11].unlocksSixStepAfk).toBe(true);
    expect(res.slotBonuses[11].queuePatienceBonus).toBe(0);
  });
});
