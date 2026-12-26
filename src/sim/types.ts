export type TraitId =
  | 'savory'
  | 'charred'
  | 'steaming'
  | 'crispy'
  | 'smoky'
  | 'rich'
  | 'numb'
  | 'fiery'
  | 'bright'
  | 'velvet'
  | 'chilled'
  | 'crunch'
  | 'dashi'
  | 'lacquered_umami'
  | 'golden_aroma'
  | 'triple_crunch'
  | 'deep_umami'
  | 'zesty_snap'
  | 'aromatic_mist'
  | 'five_spice_velvet'
  | 'caramel_crust'
  | 'silky_tang'
  | 'mala_trance'
  | 'dragon_breath'
  | 'hypnotic_broth'
  | 'molten_gold'
  | 'dancing_umami'
  | 'electric_citrus'
  | 'shock_dashi'
  | 'frost_shatter'
  | 'midnight_truffle'
  | 'inferno_truffle'
  | 'imperial_elixir'
  | 'jade_frost'
  | 'zen_trance';

export type ReactionVfx =
  | 'dragon_breath'
  | 'hypnotic_broth'
  | 'electric_citrus'
  | 'mala_trance'
  | 'frost_shatter'
  | null;

export interface TraitDef {
  id: TraitId;
  name: string;
  color: string;
  multiplier: number;
  isMutated: boolean;
  reactionVfx: ReactionVfx;
  tipBonus: number; // fractional e.g. 0.3 = +30%
  repBonus: number; // fractional e.g. 0.25 = +25%
  eatSpeedMult: number; // 1 = normal, 2 = twice as fast
  pullPassersby: number; // count of extra passersby drawn in
  drinkUpsellChance: number; // 0..1
  drinkUpsellMult: number; // e.g. 0.5 = +50%
  description: string;
}

export type BaseDishId =
  | 'street_ramen'
  | 'charcoal_skewers'
  | 'soup_dumplings'
  | 'crispy_bao'
  | 'imperial_fried_rice';

export interface BaseDishDef {
  id: BaseDishId;
  name: string;
  jpLabel: string;
  basePrice: number;
  baseCost: number;
  cookTimeSec: number;
  unlockTier: number;
  starterTrait: TraitId;
  accentColor: string;
  description: string;
}

export type IngredientId =
  | 'aged_soy_glaze'
  | 'crispy_shallot'
  | 'fermented_black_garlic'
  | 'yuzu_zest'
  | 'star_anise'
  | 'condensed_milk'
  | 'sichuan_peppercorn'
  | 'ghost_chili_oil'
  | 'smoked_bone_marrow'
  | 'salted_egg_yolk'
  | 'smoked_bonito'
  | 'wasabi_root'
  | 'liquid_nitrogen'
  | 'truffle_ash'
  | 'saffron_thread'
  | 'matcha_salt';

export type IngredientTier = 'common' | 'rare' | 'black_market';

export interface MutationRule {
  fromTrait: TraitId;
  toTrait: TraitId;
}

export interface IngredientDef {
  id: IngredientId;
  name: string;
  shortName: string;
  tier: IngredientTier;
  cost: number;
  unlockCost: number;
  baseTrait: TraitId;
  color: string;
  mutations: MutationRule[];
  description: string;
}

export interface MutationStep {
  stepIndex: number;
  ingredientId: IngredientId;
  fromTrait: TraitId;
  toTrait: TraitId;
  discoveryKey: string;
}

export interface MutationMatrixEntry {
  ingredientId: IngredientId;
  rules: MutationRule[];
}

export type MutationMatrix = Record<IngredientId, MutationRule[]>;

export interface Recipe {
  id: string;
  name: string;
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
  createdAt: number;
}

export type SlotItemType =
  | 'noodle_stall'
  | 'skewer_grill'
  | 'dumpling_steamer'
  | 'bao_counter'
  | 'wok_station'
  | 'drink_bar'
  | 'lantern_arch'
  | 'scooter_pad'
  | 'auto_mixer';

export interface SlotItemDef {
  id: SlotItemType;
  name: string;
  kind: 'cooking' | 'utility';
  defaultDishId?: BaseDishId;
  buildCost: number;
  upgradeBaseCost: number;
  unlockTier: number;
  throughputMult: number;
  color: string;
  description: string;
}

export interface AlleySlotState {
  index: number; // 0..11
  itemType: SlotItemType | null;
  level: number; // 1+
  assignedRecipeId: string | null;
  lastScooterDispatchAt: number;
}

export type SynergyKind = 'drink_upsell' | 'lantern_patience' | 'scooter_dispatch' | 'auto_mixer';

export interface SynergyLink {
  fromSlot: number;
  toSlot: number;
  kind: SynergyKind;
  label: string;
  color: string;
}

export interface SlotSynergyBonus {
  drinkUpsellBonus: number; // e.g. 0.60 = +60%
  queuePatienceBonus: number; // e.g. 0.35 = +35%
  footTrafficBonus: number; // e.g. 0.20 = +20%
  scooterDispatchActive: boolean;
  scooterDispatchMult: number;
  ingredientCostReduction: number; // e.g. 0.35 = -35%
  unlocksSixStepAfk: boolean;
}

export interface StaffState {
  prepCooks: number;
  wokChefs: number;
  scooterCouriers: number;
}

