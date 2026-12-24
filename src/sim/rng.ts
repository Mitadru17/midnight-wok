import { INGREDIENTS, INGREDIENT_LIST } from './data';
import type { IngredientId, MutationMatrix, MutationRule, TraitId } from './types';

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds either the canonical mutation matrix (seed === null)
 * or a deterministic seeded permutation of mutation targets across ingredients
 * so every base dish remains able to trigger exciting multi-step mutations.
 */
export function buildMutationMatrix(seed: number | null): MutationMatrix {
  const matrix = {} as MutationMatrix;

  if (seed === null) {
    for (const ing of INGREDIENT_LIST) {
      matrix[ing.id] = ing.mutations.map((r) => ({ ...r }));
    }
    return matrix;
  }

  const rng = createRng(seed);

  // Pool outputs within each tier band so rare/black-market stays rewarding
  const commonIds = INGREDIENT_LIST.filter((i) => i.tier === 'common').map((i) => i.id);
  const rareIds = INGREDIENT_LIST.filter((i) => i.tier === 'rare').map((i) => i.id);
  const bmIds = INGREDIENT_LIST.filter((i) => i.tier === 'black_market').map((i) => i.id);

  const assignBand = (ids: IngredientId[]) => {
    const flatOutputs: TraitId[] = [];
    for (const id of ids) {
      for (const r of INGREDIENTS[id].mutations) {
        flatOutputs.push(r.toTrait);
      }
    }
    const shuffledOutputs = shuffleInPlace(flatOutputs, rng);
    let cursor = 0;

    // Also lightly rotate starter-reachable fromTraits so optimal order shifts by seed
    const starterPool: TraitId[] = ['savory', 'charred', 'steaming', 'crispy', 'smoky'];
    const rotatedStarters = shuffleInPlace(starterPool, rng);

    for (let idx = 0; idx < ids.length; idx++) {
      const id = ids[idx];
      const baseRules = INGREDIENTS[id].mutations;
      const rules: MutationRule[] = baseRules.map((r, rIdx) => {
        const toTrait = shuffledOutputs[cursor++] ?? r.toTrait;
        let fromTrait = r.fromTrait;
        if (starterPool.includes(fromTrait) && rIdx === 0) {
          fromTrait = rotatedStarters[(idx + rIdx) % rotatedStarters.length];
        }
        return { fromTrait, toTrait };
      });
      matrix[id] = rules;
    }
  };

  assignBand(commonIds);
  assignBand(rareIds);
  assignBand(bmIds);

  return matrix;
}
