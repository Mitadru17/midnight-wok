import { useMemo, useState } from 'react';
import { ArrowRight, FlaskConical, Lock, Sparkles, Trash2, X } from 'lucide-react';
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

  return (
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[410px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Back-Alley Spice Lab</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-4">
        {/* 1. Base Dish Picker */}
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
            1. Base Dish
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {BASE_DISH_LIST.map((dish) => {
              const locked = tier < dish.unlockTier;
              const selected = baseDishId === dish.id;
              return (
                <button
                  key={dish.id}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setBaseDishId(dish.id);
                    setSteps([]);
                  }}
                  className={`text-left px-2.5 py-2 rounded-xl border text-xs transition ${
                    locked
                      ? 'opacity-40 border-white/5 bg-white/5 cursor-not-allowed'
                      : selected
                        ? 'border-[#ff9f43] bg-[#ff9f43]/15 text-white cursor-pointer'
                        : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium truncate">{dish.name}</span>
                    {locked && <Lock className="w-3 h-3 text-zinc-500" />}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                    ¥{dish.basePrice} · <span style={{ color: TRAITS[dish.starterTrait].color }}>{TRAITS[dish.starterTrait].name}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Live Mixing Pipeline (Order-Sensitive!) */}
        <div className="rounded-xl bg-black/40 border border-white/10 p-3">
          <div className="flex justify-between items-center text-[10px] font-mono uppercase text-zinc-400 mb-2">
            <span>2. Mix Slots ({steps.length}/{maxSteps} Steps · Order Matters)</span>
            {steps.length > 0 && (
              <button
                type="button"
                onClick={() => setSteps([])}
                className="text-[#ff4d4f] hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 min-h-[34px] mb-2">
            <span
              className="px-2 py-1 rounded-md text-[10px] font-mono font-semibold border border-white/15 bg-white/5"
              style={{ color: TRAITS[BASE_DISHES[baseDishId].starterTrait].color }}
            >
              BASE: {TRAITS[BASE_DISHES[baseDishId].starterTrait].name}
            </span>
            {steps.map((ingId, idx) => (
              <button
                key={`${ingId}_${idx}`}
                type="button"
                onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                className="px-2 py-1 rounded-md text-[10px] font-mono bg-[#ff9f43]/15 border border-[#ff9f43]/40 text-[#ffbe76] hover:bg-[#ff4d4f]/25 cursor-pointer"
                title="Click to remove step"
              >
                {idx + 1}. {INGREDIENTS[ingId].shortName} ×
              </button>
            ))}
          </div>

          {/* Live Mutation Chain Readout */}
          {evaluation.mutationsTriggered.length > 0 && (
            <div className="flex flex-col gap-1 mb-2 p-2 rounded-lg bg-[#ff9f43]/10 border border-[#ff9f43]/30">
              {evaluation.mutationsTriggered.map((m, idx) => (
                <div key={idx} className="flex items-center gap-1.5 text-[11px] font-mono">
                  <Sparkles className="w-3 h-3 text-[#facc15] shrink-0" />
                  <span style={{ color: TRAITS[m.fromTrait].color }}>{TRAITS[m.fromTrait].name}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-500" />
                  <span className="font-bold" style={{ color: TRAITS[m.toTrait].color }}>
                    {TRAITS[m.toTrait].name}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Resulting Traits & Price Preview */}
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <div>
              <div className="text-[10px] font-mono text-zinc-400">FINAL PRICE</div>
              <div className="font-mono text-lg font-bold text-[#2ed573] tabular-nums">
                ¥{evaluation.unitPrice}
                <span className="text-[11px] text-zinc-400 ml-1.5">({evaluation.priceMultiplier}x)</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-mono text-zinc-400">ALLEY REACTION</div>
              <div className="text-xs font-mono font-semibold text-[#ffbe76]">
                {evaluation.reactionVfx ? evaluation.reactionVfx.replace('_', ' ').toUpperCase() : 'STANDARD'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1 mt-2">
            {evaluation.traits.map((tid) => (
              <span
                key={tid}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono border border-white/10 bg-white/5"
                style={{ color: TRAITS[tid].color }}
              >
                {TRAITS[tid].name}
              </span>
            ))}
          </div>
        </div>

        {/* 3. Ingredient Rack (16 total across Common, Rare, Black-Market) */}
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5">
            3. Ingredients (16)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {INGREDIENT_LIST.map((ing) => {
              const unlocked = unlockedIngredients.includes(ing.id);
              const canUnlock = !unlocked && cash >= ing.unlockCost && ing.tier !== 'black_market';
              const full = unlocked && steps.length >= maxSteps;
              return (
                <button
                  key={ing.id}
                  type="button"
                  disabled={full || (!unlocked && !canUnlock)}
                  onClick={() => handleAddIngredient(ing.id)}
                  className={`text-left p-2 rounded-lg border text-[11px] transition ${
                    !unlocked
                      ? canUnlock
                        ? 'border-[#38bdf8]/50 bg-[#38bdf8]/10 hover:bg-[#38bdf8]/20 text-zinc-200 cursor-pointer'
                        : 'border-white/5 bg-white/5 text-zinc-500 opacity-60 cursor-not-allowed'
                      : full
                        ? 'border-white/10 bg-white/5 text-zinc-500 cursor-not-allowed'
                        : 'border-white/12 bg-white/6 hover:border-[#ff9f43]/60 hover:bg-[#ff9f43]/10 text-zinc-100 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium truncate">{ing.name}</span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ing.color }}
                    />
                  </div>
                  <div className="flex justify-between text-[9px] font-mono mt-0.5 text-zinc-400">
                    <span className="uppercase">
                      {!unlocked
                        ? ing.tier === 'black_market'
                          ? 'MIDNIGHT VAN'
                          : `UNLOCK ¥${ing.unlockCost}`
                        : ing.tier.replace('_', ' ')}
                    </span>
                    <span>+¥{ing.cost}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Save / Assign Footer */}
      <div className="p-3 border-t border-white/10 bg-black/40 flex flex-col gap-2">
        <input
          type="text"
          value={dishName}
          onChange={(e) => setDishName(e.target.value)}
          placeholder="Name signature dish..."
          className="w-full px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#ff9f43]"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleSave(selectedSlotIndex ?? 0)}
            className="py-2 rounded-lg bg-[#ff9f43] hover:bg-[#ffb062] text-[#0c0c10] font-semibold text-xs cursor-pointer transition"
          >
            Save & Assign #{(selectedSlotIndex ?? 0) + 1}
          </button>
          <button
            type="button"
            onClick={() => handleSave('all')}
            className="py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium text-xs border border-white/15 cursor-pointer transition"
          >
            Save & Assign All
          </button>
        </div>
      </div>
    </div>
  );
}