export interface RelicDef {
  id: string;
  name: string;
  cost: number;
  description: string;
  cashMult: number;
  heatRateMult: number;
  mutationMult: number;
}

export interface UpgradeState {
  stoveLevel: number;
  wokHeatCapLevel: number;
  relics: string[];
}

export type VipCriticType = 'food_vlogger' | 'syndicate_boss' | 'ghost_michelin';

export interface VipRushResult {
  criticType: VipCriticType;
  score: number;
  maxMultiplier: number;
  tossHits: number;
  garnishHits: number;
  cashPayout: number;
  repBonus: number;
  viralDurationSec: number;
  grade: 'S' | 'A' | 'B' | 'C';
  completedAt: number;
}

export interface VipRushState {
  active: boolean;
  paused: boolean;
  resumeCountdownSec: number;
  criticType: VipCriticType;
  targetDishId: BaseDishId;
  targetTraits: TraitId[];
  timeRemainingSec: number;
  totalDurationSec: number;
  heat: number; // 0..100
  sweetZoneCenter: number; // 20..80
  sweetZoneWidth: number; // e.g. 24
  multiplier: number; // 1.0..4.0
  maxMultiplierReached: number;
  score: number;
  elapsedSec: number;
  nextTossAtSec: number;
  tossPromptActive: boolean;
  tossPromptTimeLeft: number;
  tossHits: number;
  tossAttempts: number;
  lastTossFlareAt: number;
  scorchPenaltyActive: boolean;
  garnishTargets: IngredientId[];
  garnishHitFlags: boolean[];
  garnishCompleted: number;
  lastResult: VipRushResult | null;
}

export interface VanOffer {
  id: string;
  kind: 'ingredient_unlock' | 'relic';
  refId: string;
  cost: number;
  purchased: boolean;
}

export interface MidnightVanState {
  isParked: boolean;
  nextArrivalAt: number;
  departsAt: number;
  stock: VanOffer[];
}

export interface AfkReceipt {
  elapsedSec: number;
  cappedHours: boolean;
  bowlsServed: number;
  cashEarned: number;
  repGained: number;
  wokHeatGained: number;
  vipArrived: boolean;
  midnightVanArrived: boolean;
  fromTimestamp: number;
  toTimestamp: number;
}

export type FranchiseCityId = 'tokyo' | 'taipei' | 'bangkok' | 'seoul';

export interface FranchiseCityDef {
  id: FranchiseCityId;
  name: string;
  jpLabel: string;
  trafficMult: number;
  mutationMult: number;
  viralDurationMult: number;
  prestigeCostRep: number;
  accentColor: string;
  perkLabel: string;
}

export type QualityTier = 'high' | 'medium' | 'low';
export type CameraPreset = 'play' | 'overview' | 'wok' | 'street' | 'grid';
export type ControlMode = 'auto' | 'touch' | 'desktop';
export type ProximityPromptKind =
  | 'cook_stall'
  | 'manage_slot'
  | 'build_pad'
  | 'vip_critic'
  | 'midnight_van';

export interface ProximityPromptTarget {
  id: string;
  kind: ProximityPromptKind;
  title: string;
  subtitle: string;
  shortAction: string;
  slotIndex?: number;
  x: number;
  z: number;
  accentColor: string;
}

export type DrawerTab =
  | 'spice_lab'
  | 'alley_build'
  | 'staff'
  | 'grimoire'
  | 'midnight_van'
  | 'franchise'
  | 'settings'
  | null;

export interface AudioSettings {
  masterVolume: number; // 0..1
  rainVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}

export interface FloatingCallout {
  id: string;
  text: string;
  color: string;
  slotIndex?: number;
  createdAt: number;
}

export interface GameState {
  version: number;
  createdAt: number;
  lastTickAt: number;
  lastActiveAt: number;
  lastSavedAt: number;

  // Seeded Mutation Matrix
  matrixSeed: number | null;

  // Currencies & progression
  cash: number;
  lifetimeCash: number;
  streetRep: number;
  nextVipMilestoneRep: number;
  bowlsServed: number;
  tier: number; // 1..4

  // Wok Heat
  wokHeat: number;
  wokHeatProgressSec: number;

  // World & Franchise
  cityId: FranchiseCityId;
  unlockedCities: FranchiseCityId[];
  franchiseCount: number;

  // Unlocks & Grimoire
  unlockedIngredients: IngredientId[];
  recipes: Recipe[];
  discoveredMutations: string[];

  // Alley & Operations
  slots: AlleySlotState[];
  staff: StaffState;
  upgrades: UpgradeState;

  // Live Events
  viralQueueEndsAt: number;
  vipPending: boolean;
  vipRush: VipRushState;
  midnightVan: MidnightVanState;

  // UI/Session (persisted safely)
  qualityTier: QualityTier;
  steamStripMode: boolean;
  cameraPreset: CameraPreset;
  controlMode?: ControlMode;
  audio: AudioSettings;
  pendingReceipt: AfkReceipt | null;
}

export interface AlleyRateSummary {
  cashPerSec: number;
  bowlsPerSec: number;
  repPerSec: number;
  drinkUpsellPerSec: number;
  scooterPerSec: number;
  totalIngredientCostPerSec: number;
  viralActive: boolean;
  viralRemainingSec: number;
  activeCookingStalls: number;
  synergyLinks: SynergyLink[];
  slotBonuses: Record<number, SlotSynergyBonus>;
}
