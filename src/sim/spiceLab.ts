import { BASE_DISHES, FRANCHISE_CITIES, INGREDIENTS, INGREDIENT_LIST, RELICS, TRAITS } from './data';
import type {
  BaseDishId,
  FranchiseCityId,
  IngredientId,
  MutationMatrix,
  MutationStep,
  ReactionVfx,
  Recipe,
  TraitId,
} from './types';

export function getMaxMixSteps(tier: number, hasAutoMixerAdjacent = false): number {
  if (tier >= 3 || hasAutoMixerAdjacent) return 6;
  if (tier === 2) return 4;
  return 2;
}

export function getMutationDiscoveryKey(fromTrait: TraitId, ingredientId: IngredientId, toTrait: TraitId): string {
  return `${fromTrait}+${ingredientId}->${toTrait}`;
}

export interface RecipeEvaluation {
  baseDishId: BaseDishId;
  ingredients: IngredientId[];
  traits: TraitId[];
  mutationsTriggered: MutationStep[];
  priceMultiplier: number;
  unitPrice: number;
  ingredientCost: number;
  cookTimeSec: number;
  reactionVfx: ReactionVfx;
  tipBonus: number;
  repBonus: number;
  eatSpeedMult: number;
  pullPassersby: number;
  drinkUpsellChance: number;
  drinkUpsellMult: number;
  discoveryKeys: string[];
}

export function getGlobalMutationBonus(
  unlockedCities: FranchiseCityId[],
  relicIds: string[] = [],
): number {
  let mult = 1.0;
  for (const cityId of unlockedCities) {
    mult *= FRANCHISE_CITIES[cityId].mutationMult;
  }
  for (const rid of relicIds) {
    const relic = RELICS.find((r) => r.id === rid);
    if (relic && relic.mutationMult > 0) {
      mult *= 1 + relic.mutationMult;
    }
  }
  return mult;
}

export function evaluateRecipe(
  baseDishId: BaseDishId,
  ingredientIds: IngredientId[],
  matrix: MutationMatrix,
  mutationGlobalMult = 1.0,
): RecipeEvaluation {
  const dish = BASE_DISHES[baseDishId];
  const traits: TraitId[] = [dish.starterTrait];
  const mutationsTriggered: MutationStep[] = [];
  const discoveryKeys: string[] = [];
  let ingredientCost = dish.baseCost;

  ingredientIds.forEach((ingId, stepIndex) => {
    const ing = INGREDIENTS[ingId];
    if (!ing) return;
    ingredientCost += ing.cost;

    const rules = matrix[ingId] ?? ing.mutations;
    let mutated = false;

    for (const rule of rules) {
      const idx = traits.indexOf(rule.fromTrait);
      if (idx !== -1) {
        traits[idx] = rule.toTrait;
        const key = getMutationDiscoveryKey(rule.fromTrait, ingId, rule.toTrait);
        mutationsTriggered.push({
          stepIndex,
          ingredientId: ingId,
          fromTrait: rule.fromTrait,
          toTrait: rule.toTrait,
          discoveryKey: key,
        });
        discoveryKeys.push(key);
        mutated = true;
        break; // Each step triggers at most 1 primary mutation for crisp order sensitivity
      }
    }

    if (!mutated && !traits.includes(ing.baseTrait)) {
      traits.push(ing.baseTrait);
    }
  });

  // Deduplicate traits preserving order
  const uniqueTraits: TraitId[] = [];
  for (const t of traits) {
    if (!uniqueTraits.includes(t)) uniqueTraits.push(t);
  }

  let priceMultiplier = 1.0;
  let tipBonus = 0;
  let repBonus = 0;
  let eatSpeedMult = 1.0;
  let pullPassersby = 0;
  let drinkUpsellChance = 0;
  let drinkUpsellMult = 0;
  let reactionVfx: ReactionVfx = null;
  let bestVfxWeight = 0;

  for (const traitId of uniqueTraits) {
    const def = TRAITS[traitId];
    if (!def) continue;
    priceMultiplier *= def.multiplier;
    tipBonus += def.tipBonus;
    repBonus += def.repBonus;
    eatSpeedMult = Math.max(eatSpeedMult, def.eatSpeedMult);
    pullPassersby = Math.min(3, pullPassersby + def.pullPassersby);
    drinkUpsellChance = Math.max(drinkUpsellChance, def.drinkUpsellChance);
    drinkUpsellMult = Math.max(drinkUpsellMult, def.drinkUpsellMult);

    if (def.reactionVfx) {
      const weight = def.multiplier;
      if (weight > bestVfxWeight) {
        bestVfxWeight = weight;
        reactionVfx = def.reactionVfx;
      }
    }
  }

  // Reward chaining multiple mutations in order
  const chainBonus = 1 + mutationsTriggered.length * 0.1;
  const effectiveMultiplier = priceMultiplier * chainBonus * (mutationsTriggered.length > 0 ? mutationGlobalMult : 1);
  const unitPrice = Math.max(dish.basePrice, Math.round(dish.basePrice * effectiveMultiplier));
  const cookTimeSec = Math.max(2.0, +(dish.cookTimeSec / Math.max(1, Math.min(1.5, eatSpeedMult * 0.6 + 0.4))).toFixed(2));

  return {
    baseDishId,
    ingredients: [...ingredientIds],
    traits: uniqueTraits,
    mutationsTriggered,
    priceMultiplier: +effectiveMultiplier.toFixed(2),
    unitPrice,
    ingredientCost,
    cookTimeSec,
    reactionVfx,
    tipBonus: +tipBonus.toFixed(2),
    repBonus: +repBonus.toFixed(2),
    eatSpeedMult,
    pullPassersby,
    drinkUpsellChance,
    drinkUpsellMult,
    discoveryKeys,
  };
}

