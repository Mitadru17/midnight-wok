import { evaluateAlleySynergies } from './adjacency';
import {
  BASE_DISHES,
  FRANCHISE_CITIES,
  INGREDIENT_LIST,
  MAX_OFFLINE_SEC,
  RELICS,
  SLOT_ITEMS,
  STAFF_COSTS,
  VAN_MAX_INTERVAL_SEC,
  VAN_MIN_INTERVAL_SEC,
  VAN_PARK_DURATION_SEC,
  AFK_RECEIPT_THRESHOLD_MS,
} from './data';
import type {
  AfkReceipt,
  AlleyRateSummary,
  GameState,
  MidnightVanState,
  Recipe,
  VanOffer,
} from './types';

export function getWokHeatChargeSeconds(stoveLevel: number, relicIds: string[] = []): number {
  const base = Math.max(35, 90 - stoveLevel * 8);
  let rateMult = 1.0;
  for (const rid of relicIds) {
    const relic = RELICS.find((r) => r.id === rid);
    if (relic && relic.heatRateMult > 0) rateMult += relic.heatRateMult;
  }
  return Math.max(20, +(base / rateMult).toFixed(2));
}

export function getMaxWokHeat(wokHeatCapLevel: number): number {
  return Math.min(8, 5 + Math.max(0, wokHeatCapLevel));
}

export function getStaffHireCost(kind: keyof typeof STAFF_COSTS, currentCount: number): number {
  const def = STAFF_COSTS[kind];
  return Math.round(def.base * Math.pow(def.growth, currentCount));
}

export function getSlotUpgradeCost(itemType: keyof typeof SLOT_ITEMS, currentLevel: number): number {
  return Math.round(SLOT_ITEMS[itemType].upgradeBaseCost * Math.pow(1.62, Math.max(0, currentLevel - 1)));
}

export function getStoveUpgradeCost(stoveLevel: number): number {
  return Math.round(140 * Math.pow(1.68, stoveLevel));
}

export function getHeatCapUpgradeCost(wokHeatCapLevel: number): number {
  return Math.round(280 * Math.pow(2.1, wokHeatCapLevel));
}

export function getGlobalCityTrafficMult(state: GameState): number {
  let mult = 1.0;
  for (const cid of state.unlockedCities) {
    mult *= FRANCHISE_CITIES[cid].trafficMult;
  }
  return mult;
}

export function getGlobalViralDurationMult(state: GameState): number {
  let mult = 1.0;
  for (const cid of state.unlockedCities) {
    mult *= FRANCHISE_CITIES[cid].viralDurationMult;
  }
  return mult;
}

export function getGlobalRelicCashMult(relicIds: string[]): number {
  let mult = 1.0;
  for (const rid of relicIds) {
    const r = RELICS.find((x) => x.id === rid);
    if (r && r.cashMult > 0) mult += r.cashMult;
  }
  return mult;
}

export function buildRecipesMap(recipes: Recipe[]): Record<string, Recipe> {
  const map: Record<string, Recipe> = {};
  for (const r of recipes) map[r.id] = r;
  return map;
}

export function buildMidnightVanStock(state: GameState): VanOffer[] {
  const stock: VanOffer[] = [];
  for (const ing of INGREDIENT_LIST) {
    if (ing.tier === 'black_market' || ing.tier === 'rare') {
      const alreadyOwned = state.unlockedIngredients.includes(ing.id);
      if (!alreadyOwned && (ing.tier === 'black_market' || stock.length < 4)) {
        stock.push({
          id: `van_ing_${ing.id}`,
          kind: 'ingredient_unlock',
          refId: ing.id,
          cost: ing.tier === 'black_market' ? Math.round(ing.unlockCost * 0.85) : ing.unlockCost,
          purchased: false,
        });
      }
    }
  }
  for (const relic of RELICS) {
    if (!state.upgrades.relics.includes(relic.id)) {
      stock.push({
        id: `van_relic_${relic.id}`,
        kind: 'relic',
        refId: relic.id,
        cost: relic.cost,
        purchased: false,
      });
    }
  }
  return stock;
}

