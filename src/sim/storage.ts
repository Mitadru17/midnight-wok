import {
  STARTER_UNLOCKED_INGREDIENTS,
  SLOT_POSITIONS,
  VAN_MIN_INTERVAL_SEC,
} from './data';
import { buildMidnightVanStock } from './economy';
import { buildMutationMatrix } from './rng';
import { createRecipeFromEvaluation, evaluateRecipe } from './spiceLab';
import { createIdleVipRush } from './vipRush';
import type { AlleySlotState, GameState } from './types';

export const STORAGE_KEY = 'midnight_wok_save_v1';
export const SAVE_VERSION = 1;

export function createInitialSlots(): AlleySlotState[] {
  return SLOT_POSITIONS.map((_, index) => ({
    index,
    itemType: index === 0 ? 'noodle_stall' : null,
    level: 1,
    assignedRecipeId: index === 0 ? 'rec_starter_ramen' : null,
    lastScooterDispatchAt: 0,
  }));
}

export function createInitialState(options?: {
  now?: number;
  seededMatrix?: boolean;
  seed?: number;
}): GameState {
  const now = options?.now ?? Date.now();
  const matrixSeed = options?.seededMatrix ? (options.seed ?? 20261224) : null;
  const matrix = buildMutationMatrix(matrixSeed);

  const starterEv = evaluateRecipe('street_ramen', [], matrix, 1.0);
  const starterRecipe = createRecipeFromEvaluation(
    'Rainy Tonkotsu Classic',
    starterEv,
    now,
    'rec_starter_ramen',
  );

  const state: GameState = {
    version: SAVE_VERSION,
    createdAt: now,
    lastTickAt: now,
    lastActiveAt: now,
    lastSavedAt: now,

    matrixSeed,

    cash: 120,
    lifetimeCash: 120,
    streetRep: 0,
    nextVipMilestoneRep: 85,
    bowlsServed: 0,
    tier: 1,

    wokHeat: 2, // Start with 2 charges so player can try VIP Rush right away if curious
    wokHeatProgressSec: 0,

    cityId: 'tokyo',
    unlockedCities: ['tokyo'],
    franchiseCount: 0,

    unlockedIngredients: [...STARTER_UNLOCKED_INGREDIENTS],
    recipes: [starterRecipe],
    discoveredMutations: [],

    slots: createInitialSlots(),
    staff: {
      prepCooks: 0,
      wokChefs: 0,
      scooterCouriers: 0,
    },
    upgrades: {
      stoveLevel: 0,
      wokHeatCapLevel: 0,
      relics: [],
    },

    viralQueueEndsAt: 0,
    vipPending: false,
    vipRush: createIdleVipRush(),
    midnightVan: {
      isParked: false,
      nextArrivalAt: now + VAN_MIN_INTERVAL_SEC * 1000,
      departsAt: 0,
      stock: [],
    },

    qualityTier: 'high',
    steamStripMode: false,
    cameraPreset: 'play',
    controlMode: 'auto',
    audio: {
      masterVolume: 0.7,
      rainVolume: 0.55,
      sfxVolume: 0.75,
      muted: false,
    },
    pendingReceipt: null,
  };

  state.midnightVan.stock = buildMidnightVanStock(state);
  return state;
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

export function parseAndValidateState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.cash !== 'number' || Number.isNaN(parsed.cash)) return null;
    if (!Array.isArray(parsed.slots) || parsed.slots.length !== 12) return null;
    if (!Array.isArray(parsed.recipes)) return null;

    const fallback = createInitialState({ now: Date.now() });
    return {
      ...fallback,
      ...parsed,
      version: SAVE_VERSION,
      staff: { ...fallback.staff, ...(parsed.staff ?? {}) },
      upgrades: { ...fallback.upgrades, ...(parsed.upgrades ?? {}) },
      audio: { ...fallback.audio, ...(parsed.audio ?? {}) },
      vipRush: { ...createIdleVipRush(), ...(parsed.vipRush ?? {}), paused: parsed.vipRush?.active ? true : false },
      midnightVan: { ...fallback.midnightVan, ...(parsed.midnightVan ?? {}) },
    };
  } catch {
    return null;
  }
}

export function saveToLocalStorage(state: GameState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const payload = { ...state, lastSavedAt: Date.now() };
    window.localStorage.setItem(STORAGE_KEY, serializeState(payload));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadFromLocalStorage(): GameState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseAndValidateState(raw);
  } catch {
    return null;
  }
}
