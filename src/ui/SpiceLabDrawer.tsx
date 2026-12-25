import { useMemo, useState } from 'react';
import { ArrowRight, Lock, Sparkles, Trash2 } from 'lucide-react';
import {
  BASE_DISH_LIST,
  BASE_DISHES,
  INGREDIENT_LIST,
  INGREDIENTS,
  TRAITS,
} from '../sim/data';
import { evaluateRecipe, getGlobalMutationBonus, getMaxMixSteps } from '../sim/spiceLab';
import { useGameStore } from '../sim/store';
import type { BaseDishId, IngredientId } from '../sim/types';
import { soundEngine } from '../audio/soundEngine';
import { HoverModal } from './HoverModal';

export function SpiceLabDrawer() {
  const tier = useGameStore((s) => s.tier);
  const cash = useGameStore((s) => s.cash);
  const unlockedIngredients = useGameStore((s) => s.unlockedIngredients);
  const unlockedCities = useGameStore((s) => s.unlockedCities);
  const relics = useGameStore((s) => s.upgrades.relics);
  const selectedSlotIndex = useGameStore((s) => s.selectedSlotIndex);
  const getMutationMatrix = useGameStore((s) => s.getMutationMatrix);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const craftAndSaveRecipe = useGameStore((s) => s.craftAndSaveRecipe);
  const unlockIngredient = useGameStore((s) => s.unlockIngredient);

  const [baseDishId, setBaseDishId] = useState<BaseDishId>('street_ramen');
  const [steps, setSteps] = useState<IngredientId[]>([]);
  const [dishName, setDishName] = useState('');

  const maxSteps = getMaxMixSteps(tier, false);
  const matrix = useMemo(() => getMutationMatrix(), [getMutationMatrix]);
  const globalMut = useMemo(
    () => getGlobalMutationBonus(unlockedCities, relics),
    [unlockedCities, relics],
  );

  const evaluation = useMemo(
    () => evaluateRecipe(baseDishId, steps, matrix, globalMut),
    [baseDishId, steps, matrix, globalMut],
  );

  const handleAddIngredient = (id: IngredientId) => {
    soundEngine.unlock();
    if (!unlockedIngredients.includes(id)) {
      if (unlockIngredient(id)) {
        soundEngine.playChime(false);
      }
      return;
    }
    if (steps.length >= maxSteps) return;
    soundEngine.playWokSizzle(0.8);
    setSteps((prev) => [...prev, id]);
  };

  const handleSave = (assign?: number | 'all') => {
    soundEngine.unlock();
    const fallbackName =
      evaluation.mutationsTriggered.length > 0
        ? `${TRAITS[evaluation.mutationsTriggered[evaluation.mutationsTriggered.length - 1].toTrait].name} ${BASE_DISHES[baseDishId].name}`
        : `${BASE_DISHES[baseDishId].name} #${Math.floor(Math.random() * 90 + 10)}`;
    const res = craftAndSaveRecipe(baseDishId, steps, dishName.trim() || fallbackName, assign);
    if (res.ok) {
      soundEngine.playChime(evaluation.mutationsTriggered.length > 0);
      setSteps([]);
      setDishName('');
    }
  };

  const activeDish = BASE_DISHES[baseDishId];
  const slotNum = (selectedSlotIndex ?? 0) + 1;

  // Compact effect summary tags for the bowl hero card
  const bowlEffects: string[] = [];
  if (evaluation.tipBonus > 0) bowlEffects.push(`+${Math.round(evaluation.tipBonus * 100)}% Tips`);
  if (evaluation.repBonus > 0) bowlEffects.push(`+${Math.round(evaluation.repBonus * 100)}% Rep`);
  if (evaluation.eatSpeedMult > 1.05) bowlEffects.push(`${evaluation.eatSpeedMult.toFixed(1)}× Speed`);
  if (evaluation.pullPassersby > 0) bowlEffects.push(`+${evaluation.pullPassersby} Queue`);
  if (evaluation.drinkUpsellChance > 0) {
    bowlEffects.push(`${Math.round(evaluation.drinkUpsellChance * 100)}% Drink Upsell`);
  }

  return (
    <HoverModal
      seal="調"
      title="Spice Lab"
      subtitle="Pick a base dish, add spices in order, and trigger glowing mutations."
      maxWidthClass="max-w-3xl"
      onClose={() => setActiveDrawer(null)}
      bodyClassName="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-[1.12fr_0.88fr]"
    >
      {/* Left Column: ① Dish + ② Add Spices */}
      <div className="p-4 flex flex-col gap-3.5 md:overflow-y-auto md:border-r border-[#ffb460]/12">
        {/* ① Dish Picker */}
        <section>
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#ffb460]/20 border border-[#ffb460]/50 text-[#ffd089] font-mono text-[11px] font-bold">
              1
            </span>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8dccb]">
              Dish
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BASE_DISH_LIST.map((dish) => {
              const locked = tier < dish.unlockTier;
              const selected = baseDishId === dish.id;
              const traitColor = TRAITS[dish.starterTrait].color;
              return (
                <button
                  key={dish.id}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setBaseDishId(dish.id);
                    setSteps([]);
                  }}
                  className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-left transition ${
                    locked
                      ? 'opacity-45 border-[#f6efe4]/10 bg-[#f6efe4]/[0.02] cursor-not-allowed text-[#a89987]'
                      : selected
                        ? 'border-[#ffd089]/80 bg-[#ffb460]/20 text-[#fff8ee] shadow-[0_0_14px_rgba(255,180,96,0.2)] cursor-pointer active:scale-95'
                        : 'border-[#ffb460]/16 bg-[#f6efe4]/[0.04] text-[#e5d9c8] hover:border-[#ffb460]/45 hover:bg-[#ffb460]/10 cursor-pointer active:scale-95'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/40"
                    style={{ backgroundColor: traitColor }}
                  />
                  <div className="leading-tight">
                    <div className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
                      <span>{dish.name}</span>
                      {locked && <Lock className="w-3 h-3 text-[#cec0ae]" />}
                    </div>
                    <div className="text-[11px] font-mono text-[#cec0ae] tabular-nums">
                      {locked ? `Tier ${dish.unlockTier}` : `¥${dish.basePrice} · ${TRAITS[dish.starterTrait].name}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ② Add Spices */}
        <section className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#ffb460]/20 border border-[#ffb460]/50 text-[#ffd089] font-mono text-[11px] font-bold">
                2
              </span>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8dccb]">
                Add Spices
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#ffd089]">
              {steps.length}/{maxSteps} added
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pb-1">
            {INGREDIENT_LIST.map((ing) => {
              const unlocked = unlockedIngredients.includes(ing.id);
              const canUnlock = !unlocked && cash >= ing.unlockCost && ing.tier !== 'black_market';
              const full = unlocked && steps.length >= maxSteps;

              // Check whether adding this spice RIGHT NOW triggers a mutation
              const rules = matrix[ing.id] ?? ing.mutations;
              const mutationPreview =
                unlocked && !full
                  ? rules.find((r) => evaluation.traits.includes(r.fromTrait))
                  : undefined;

              return (
                <button
                  key={ing.id}
                  type="button"
                  disabled={full || (!unlocked && !canUnlock)}
                  onClick={() => handleAddIngredient(ing.id)}
                  className={`relative text-left p-2 rounded-xl border transition ${
                    !unlocked
                      ? canUnlock
                        ? 'border-[#38bdf8]/55 bg-[#38bdf8]/12 hover:bg-[#38bdf8]/22 text-[#e0f2fe] cursor-pointer active:scale-95'
                        : 'border-[#f6efe4]/10 bg-[#f6efe4]/[0.02] text-[#a39484] opacity-55 cursor-not-allowed'
                      : full
                        ? 'border-[#f6efe4]/10 bg-[#f6efe4]/[0.03] text-[#a39484] opacity-60 cursor-not-allowed'
                        : mutationPreview
                          ? 'border-[#facc15]/85 bg-gradient-to-br from-[#facc15]/[0.16] to-[#ffb460]/[0.08] text-[#fff8e6] shadow-[0_0_12px_rgba(250,204,21,0.28)] cursor-pointer active:scale-95'
                          : 'border-[#ffb460]/16 bg-[#f6efe4]/[0.04] hover:border-[#ffb460]/45 hover:bg-[#ffb460]/10 text-[#f2e8da] cursor-pointer active:scale-95'
                  }`}
                >
                  {mutationPreview && (
                    <span className="absolute -top-2 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-full bg-[#facc15] text-[#1a1308] text-[10px] font-mono font-bold tracking-tight shadow-[0_2px_8px_rgba(250,204,21,0.5)]">
                      <Sparkles className="w-2.5 h-2.5" />
                      MUTATES
                    </span>
                  )}

                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold leading-tight truncate">{ing.name}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/40"
                      style={{ backgroundColor: ing.color }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[11px] font-mono mt-1">
                    {!unlocked ? (
                      <span className={ing.tier === 'black_market' ? 'text-[#c4b5fd]' : 'text-[#7dd3fc]'}>
                        {ing.tier === 'black_market' ? 'Van Only' : `Unlock ¥${ing.unlockCost}`}
                      </span>
                    ) : mutationPreview ? (
                      <span
                        className="truncate font-semibold"
                        style={{ color: TRAITS[mutationPreview.toTrait].color }}
                      >
                        → {TRAITS[mutationPreview.toTrait].name}
                      </span>
                    ) : (
                      <span className="truncate" style={{ color: TRAITS[ing.baseTrait].color }}>
                        +{TRAITS[ing.baseTrait].name}
                      </span>
                    )}
                    <span className="text-[#cec0ae] shrink-0 tabular-nums">+¥{ing.cost}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right Column: ③ Your Bowl Hero Card */}
      <div className="p-4 flex flex-col gap-3 bg-gradient-to-b from-[#ffb460]/[0.05] to-[#0a0709]/40 md:overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#d9463c]/30 border border-[#ff8a80]/60 text-[#ffe0cc] font-mono text-[11px] font-bold">
              3
            </span>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8dccb]">
              Your Bowl
            </h3>
          </div>
          {steps.length > 0 && (
            <button
              type="button"
              onClick={() => setSteps([])}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-mono text-[#ff8a80] hover:bg-[#d9463c]/20 cursor-pointer transition"
            >
              <Trash2 className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        {/* Bowl Preview Hero Card */}
        <div className="rounded-2xl border border-[#ffb460]/30 bg-gradient-to-b from-[#1e1518]/95 to-[#120d11]/95 p-3.5 shadow-[inset_0_1px_0_rgba(255,224,178,0.12)] flex flex-col gap-3">
          {/* Dish Price Hero */}
          <div className="flex items-end justify-between gap-2 pb-2.5 border-b border-[#ffb460]/15">
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-[#cec0ae] uppercase tracking-wider">
                {activeDish.jpLabel} {activeDish.name}
              </div>
              <div className="font-mono text-3xl font-bold leading-none text-[#ffd089] tabular-nums mt-1 drop-shadow-[0_0_12px_rgba(255,180,96,0.3)]">
                ¥{evaluation.unitPrice}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2.5 py-1 rounded-full bg-[#38d980]/15 border border-[#38d980]/45 text-[#62f0a0] font-mono text-xs font-bold tabular-nums">
                {evaluation.priceMultiplier.toFixed(2)}× value
              </span>
              {evaluation.reactionVfx && (
                <div className="text-[11px] font-mono text-[#ffd089] mt-1">
                  ★ {evaluation.reactionVfx.replace('_', ' ')}
                </div>
              )}
            </div>
          </div>

          {/* Ordered Ingredient Chips */}
          <div>
            <div className="text-[11px] font-mono text-[#cec0ae] mb-1.5">Layer order</div>
            <div className="flex flex-wrap gap-1.5 min-h-[30px]">
              <span
                className="px-2 py-1 rounded-lg text-[11px] font-mono font-semibold border border-[#ffb460]/25 bg-[#f6efe4]/[0.06]"
                style={{ color: TRAITS[activeDish.starterTrait].color }}
              >
                {TRAITS[activeDish.starterTrait].name}
              </span>
              {steps.map((ingId, idx) => (
                <button
                  key={`${ingId}_${idx}`}
                  type="button"
                  onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                  title="Click to remove"
                  className="px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-[#ffb460]/18 border border-[#ffb460]/50 text-[#ffe1b3] hover:bg-[#d9463c]/35 hover:border-[#ff8a80]/60 cursor-pointer transition"
                >
                  {idx + 1}. {INGREDIENTS[ingId].shortName} ×
                </button>
              ))}
              {steps.length === 0 && (
                <span className="text-xs italic text-[#b4a493] self-center">
                  Tap a glowing spice to mutate…
                </span>
              )}
            </div>
          </div>

          {/* Glowing Mutation Chain Preview Arrows */}
          {evaluation.mutationsTriggered.length > 0 && (
            <div className="rounded-xl p-2.5 bg-gradient-to-r from-[#facc15]/[0.12] via-[#ffb460]/[0.1] to-[#c084fc]/[0.12] border border-[#facc15]/40">
              <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#fde047] mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Mutation Chain</span>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-xs font-mono font-bold">
                <span style={{ color: TRAITS[evaluation.mutationsTriggered[0].fromTrait].color }}>
                  {TRAITS[evaluation.mutationsTriggered[0].fromTrait].name}
                </span>
                {evaluation.mutationsTriggered.map((m, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    <ArrowRight className="w-3.5 h-3.5 text-[#ffd089]" />
                    <span style={{ color: TRAITS[m.toTrait].color }}>
                      {TRAITS[m.toTrait].name}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Resulting Traits & Quick Effects */}
          <div className="flex flex-wrap gap-1.5">
            {evaluation.traits.map((tid) => (
              <span
                key={tid}
                className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium border border-[#f6efe4]/14 bg-[#0e0b0f]/75"
                style={{ color: TRAITS[tid].color }}
              >
                {TRAITS[tid].name}
              </span>
            ))}
          </div>

          {bowlEffects.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#ffb460]/12">
              {bowlEffects.map((fx) => (
                <span
                  key={fx}
                  className="text-[11px] font-mono text-[#e8dccb] bg-[#ffb460]/10 border border-[#ffb460]/20 px-2 py-0.5 rounded-md"
                >
                  {fx}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Name & Save Actions */}
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <input
            type="text"
            value={dishName}
            onChange={(e) => setDishName(e.target.value)}
            placeholder="Name signature dish..."
            className="w-full px-3.5 py-2 rounded-xl bg-[#0b080b]/85 border border-[#ffb460]/28 text-sm text-[#faf3e6] placeholder-[#b4a493] outline-none focus:border-[#ffd089] focus:shadow-[0_0_0_2px_rgba(255,180,96,0.2)] transition"
          />
          <button
            type="button"
            onClick={() => handleSave(selectedSlotIndex ?? 0)}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] font-bold text-sm shadow-[0_6px_20px_rgba(255,159,67,0.32)] cursor-pointer transition active:scale-[0.98]"
          >
            Save & Assign #{slotNum}
          </button>
          <button
            type="button"
            onClick={() => handleSave('all')}
            className="w-full py-2 px-4 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#ffb460]/18 text-[#f6efe4] font-semibold text-xs border border-[#ffb460]/28 cursor-pointer transition active:scale-[0.98]"
          >
            Serve All Stalls
          </button>
        </div>
      </div>
    </HoverModal>
  );
}