export function computeAlleyRates(state: GameState, now: number): AlleyRateSummary {
  const recipesById = buildRecipesMap(state.recipes);
  const { slotBonuses, synergyLinks } = evaluateAlleySynergies(state.slots, recipesById);

  const viralActive = now < state.viralQueueEndsAt;
  const viralRemainingSec = viralActive ? Math.max(0, (state.viralQueueEndsAt - now) / 1000) : 0;

  const prepSpeedMult = 1 + state.staff.prepCooks * 0.18;
  const chefPriceMult = 1 + state.staff.wokChefs * 0.25;
  const courierBonusMult = 1 + state.staff.scooterCouriers * 0.30;
  const cityTrafficMult = getGlobalCityTrafficMult(state);
  const relicCashMult = getGlobalRelicCashMult(state.upgrades.relics);

  const viralTrafficMult = viralActive ? 3.0 : 1.0;
  const viralTipBonus = viralActive ? 0.5 : 0.0;

  let cashPerSec = 0;
  let bowlsPerSec = 0;
  let repPerSec = 0;
  let drinkUpsellPerSec = 0;
  let scooterPerSec = 0;
  let totalIngredientCostPerSec = 0;
  let activeCookingStalls = 0;

  for (const slot of state.slots) {
    if (!slot.itemType) continue;
    const itemDef = SLOT_ITEMS[slot.itemType];
    if (itemDef.kind !== 'cooking') continue;

    activeCookingStalls++;
    const bonus = slotBonuses[slot.index];
    const recipe = slot.assignedRecipeId ? recipesById[slot.assignedRecipeId] : undefined;
    const fallbackDish = itemDef.defaultDishId ? BASE_DISHES[itemDef.defaultDishId] : BASE_DISHES.street_ramen;

    const basePrice = recipe ? recipe.unitPrice : fallbackDish.basePrice;
    const rawCookTime = recipe ? recipe.cookTimeSec : fallbackDish.cookTimeSec;
    const rawCost = recipe ? recipe.ingredientCost : fallbackDish.baseCost;
    const tipBonus = (recipe ? recipe.tipBonus : 0) + viralTipBonus;
    const repBonus = recipe ? recipe.repBonus : 0;
    const eatSpeedMult = recipe ? recipe.eatSpeedMult : 1;
    const pullPassersby = recipe ? recipe.pullPassersby : 0;
    const drinkChance = recipe ? recipe.drinkUpsellChance : 0;
    const drinkTraitMult = recipe ? recipe.drinkUpsellMult : 0;

    const levelMult = 1 + (slot.level - 1) * 0.28;
    const speedFactor =
      itemDef.throughputMult *
      (1 + (slot.level - 1) * 0.14) *
      prepSpeedMult *
      (1 + bonus.footTrafficBonus + bonus.queuePatienceBonus * 0.25) *
      (1 + Math.min(0.6, pullPassersby * 0.18)) *
      (0.75 + eatSpeedMult * 0.25) *
      cityTrafficMult *
      viralTrafficMult;

    const stallBowlsPerSec = speedFactor / Math.max(1.5, rawCookTime);
    const effectiveCost = rawCost * (1 - bonus.ingredientCostReduction);
    const grossBowlValue = basePrice * levelMult * chefPriceMult * relicCashMult * (1 + tipBonus * 0.55);

    const stallCashPerSec = stallBowlsPerSec * Math.max(1, grossBowlValue - effectiveCost * 0.25);
    cashPerSec += stallCashPerSec;
    bowlsPerSec += stallBowlsPerSec;
    totalIngredientCostPerSec += stallBowlsPerSec * effectiveCost * 0.25;
    repPerSec += stallBowlsPerSec * (0.45 + repBonus * 0.8) * (viralActive ? 1.5 : 1.0);

    // Adjacent Drink Bar upsell
    if (bonus.drinkUpsellBonus > 0 || drinkChance > 0) {
      const upsellValue = 7.5 * (1 + drinkTraitMult) * (1 + bonus.drinkUpsellBonus);
      const effectiveChance = bonus.drinkUpsellBonus > 0 ? Math.max(0.45, drinkChance) : drinkChance * 0.35;
      drinkUpsellPerSec += stallBowlsPerSec * effectiveChance * upsellValue * relicCashMult;
    }

    // Scooter Dispatch Pad every 25s -> 1.5x order value
    if (bonus.scooterDispatchActive) {
      const dispatchValue = grossBowlValue * bonus.scooterDispatchMult * courierBonusMult;
      scooterPerSec += dispatchValue / 25;
    }
  }

  cashPerSec += drinkUpsellPerSec + scooterPerSec;

  return {
    cashPerSec: +cashPerSec.toFixed(2),
    bowlsPerSec: +bowlsPerSec.toFixed(3),
    repPerSec: +repPerSec.toFixed(3),
    drinkUpsellPerSec: +drinkUpsellPerSec.toFixed(2),
    scooterPerSec: +scooterPerSec.toFixed(2),
    totalIngredientCostPerSec: +totalIngredientCostPerSec.toFixed(2),
    viralActive,
    viralRemainingSec,
    activeCookingStalls,
    synergyLinks,
    slotBonuses,
  };
}

