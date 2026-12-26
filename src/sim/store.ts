import { create } from 'zustand';
import {
  FRANCHISE_CITIES,
  FRANCHISE_CITY_ORDER,
  getUnlockedSlotCount,
  INGREDIENTS,
  RELICS,
  SLOT_ITEMS,
  STAFF_COSTS,
  TIER_UNLOCK_COSTS,
  VAN_PARK_DURATION_SEC,
} from './data';
import {
  advanceSimulation,
  buildMidnightVanStock,
  computeAlleyRates,
  computeAfkReceipt,
  getHeatCapUpgradeCost,
  getSlotUpgradeCost,
  getStaffHireCost,
  getStoveUpgradeCost,
} from './economy';
import { buildMutationMatrix } from './rng';
import {
  createRecipeFromEvaluation,
  evaluateRecipe,
  getGlobalMutationBonus,
  getMaxMixSteps,
} from './spiceLab';
import {
  createInitialState,
  loadFromLocalStorage,
  parseAndValidateState,
  saveToLocalStorage,
  serializeState,
} from './storage';
import {
  applyVipGarnish,
  beginResumeVipRush,
  completeVipRush,
  pauseVipRush,
  startVipRush,
  tickVipRush,
  triggerWokToss,
} from './vipRush';
import { soundEngine } from '../audio/soundEngine';
import { playerInput } from './playerInput';
import type {
  AudioSettings,
  BaseDishId,
  CameraPreset,
  ControlMode,
  DrawerTab,
  FranchiseCityId,
  GameState,
  IngredientId,
  ProximityPromptTarget,
  QualityTier,
  SlotItemType,
} from './types';

export interface GameStore extends GameState {
  // Transient UI state (not persisted)
  activeDrawer: DrawerTab;
  selectedSlotIndex: number | null;
  buildMode: boolean;
  vipHeatingHeld: boolean;
  hudHiddenForCapture: boolean;
  lastToast: { id: number; message: string; accent: string } | null;
  activePrompt: ProximityPromptTarget | null;
  shiftLock: boolean;
  mobileMenuOpen: boolean;

  // Derived helpers
  getRates: () => ReturnType<typeof computeAlleyRates>;
  getMutationMatrix: () => ReturnType<typeof buildMutationMatrix>;

  // Core Loop
  tick: (now?: number) => void;
  tickVip: (dtSec: number) => void;
  handleVisibilityChange: (hidden: boolean, now?: number) => void;
  persist: () => void;

