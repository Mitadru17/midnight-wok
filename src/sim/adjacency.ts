import { SLOT_ITEMS, SLOT_POSITIONS } from './data';
import type { AlleySlotState, Recipe, SlotSynergyBonus, SynergyLink, TraitId } from './types';

const DRINK_SYNERGY_TRAITS: ReadonlySet<TraitId> = new Set([
  'fiery',
  'dragon_breath',
  'inferno_truffle',
  'mala_trance',
  'zen_trance',
  'frost_shatter',
  'jade_frost',
]);

export function getAdjacentSlots(slotIndex: number): number[] {
  const pos = SLOT_POSITIONS[slotIndex];
  if (!pos) return [];
  const adj: number[] = [];
  for (let i = 0; i < SLOT_POSITIONS.length; i++) {
    if (i === slotIndex) continue;
    const other = SLOT_POSITIONS[i];
    const sameSideNeighbor = other.side === pos.side && Math.abs(other.row - pos.row) === 1;
    const acrossAlleyNeighbor = other.side !== pos.side && other.row === pos.row;
    if (sameSideNeighbor || acrossAlleyNeighbor) {
      adj.push(i);
    }
  }
  return adj;
}

export function createEmptySlotBonus(): SlotSynergyBonus {
  return {
    drinkUpsellBonus: 0,
    queuePatienceBonus: 0,
    footTrafficBonus: 0,
    scooterDispatchActive: false,
    scooterDispatchMult: 1,
    ingredientCostReduction: 0,
    unlocksSixStepAfk: false,
  };
}

export function isSpicyOrFrostRecipe(recipe: Recipe | undefined): boolean {
  if (!recipe) return false;
  return recipe.traits.some((t) => DRINK_SYNERGY_TRAITS.has(t));
}

export function evaluateAlleySynergies(
  slots: AlleySlotState[],
  recipesById: Record<string, Recipe>,
): {
  slotBonuses: Record<number, SlotSynergyBonus>;
  synergyLinks: SynergyLink[];
} {
  const slotBonuses: Record<number, SlotSynergyBonus> = {};
  const synergyLinks: SynergyLink[] = [];
  const seenLink = new Set<string>();

  for (const s of slots) {
    slotBonuses[s.index] = createEmptySlotBonus();
  }

  const pushLink = (link: SynergyLink) => {
    const lo = Math.min(link.fromSlot, link.toSlot);
    const hi = Math.max(link.fromSlot, link.toSlot);
    const key = `${lo}_${hi}_${link.kind}`;
    if (!seenLink.has(key)) {
      seenLink.add(key);
      synergyLinks.push(link);
    }
  };

  for (const slot of slots) {
    if (!slot.itemType) continue;
    const itemDef = SLOT_ITEMS[slot.itemType];
    if (itemDef.kind !== 'utility') continue;

    const adjIndices = getAdjacentSlots(slot.index);
    for (const adjIdx of adjIndices) {
      const target = slots[adjIdx];
      if (!target || !target.itemType) continue;
      const targetDef = SLOT_ITEMS[target.itemType];
      if (targetDef.kind !== 'cooking') continue;

      const targetRecipe = target.assignedRecipeId ? recipesById[target.assignedRecipeId] : undefined;
      const targetBonus = slotBonuses[target.index];

      if (slot.itemType === 'drink_bar') {
        const spicyBoost = isSpicyOrFrostRecipe(targetRecipe);
        if (spicyBoost) {
          targetBonus.drinkUpsellBonus = Math.max(targetBonus.drinkUpsellBonus, 0.6);
          pushLink({
            fromSlot: slot.index,
            toSlot: target.index,
            kind: 'drink_upsell',
            label: '+60% Drink Upsell',
            color: '#2ed573',
          });
        }
      } else if (slot.itemType === 'lantern_arch') {
        targetBonus.queuePatienceBonus = Math.min(0.7, targetBonus.queuePatienceBonus + 0.35);
        targetBonus.footTrafficBonus = Math.min(0.6, targetBonus.footTrafficBonus + 0.2);
        pushLink({
          fromSlot: slot.index,
          toSlot: target.index,
          kind: 'lantern_patience',
          label: '+35% Patience / +20% Traffic',
          color: '#ff9f43',
        });
      } else if (slot.itemType === 'scooter_pad') {
        targetBonus.scooterDispatchActive = true;
        targetBonus.scooterDispatchMult = 1.5;
        pushLink({
          fromSlot: slot.index,
          toSlot: target.index,
          kind: 'scooter_dispatch',
          label: '1.5x Scooter Delivery (25s)',
          color: '#38bdf8',
        });
      } else if (slot.itemType === 'auto_mixer') {
        targetBonus.ingredientCostReduction = Math.max(targetBonus.ingredientCostReduction, 0.35);
        targetBonus.unlocksSixStepAfk = true;
        pushLink({
          fromSlot: slot.index,
          toSlot: target.index,
          kind: 'auto_mixer',
          label: '-35% Cost & 6-Step AFK',
          color: '#a78bfa',
        });
      }
    }
  }

  return { slotBonuses, synergyLinks };
}