export function advanceMidnightVan(van: MidnightVanState, state: GameState, now: number): {
  midnightVan: MidnightVanState;
  arrivedDuringStep: boolean;
} {
  let arrivedDuringStep = false;
  let next = van;

  // deterministic pseudo-random next interval using lastTickAt + cash
  const intervalOffset = ((Math.floor(now / 1000) + Math.floor(state.streetRep)) % 121);
  const nextIntervalSec = VAN_MIN_INTERVAL_SEC + intervalOffset; // 6–8 min
  const clampedIntervalSec = Math.min(VAN_MAX_INTERVAL_SEC, Math.max(VAN_MIN_INTERVAL_SEC, nextIntervalSec));

  if (next.isParked && now >= next.departsAt) {
    next = {
      ...next,
      isParked: false,
      nextArrivalAt: now + clampedIntervalSec * 1000,
    };
  } else if (!next.isParked && now >= next.nextArrivalAt) {
    arrivedDuringStep = true;
    next = {
      isParked: true,
      nextArrivalAt: now + clampedIntervalSec * 1000,
      departsAt: now + VAN_PARK_DURATION_SEC * 1000,
      stock: buildMidnightVanStock(state),
    };
  }

  return { midnightVan: next, arrivedDuringStep };
}

export function advanceWokHeat(
  state: GameState,
  elapsedSec: number,
): { wokHeat: number; wokHeatProgressSec: number; gained: number } {
  const maxHeat = getMaxWokHeat(state.upgrades.wokHeatCapLevel);
  const chargeSec = getWokHeatChargeSeconds(state.upgrades.stoveLevel, state.upgrades.relics);
  if (state.wokHeat >= maxHeat) {
    return { wokHeat: maxHeat, wokHeatProgressSec: 0, gained: 0 };
  }

  let totalSec = state.wokHeatProgressSec + elapsedSec;
  let gained = 0;
  let heat = state.wokHeat;

  while (totalSec >= chargeSec && heat < maxHeat) {
    totalSec -= chargeSec;
    heat += 1;
    gained += 1;
  }
  if (heat >= maxHeat) totalSec = 0;

  return { wokHeat: heat, wokHeatProgressSec: +totalSec.toFixed(3), gained };
}

export interface AdvanceResult {
  nextState: GameState;
  deltaCash: number;
  deltaBowls: number;
  deltaRep: number;
  deltaWokHeat: number;
  vipArrived: boolean;
  vanArrived: boolean;
  cappedHours: boolean;
}