  // UI Actions
  setActiveDrawer: (tab: DrawerTab) => void;
  setSelectedSlotIndex: (index: number | null) => void;
  setBuildMode: (enabled: boolean) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setControlMode: (mode: ControlMode) => void;
  setActivePrompt: (prompt: ProximityPromptTarget | null) => void;
  setShiftLock: (enabled: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  triggerActivePrompt: (secondary?: boolean) => void;
  setQualityTier: (tier: QualityTier) => void;
  toggleSteamStripMode: (force?: boolean) => void;
  setAudioSettings: (patch: Partial<AudioSettings>) => void;
  pushToast: (message: string, accent?: string) => void;
  setHudHiddenForCapture: (hidden: boolean) => void;

  // Gameplay Actions
  manualClickCook: (slotIndex?: number) => void;
  collectAfkReceipt: () => void;
  craftAndSaveRecipe: (
    baseDishId: BaseDishId,
    ingredientIds: IngredientId[],
    name: string,
    assignToSlot?: number | 'all',
  ) => { ok: boolean; recipeId?: string; message: string };
  assignRecipeToSlot: (slotIndex: number, recipeId: string) => void;
  deleteRecipe: (recipeId: string) => void;
  unlockIngredient: (ingredientId: IngredientId) => boolean;

  buildOnSlot: (slotIndex: number, itemType: SlotItemType) => boolean;
  upgradeSlot: (slotIndex: number) => boolean;
  clearSlot: (slotIndex: number) => void;

  hireStaff: (kind: keyof typeof STAFF_COSTS) => boolean;
  upgradeStove: () => boolean;
  upgradeWokHeatCap: () => boolean;
  unlockNextTier: () => boolean;

  buyVanOffer: (offerId: string) => boolean;
  franchiseToCity: (cityId: FranchiseCityId) => boolean;

  // VIP Rush
  launchVipRush: (forceFree?: boolean) => boolean;
  setVipHeatingHeld: (held: boolean) => void;
  pressVipToss: () => boolean;
  pressVipGarnish: (ingredientId: IngredientId) => boolean;
  finishVipRushNow: () => void;

  // Save/Import/New/Reset & Fast-Test Helpers
  exportSaveJson: () => string;
  importSaveJson: (raw: string) => boolean;
  newSave: (options?: { seededMatrix?: boolean; seed?: number }) => void;
  devGrantTestBundle: () => void;
  devSimulateAfkSeconds: (seconds: number) => void;
  devSummonMidnightVan: () => void;
  devSummonVipCritic: () => void;
  devUnlockTier4: () => void;
  devLoadShowcaseAlley: () => void;
}

function hydrateInitialState(): GameState {
  const loaded = loadFromLocalStorage();
  if (!loaded) {
    return createInitialState({ now: Date.now() });
  }
  const now = Date.now();
  const { nextState } = computeAfkReceipt(loaded, now);
  return {
    ...nextState,
    lastTickAt: now,
    lastActiveAt: now,
  };
}

let toastCounter = 1;

export const useGameStore = create<GameStore>((set, get) => ({
  ...hydrateInitialState(),
  activeDrawer: null,
  selectedSlotIndex: 0,
  buildMode: false,
  vipHeatingHeld: false,
  hudHiddenForCapture: false,
  lastToast: null,
  activePrompt: null,
  shiftLock: false,
  mobileMenuOpen: false,

  getRates: () => computeAlleyRates(get(), Date.now()),
  getMutationMatrix: () => buildMutationMatrix(get().matrixSeed),

  pushToast: (message, accent = '#ff9f43') => {
    toastCounter += 1;
    set({ lastToast: { id: toastCounter, message, accent } });
  },

  setHudHiddenForCapture: (hidden) => set({ hudHiddenForCapture: hidden }),

  tick: (now = Date.now()) => {
    const state = get();
    // Avoid overwriting pending receipt cash if uncollected, just keep clock warm
    if (state.pendingReceipt) {
      set({ lastTickAt: now, lastActiveAt: now });
      return;
    }
    const adv = advanceSimulation(state, now);
    if (adv.nextState !== state) {
      set({
        ...adv.nextState,
        lastActiveAt: now,
      });
      if (adv.vipArrived) {
        get().pushToast('VIP Critic spotted near the alley entrance!', '#c084fc');
      }
      if (adv.vanArrived) {
        get().pushToast('Midnight Supplier Van has arrived at the alley mouth!', '#ff9f43');
      }
    }
  },

  tickVip: (dtSec) => {
    const state = get();
    if (!state.vipRush.active) return;
    const { rush, finished } = tickVipRush(state.vipRush, dtSec, state.vipHeatingHeld);
    if (finished) {
      const done = completeVipRush({ ...state, vipRush: rush }, Date.now());
      set({ ...done.nextState, vipHeatingHeld: false });
      get().pushToast(
        `VIP Rush Grade ${done.result.grade}! +¥${done.result.cashPayout} & Viral Queue active!`,
        '#2ed573',
      );
      saveToLocalStorage(get());
    } else {
      set({ vipRush: rush });
    }
  },

  handleVisibilityChange: (hidden, now = Date.now()) => {
    const state = get();
    if (hidden) {
      const updated: Partial<GameStore> = {
        lastActiveAt: now,
        vipHeatingHeld: false,
      };
      if (state.vipRush.active) {
        updated.vipRush = pauseVipRush(state.vipRush);
      }
      set(updated);
      saveToLocalStorage(get());
      return;
    }

    // Returning from background tab
    if (state.vipRush.active && state.vipRush.paused) {
      set({
        vipRush: beginResumeVipRush(state.vipRush),
        lastActiveAt: now,
        lastTickAt: now,
      });
      return;
    }

    const { nextState, receipt } = computeAfkReceipt(state, now);
    if (receipt) {
      set({ ...nextState });
      saveToLocalStorage(get());
    } else {
      set({ lastActiveAt: now, lastTickAt: now });
    }
  },

  persist: () => {
    saveToLocalStorage(get());
  },

  setActiveDrawer: (tab) =>
    set((s) => ({
      activeDrawer: s.activeDrawer === tab ? null : tab,
      buildMode: tab === 'alley_build' ? true : tab === null ? false : s.buildMode,
    })),

  setSelectedSlotIndex: (index) => set({ selectedSlotIndex: index }),
  setBuildMode: (enabled) => set({ buildMode: enabled }),
  setCameraPreset: (preset) => set({ cameraPreset: preset }),
  setControlMode: (mode) => {
    set({ controlMode: mode });
    saveToLocalStorage(get());
  },
  setActivePrompt: (prompt) => {
    const cur = get().activePrompt;
    if (cur?.id === prompt?.id && cur?.subtitle === prompt?.subtitle) return;
    set({ activePrompt: prompt });
  },
  setShiftLock: (enabled) => {
    playerInput.setShiftLock(enabled);
    set({ shiftLock: enabled });
  },
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
  triggerActivePrompt: (secondary = false) => {
    const state = get();
    const prompt = state.activePrompt;
    if (!prompt) return;
    soundEngine.unlock();
    if (prompt.kind === 'cook_stall') {
      const idx = prompt.slotIndex ?? 0;
      if (secondary) {
        set({ selectedSlotIndex: idx, activeDrawer: 'alley_build', buildMode: true });
      } else {
        state.manualClickCook(idx);
        playerInput.triggerCookAnim();
        soundEngine.playWokSizzle(0.95);
        get().pushToast('Fresh bowl served!', '#ffd089');
      }
      return;
    }
    if (prompt.kind === 'build_pad' || prompt.kind === 'manage_slot') {
      const idx = prompt.slotIndex ?? 0;
      set({ selectedSlotIndex: idx, activeDrawer: 'alley_build', buildMode: true });
      return;
    }
    if (prompt.kind === 'vip_critic') {
      soundEngine.playFlameWhoosh();
      state.launchVipRush();
      return;
    }
    if (prompt.kind === 'midnight_van') {
      set({ activeDrawer: 'midnight_van' });
    }
  },
  setQualityTier: (tier) => set({ qualityTier: tier }),
  toggleSteamStripMode: (force) =>
    set((s) => ({
      steamStripMode: typeof force === 'boolean' ? force : !s.steamStripMode,
      activeDrawer: (typeof force === 'boolean' ? force : !s.steamStripMode) ? null : s.activeDrawer,
    })),
  setAudioSettings: (patch) =>
    set((s) => ({
      audio: { ...s.audio, ...patch },
    })),

  manualClickCook: (slotIndex = 0) => {
    const state = get();
    const slot = state.slots[slotIndex];
    const recipe = slot?.assignedRecipeId
      ? state.recipes.find((r) => r.id === slot.assignedRecipeId)
      : state.recipes[0];
    const value = Math.max(4, Math.round((recipe?.unitPrice ?? 12) * 0.5));
    set({
      cash: +(state.cash + value).toFixed(2),
      lifetimeCash: +(state.lifetimeCash + value).toFixed(2),
      bowlsServed: state.bowlsServed + 1,
      streetRep: +(state.streetRep + 0.6).toFixed(2),
    });
  },

  collectAfkReceipt: () => {
    const state = get();
    const receipt = state.pendingReceipt;
    if (!receipt) return;
    set({
      cash: +(state.cash + receipt.cashEarned).toFixed(2),
      lifetimeCash: +(state.lifetimeCash + receipt.cashEarned).toFixed(2),
      streetRep: +(state.streetRep + receipt.repGained).toFixed(2),
      bowlsServed: state.bowlsServed + receipt.bowlsServed,
      pendingReceipt: null,
      lastTickAt: Date.now(),
      lastActiveAt: Date.now(),
    });
    get().pushToast(`Collected ¥${receipt.cashEarned} from AFK order ticket!`, '#2ed573');
    saveToLocalStorage(get());
  },

  craftAndSaveRecipe: (baseDishId, ingredientIds, name, assignToSlot) => {
    const state = get();
    const maxSteps = getMaxMixSteps(state.tier, false);
    if (ingredientIds.length > maxSteps) {
      return { ok: false, message: `Tier ${state.tier} supports up to ${maxSteps} mixing steps.` };
    }

    const matrix = buildMutationMatrix(state.matrixSeed);
    const globalMut = getGlobalMutationBonus(state.unlockedCities, state.upgrades.relics);
    const ev = evaluateRecipe(baseDishId, ingredientIds, matrix, globalMut);
    const now = Date.now();
    const recipe = createRecipeFromEvaluation(name, ev, now);

    const newDisc = new Set(state.discoveredMutations);
    let newlyFound = 0;
    for (const k of ev.discoveryKeys) {
      if (!newDisc.has(k)) {
        newDisc.add(k);
        newlyFound += 1;
      }
    }

    const nextSlots = state.slots.map((s) => {
      if (assignToSlot === 'all' && s.itemType && SLOT_ITEMS[s.itemType].kind === 'cooking') {
        return { ...s, assignedRecipeId: recipe.id };
      }
      if (typeof assignToSlot === 'number' && s.index === assignToSlot && s.itemType && SLOT_ITEMS[s.itemType].kind === 'cooking') {
        return { ...s, assignedRecipeId: recipe.id };
      }
      return s;
    });

    set({
      recipes: [recipe, ...state.recipes],
      discoveredMutations: Array.from(newDisc),
      slots: nextSlots,
      streetRep: +(state.streetRep + newlyFound * 8).toFixed(2),
    });
    get().pushToast(
      newlyFound > 0
        ? `Saved "${recipe.name}" — ${newlyFound} new mutation${newlyFound > 1 ? 's' : ''} logged!`
        : `Saved "${recipe.name}" (¥${recipe.unitPrice}/bowl)`,
      '#ff9f43',
    );
    saveToLocalStorage(get());
    return { ok: true, recipeId: recipe.id, message: `Saved ${recipe.name}` };
  },

  assignRecipeToSlot: (slotIndex, recipeId) => {
    const state = get();
    const recipe = state.recipes.find((r) => r.id === recipeId);
    if (!recipe) return;
    const nextSlots = state.slots.map((s) =>
      s.index === slotIndex ? { ...s, assignedRecipeId: recipeId } : s,
    );
    set({ slots: nextSlots });
    get().pushToast(`Assigned "${recipe.name}" to Slot #${slotIndex + 1}`, '#ff9f43');
    saveToLocalStorage(get());
  },

  deleteRecipe: (recipeId) => {
    const state = get();
    if (state.recipes.length <= 1) return;
    const fallback = state.recipes.find((r) => r.id !== recipeId);
    set({
      recipes: state.recipes.filter((r) => r.id !== recipeId),
      slots: state.slots.map((s) =>
        s.assignedRecipeId === recipeId ? { ...s, assignedRecipeId: fallback?.id ?? null } : s,
      ),
    });
  },

  unlockIngredient: (ingredientId) => {
    const state = get();
    if (state.unlockedIngredients.includes(ingredientId)) return true;
    const def = INGREDIENTS[ingredientId];
    if (!def || state.cash < def.unlockCost) return false;
    set({
      cash: +(state.cash - def.unlockCost).toFixed(2),
      unlockedIngredients: [...state.unlockedIngredients, ingredientId],
    });
    get().pushToast(`Unlocked ${def.name}!`, def.color);
    saveToLocalStorage(get());
    return true;
  },

  buildOnSlot: (slotIndex, itemType) => {
    const state = get();
    const unlockedCount = getUnlockedSlotCount(state.tier);
    if (slotIndex < 0 || slotIndex >= unlockedCount) return false;
    const def = SLOT_ITEMS[itemType];
    if (state.tier < def.unlockTier) return false;
    if (state.cash < def.buildCost) return false;

    const defaultRec =
      def.kind === 'cooking'
        ? state.recipes.find((r) => r.baseDishId === def.defaultDishId)?.id ?? state.recipes[0]?.id ?? null
        : null;

    const nextSlots = state.slots.map((s) =>
      s.index === slotIndex
        ? { ...s, itemType, level: 1, assignedRecipeId: defaultRec, lastScooterDispatchAt: Date.now() }
        : s,
    );
    set({
      cash: +(state.cash - def.buildCost).toFixed(2),
      slots: nextSlots,
      selectedSlotIndex: slotIndex,
    });
    get().pushToast(`Built ${def.name} on Slot #${slotIndex + 1}`, def.color);
    saveToLocalStorage(get());
    return true;
  },

  upgradeSlot: (slotIndex) => {
    const state = get();
    const slot = state.slots[slotIndex];
    if (!slot || !slot.itemType) return false;
    const cost = getSlotUpgradeCost(slot.itemType, slot.level);
    if (state.cash < cost) return false;
    const nextSlots = state.slots.map((s) =>
      s.index === slotIndex ? { ...s, level: s.level + 1 } : s,
    );
    set({
      cash: +(state.cash - cost).toFixed(2),
      slots: nextSlots,
    });
    get().pushToast(`Upgraded Slot #${slotIndex + 1} to Lv.${slot.level + 1}`, '#2ed573');
    saveToLocalStorage(get());
    return true;
  },

  clearSlot: (slotIndex) => {
    const state = get();
    const slot = state.slots[slotIndex];
    if (!slot || !slot.itemType || slotIndex === 0) return;
    const refund = Math.round(SLOT_ITEMS[slot.itemType].buildCost * 0.5);
    const nextSlots = state.slots.map((s) =>
      s.index === slotIndex ? { ...s, itemType: null, level: 1, assignedRecipeId: null } : s,
    );
    set({
      cash: +(state.cash + refund).toFixed(2),
      slots: nextSlots,
    });
    saveToLocalStorage(get());
  },

  hireStaff: (kind) => {
    const state = get();
    const cost = getStaffHireCost(kind, state.staff[kind]);
    if (state.cash < cost) return false;
    set({
      cash: +(state.cash - cost).toFixed(2),
      staff: { ...state.staff, [kind]: state.staff[kind] + 1 },
    });
    get().pushToast(`Hired ${STAFF_COSTS[kind].label}!`, '#2ed573');
    saveToLocalStorage(get());
    return true;
  },

  upgradeStove: () => {
    const state = get();
    const cost = getStoveUpgradeCost(state.upgrades.stoveLevel);
    if (state.cash < cost) return false;
    set({
      cash: +(state.cash - cost).toFixed(2),
      upgrades: { ...state.upgrades, stoveLevel: state.upgrades.stoveLevel + 1 },
    });
    get().pushToast('Stove burner upgraded — faster Wok Heat!', '#ff9f43');
    saveToLocalStorage(get());
    return true;
  },

  upgradeWokHeatCap: () => {
    const state = get();
    if (state.upgrades.wokHeatCapLevel >= 3) return false; // Cap 5 -> 8
    const cost = getHeatCapUpgradeCost(state.upgrades.wokHeatCapLevel);
    if (state.cash < cost) return false;
    set({
      cash: +(state.cash - cost).toFixed(2),
      upgrades: { ...state.upgrades, wokHeatCapLevel: state.upgrades.wokHeatCapLevel + 1 },
    });
    get().pushToast(`Max Wok Heat expanded to ${5 + state.upgrades.wokHeatCapLevel + 1}!`, '#ff4d4f');
    saveToLocalStorage(get());
    return true;
  },

  unlockNextTier: () => {
    const state = get();
    if (state.tier >= 4) return false;
    const nextTier = state.tier + 1;
    const req = TIER_UNLOCK_COSTS[nextTier];
    if (state.cash < req.cash || state.streetRep < req.rep) return false;
    set({
      cash: +(state.cash - req.cash).toFixed(2),
      tier: nextTier,
    });
    get().pushToast(`Unlocked Tier ${nextTier}: ${req.label}!`, '#facc15');
    saveToLocalStorage(get());
    return true;
  },

  buyVanOffer: (offerId) => {
    const state = get();
    if (!state.midnightVan.isParked) return false;
    const offer = state.midnightVan.stock.find((o) => o.id === offerId && !o.purchased);
    if (!offer || state.cash < offer.cost) return false;

    const nextStock = state.midnightVan.stock.map((o) =>
      o.id === offerId ? { ...o, purchased: true } : o,
    );
    if (offer.kind === 'ingredient_unlock') {
      const ingId = offer.refId as IngredientId;
      set({
        cash: +(state.cash - offer.cost).toFixed(2),
        unlockedIngredients: Array.from(new Set([...state.unlockedIngredients, ingId])),
        midnightVan: { ...state.midnightVan, stock: nextStock },
      });
      get().pushToast(`Black-market acquired: ${INGREDIENTS[ingId].name}!`, '#a78bfa');
    } else {
      const relic = RELICS.find((r) => r.id === offer.refId);
      set({
        cash: +(state.cash - offer.cost).toFixed(2),
        upgrades: {
          ...state.upgrades,
          relics: Array.from(new Set([...state.upgrades.relics, offer.refId])),
        },
        midnightVan: { ...state.midnightVan, stock: nextStock },
      });
      get().pushToast(`Relic acquired: ${relic?.name ?? offer.refId}!`, '#facc15');
    }
    saveToLocalStorage(get());
    return true;
  },

  franchiseToCity: (cityId) => {
    const state = get();
    if (state.tier < 4) return false;
    const def = FRANCHISE_CITIES[cityId];
    if (!def) return false;
    if (state.cityId === cityId && state.unlockedCities.includes(cityId)) return false;

    const nextCities = Array.from(new Set([...state.unlockedCities, cityId])) as FranchiseCityId[];
    const fresh = createInitialState({
      now: Date.now(),
      seededMatrix: state.matrixSeed !== null,
      seed: state.matrixSeed ?? undefined,
    });

    set({
      ...fresh,
      cityId,
      unlockedCities: nextCities,
      franchiseCount: state.franchiseCount + 1,
      discoveredMutations: state.discoveredMutations,
      recipes: state.recipes,
      unlockedIngredients: state.unlockedIngredients,
      upgrades: { ...fresh.upgrades, relics: state.upgrades.relics },
      cash: 250,
      lifetimeCash: state.lifetimeCash,
      qualityTier: state.qualityTier,
      audio: state.audio,
      activeDrawer: null,
    });
    const orderIdx = FRANCHISE_CITY_ORDER.indexOf(cityId);
    get().pushToast(
      `Franchised to ${def.name} (${orderIdx + 1}/4)! ${def.perkLabel}`,
      def.accentColor,
    );
    saveToLocalStorage(get());
    return true;
  },

  launchVipRush: (forceFree = false) => {
    const state = get();
    const res = startVipRush(state, Date.now(), { forceFree });
    if (!res.ok) {
      get().pushToast(res.reason ?? 'Cannot start VIP Rush.', '#ff4d4f');
      return false;
    }
    set({
      ...res.nextState,
      activeDrawer: null,
      buildMode: false,
      vipHeatingHeld: false,
    });
    get().pushToast('VIP Critic arrived! Keep heat in the Wok Hei zone!', '#c084fc');
    return true;
  },

  setVipHeatingHeld: (held) => set({ vipHeatingHeld: held }),

  pressVipToss: () => {
    const state = get();
    const res = triggerWokToss(state.vipRush, Date.now());
    set({ vipRush: res.rush });
    return res.hit;
  },

  pressVipGarnish: (ingredientId) => {
    const state = get();
    const res = applyVipGarnish(state.vipRush, ingredientId);
    if (res.matched) {
      set({ vipRush: res.rush });
    }
    return res.matched;
  },

  finishVipRushNow: () => {
    const state = get();
    if (!state.vipRush.active) return;
    const done = completeVipRush(state, Date.now());
    set({ ...done.nextState, vipHeatingHeld: false });
    get().pushToast(
      `VIP Rush Grade ${done.result.grade}! +¥${done.result.cashPayout} & Viral Queue active!`,
      '#2ed573',
    );
    saveToLocalStorage(get());
  },

  exportSaveJson: () => serializeState(get()),

  importSaveJson: (raw) => {
    const parsed = parseAndValidateState(raw);
    if (!parsed) return false;
    set({ ...parsed, activeDrawer: null });
    saveToLocalStorage(get());
    return true;
  },

  newSave: (options) => {
    const fresh = createInitialState({
      now: Date.now(),
      seededMatrix: options?.seededMatrix,
      seed: options?.seed,
    });
    set({
      ...fresh,
      activeDrawer: null,
      selectedSlotIndex: 0,
      buildMode: false,
      vipHeatingHeld: false,
    });
    saveToLocalStorage(get());
  },

  // Fast-test / Developer Helpers (also surfaced cleanly inside Settings -> Fast-Test Tools)
  devGrantTestBundle: () => {
    const state = get();
    set({
      cash: state.cash + 25000,
      streetRep: state.streetRep + 1500,
      wokHeat: Math.max(state.wokHeat, 5),
      unlockedIngredients: Object.keys(INGREDIENTS) as IngredientId[],
    });
    get().pushToast('Granted fast-test bundle (+¥25,000, +1,500 Rep, all ingredients)', '#38bdf8');
  },

  devSimulateAfkSeconds: (seconds) => {
    const now = Date.now();
    const state = get();
    const simulated = {
      ...state,
      lastActiveAt: now - seconds * 1000,
      lastTickAt: now - seconds * 1000,
      pendingReceipt: null,
    };
    const { nextState, receipt } = computeAfkReceipt(simulated, now);
    if (receipt) {
      set({ ...nextState });
    }
  },

  devSummonMidnightVan: () => {
    const now = Date.now();
    const state = get();
    set({
      midnightVan: {
        isParked: true,
        nextArrivalAt: now + 600_000,
        departsAt: now + VAN_PARK_DURATION_SEC * 1000,
        stock: buildMidnightVanStock(state),
      },
    });
    get().pushToast('Midnight Supplier Van summoned to alley mouth!', '#ff9f43');
  },

  devSummonVipCritic: () => {
    set({ vipPending: true });
    get().pushToast('VIP Critic waiting at entrance — click Wok Heat to begin!', '#c084fc');
  },

  devUnlockTier4: () => {
    const state = get();
    set({
      tier: 4,
      cash: Math.max(state.cash, 20000),
      streetRep: Math.max(state.streetRep, 1500),
      unlockedIngredients: Object.keys(INGREDIENTS) as IngredientId[],
    });
    get().pushToast('Unlocked Tier 4: Neon Arcade & Franchise!', '#facc15');
  },

  devLoadShowcaseAlley: () => {
    const now = Date.now();
    const matrix = buildMutationMatrix(null);
    const dragonRec = createRecipeFromEvaluation(
      'Dragon-Breath Ramen',
      evaluateRecipe('street_ramen', ['smoked_bonito', 'ghost_chili_oil'], matrix, 1.0),
      now,
      'rec_show_dragon',
    );
    const malaRec = createRecipeFromEvaluation(
      'Mala Trance Skewers',
      evaluateRecipe('charcoal_skewers', ['fermented_black_garlic', 'sichuan_peppercorn'], matrix, 1.0),
      now,
      'rec_show_mala',
    );
    const hypoRec = createRecipeFromEvaluation(
      'Hypnotic Soup Bao',
      evaluateRecipe('soup_dumplings', ['smoked_bone_marrow'], matrix, 1.0),
      now,
      'rec_show_hypno',
    );
    const frostRec = createRecipeFromEvaluation(
      'Frost Shatter Bao',
      evaluateRecipe('crispy_bao', ['liquid_nitrogen'], matrix, 1.0),
      now,
      'rec_show_frost',
    );
    const state = get();
    set({
      tier: 4,
      cash: 18420,
      lifetimeCash: 42800,
      streetRep: 1420,
      bowlsServed: 642,
      wokHeat: 4,
      vipPending: true,
      viralQueueEndsAt: now + 600_000,
      unlockedIngredients: Object.keys(INGREDIENTS) as IngredientId[],
      recipes: [dragonRec, malaRec, hypoRec, frostRec, ...state.recipes.filter((r) => r.id === 'rec_starter_ramen')],
      discoveredMutations: [
        ...dragonRec.mutationsTriggered.map((m) => m.discoveryKey),
        ...malaRec.mutationsTriggered.map((m) => m.discoveryKey),
        ...hypoRec.mutationsTriggered.map((m) => m.discoveryKey),
        ...frostRec.mutationsTriggered.map((m) => m.discoveryKey),
      ],
      slots: [
        { index: 0, itemType: 'noodle_stall', level: 3, assignedRecipeId: dragonRec.id, lastScooterDispatchAt: now },
        { index: 1, itemType: 'drink_bar', level: 2, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 2, itemType: 'skewer_grill', level: 3, assignedRecipeId: malaRec.id, lastScooterDispatchAt: now },
        { index: 3, itemType: 'lantern_arch', level: 2, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 4, itemType: 'dumpling_steamer', level: 2, assignedRecipeId: hypoRec.id, lastScooterDispatchAt: now },
        { index: 5, itemType: 'scooter_pad', level: 2, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 6, itemType: 'bao_counter', level: 2, assignedRecipeId: frostRec.id, lastScooterDispatchAt: now },
        { index: 7, itemType: 'auto_mixer', level: 1, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 8, itemType: 'wok_station', level: 2, assignedRecipeId: dragonRec.id, lastScooterDispatchAt: now },
        { index: 9, itemType: 'drink_bar', level: 1, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 10, itemType: 'lantern_arch', level: 1, assignedRecipeId: null, lastScooterDispatchAt: now },
        { index: 11, itemType: 'skewer_grill', level: 1, assignedRecipeId: malaRec.id, lastScooterDispatchAt: now },
      ],
      staff: { prepCooks: 3, wokChefs: 2, scooterCouriers: 2 },
      midnightVan: {
        isParked: true,
        nextArrivalAt: now + 600_000,
        departsAt: now + VAN_PARK_DURATION_SEC * 1000,
        stock: buildMidnightVanStock(state),
      },
      activeDrawer: null,
      buildMode: false,
      pendingReceipt: null,
    });
  },
}));