export function createRecipeFromEvaluation(
  name: string,
  ev: RecipeEvaluation,
  now: number,
  id?: string,
): Recipe {
  const cleanName = name.trim() || `${BASE_DISHES[ev.baseDishId].name} Special`;
  return {
    id: id ?? `rec_${now}_${Math.floor(Math.random() * 10000)}`,
    name: cleanName,
    baseDishId: ev.baseDishId,
    ingredients: ev.ingredients,
    traits: ev.traits,
    mutationsTriggered: ev.mutationsTriggered,
    priceMultiplier: ev.priceMultiplier,
    unitPrice: ev.unitPrice,
    ingredientCost: ev.ingredientCost,
    cookTimeSec: ev.cookTimeSec,
    reactionVfx: ev.reactionVfx,
    tipBonus: ev.tipBonus,
    repBonus: ev.repBonus,
    eatSpeedMult: ev.eatSpeedMult,
    pullPassersby: ev.pullPassersby,
    drinkUpsellChance: ev.drinkUpsellChance,
    drinkUpsellMult: ev.drinkUpsellMult,
    createdAt: now,
  };
}

export interface MysteryGraphEdge {
  discoveryKey: string;
  fromTrait: TraitId;
  ingredientId: IngredientId;
  toTrait: TraitId;
  discovered: boolean;
}

export function getMysteryGraph(discoveredKeys: string[], matrix: MutationMatrix): {
  edges: MysteryGraphEdge[];
  totalCount: number;
  discoveredCount: number;
} {
  const set = new Set(discoveredKeys);
  const edges: MysteryGraphEdge[] = [];
  for (const ing of INGREDIENT_LIST) {
    const rules = matrix[ing.id] ?? ing.mutations;
    for (const r of rules) {
      const key = getMutationDiscoveryKey(r.fromTrait, ing.id, r.toTrait);
      edges.push({
        discoveryKey: key,
        fromTrait: r.fromTrait,
        ingredientId: ing.id,
        toTrait: r.toTrait,
        discovered: set.has(key),
      });
    }
  }
  return {
    edges,
    totalCount: edges.length,
    discoveredCount: edges.filter((e) => e.discovered).length,
  };
}