export function advanceSimulation(state: GameState, now: number): AdvanceResult {
  const rawElapsedSec = Math.max(0, (now - state.lastTickAt) / 1000);
  if (rawElapsedSec <= 0.001) {
    return {
      nextState: state,
      deltaCash: 0,
      deltaBowls: 0,
      deltaRep: 0,
      deltaWokHeat: 0,
      vipArrived: false,
      vanArrived: false,
      cappedHours: false,
    };
  }

  const cappedHours = rawElapsedSec > MAX_OFFLINE_SEC;
  const elapsedSec = Math.min(rawElapsedSec, MAX_OFFLINE_SEC);

  const rates = computeAlleyRates(state, state.lastTickAt);
  // If viral queue overlaps partway through elapsed period, approximate exact split
  let effectiveElapsedForViral = 0;
  let effectiveElapsedNormal = elapsedSec;
  if (state.viralQueueEndsAt > state.lastTickAt) {
    effectiveElapsedForViral = Math.min(elapsedSec, (state.viralQueueEndsAt - state.lastTickAt) / 1000);
    effectiveElapsedNormal = Math.max(0, elapsedSec - effectiveElapsedForViral);
  }

  const normalRates =
    effectiveElapsedForViral > 0 && rates.viralActive
      ? computeAlleyRates({ ...state, viralQueueEndsAt: 0 }, state.lastTickAt)
      : rates;

  const deltaCash =
    effectiveElapsedForViral * rates.cashPerSec + effectiveElapsedNormal * normalRates.cashPerSec;
  const deltaBowls =
    effectiveElapsedForViral * rates.bowlsPerSec + effectiveElapsedNormal * normalRates.bowlsPerSec;
  const deltaRep =
    effectiveElapsedForViral * rates.repPerSec + effectiveElapsedNormal * normalRates.repPerSec;

  const heatRes = advanceWokHeat(state, elapsedSec);

  const newRep = state.streetRep + deltaRep;
  let vipPending = state.vipPending;
  let nextVipMilestoneRep = state.nextVipMilestoneRep;
  let vipArrived = false;
  if (newRep >= nextVipMilestoneRep) {
    vipPending = true;
    vipArrived = true;
    nextVipMilestoneRep = Math.max(nextVipMilestoneRep + 120, Math.round(nextVipMilestoneRep * 1.55));
  }

  const vanRes = advanceMidnightVan(state.midnightVan, state, now);

  const nextState: GameState = {
    ...state,
    lastTickAt: now,
    cash: +(state.cash + deltaCash).toFixed(2),
    lifetimeCash: +(state.lifetimeCash + deltaCash).toFixed(2),
    streetRep: +newRep.toFixed(2),
    bowlsServed: +(state.bowlsServed + deltaBowls).toFixed(2),
    wokHeat: heatRes.wokHeat,
    wokHeatProgressSec: heatRes.wokHeatProgressSec,
    vipPending,
    nextVipMilestoneRep,
    midnightVan: vanRes.midnightVan,
  };

  return {
    nextState,
    deltaCash,
    deltaBowls,
    deltaRep,
    deltaWokHeat: heatRes.gained,
    vipArrived,
    vanArrived: vanRes.arrivedDuringStep,
    cappedHours,
  };
}

export function computeAfkReceipt(state: GameState, now: number): {
  nextState: GameState;
  receipt: AfkReceipt | null;
} {
  const awayMs = Math.max(0, now - state.lastActiveAt);
  if (awayMs < AFK_RECEIPT_THRESHOLD_MS) {
    return { nextState: state, receipt: null };
  }

  const baseState = { ...state, lastTickAt: Math.min(state.lastTickAt, state.lastActiveAt) };
  const adv = advanceSimulation(baseState, now);

  const receipt: AfkReceipt = {
    elapsedSec: Math.min(MAX_OFFLINE_SEC, awayMs / 1000),
    cappedHours: awayMs / 1000 > MAX_OFFLINE_SEC,
    bowlsServed: Math.max(1, Math.floor(adv.deltaBowls)),
    cashEarned: Math.round(adv.deltaCash),
    repGained: +adv.deltaRep.toFixed(1),
    wokHeatGained: adv.deltaWokHeat,
    vipArrived: adv.vipArrived || adv.nextState.vipPending,
    midnightVanArrived: adv.vanArrived || adv.nextState.midnightVan.isParked,
    fromTimestamp: state.lastActiveAt,
    toTimestamp: now,
  };

  // Hold earnings inside pendingReceipt until user clicks "Tear & Collect"
  // (keep Wok Heat & Van/VIP state updated, revert cash until collected to make tearing feel rewarding!)
  const nextState: GameState = {
    ...state,
    lastTickAt: now,
    lastActiveAt: now,
    wokHeat: adv.nextState.wokHeat,
    wokHeatProgressSec: adv.nextState.wokHeatProgressSec,
    vipPending: adv.nextState.vipPending,
    nextVipMilestoneRep: adv.nextState.nextVipMilestoneRep,
    midnightVan: adv.nextState.midnightVan,
    pendingReceipt: receipt,
  };

  return { nextState, receipt };
}
