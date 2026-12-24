import { ArrowUpCircle, Grid, Link2, Lock, Trash2, X } from 'lucide-react';
import { evaluateAlleySynergies } from '../sim/adjacency';
import { getUnlockedSlotCount, SLOT_ITEM_LIST, SLOT_ITEMS, TIER_UNLOCK_COSTS } from '../sim/data';
import { buildRecipesMap, getSlotUpgradeCost } from '../sim/economy';
import { useGameStore } from '../sim/store';

export function AlleyBuildDrawer() {
  const slots = useGameStore((s) => s.slots);
  const recipes = useGameStore((s) => s.recipes);
  const tier = useGameStore((s) => s.tier);
  const cash = useGameStore((s) => s.cash);
  const selectedSlotIndex = useGameStore((s) => s.selectedSlotIndex) ?? 0;
  const setSelectedSlotIndex = useGameStore((s) => s.setSelectedSlotIndex);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const buildOnSlot = useGameStore((s) => s.buildOnSlot);
  const upgradeSlot = useGameStore((s) => s.upgradeSlot);
  const clearSlot = useGameStore((s) => s.clearSlot);
  const assignRecipeToSlot = useGameStore((s) => s.assignRecipeToSlot);

  const unlockedCount = getUnlockedSlotCount(tier);
  const activeSlot = slots[selectedSlotIndex] ?? slots[0];
  const isUnlocked = activeSlot.index < unlockedCount;
  const activeItemDef = activeSlot.itemType ? SLOT_ITEMS[activeSlot.itemType] : null;
  const upgradeCost = activeSlot.itemType ? getSlotUpgradeCost(activeSlot.itemType, activeSlot.level) : 0;

  const { slotBonuses, synergyLinks } = evaluateAlleySynergies(slots, buildRecipesMap(recipes));
  const activeLinks = synergyLinks.filter(
    (l) => l.fromSlot === activeSlot.index || l.toSlot === activeSlot.index,
  );
  const bonus = slotBonuses[activeSlot.index];

  return (
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[390px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Grid className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Alley Build & Synergies</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-4">
        {/* 2x6 Alley Slot Picker mirroring physical street layout */}
        <div>
          <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1.5">
            12-Slot Alley Map ({unlockedCount}/12 Open)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {slots.map((s) => {
              const open = s.index < unlockedCount;
              const selected = s.index === activeSlot.index;
              const item = s.itemType ? SLOT_ITEMS[s.itemType] : null;
              return (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => setSelectedSlotIndex(s.index)}
                  className={`px-2.5 py-2 rounded-lg border text-left text-[11px] transition cursor-pointer ${
                    !open
                      ? 'border-white/5 bg-white/3 text-zinc-600'
                      : selected
                        ? 'border-[#ff9f43] bg-[#ff9f43]/18 text-white'
                        : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex justify-between items-center font-mono text-[10px]">
                    <span>#{s.index + 1}</span>
                    {!open ? <Lock className="w-3 h-3" /> : item ? <span style={{ color: item.color }}>Lv.{s.level}</span> : <span className="text-zinc-500">EMPTY</span>}
                  </div>
                  <div className="truncate font-medium mt-0.5">
                    {!open ? 'Locked Slot' : item ? item.name : 'Open Pad'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Slot Inspector */}
        <div className="rounded-xl bg-black/40 border border-white/10 p-3 flex flex-col gap-2.5">
          <div className="flex justify-between items-center">
            <div>
              <div className="text-[10px] font-mono text-zinc-400">SLOT #{activeSlot.index + 1}</div>
              <div className="text-sm font-semibold text-white">
                {!isUnlocked
                  ? 'Locked — Upgrade Tier'
                  : activeItemDef
                    ? `${activeItemDef.name} (Lv.${activeSlot.level})`
                    : 'Empty Build Pad'}
              </div>
            </div>
            {isUnlocked && activeSlot.itemType && activeSlot.index !== 0 && (
              <button
                type="button"
                onClick={() => clearSlot(activeSlot.index)}
                className="p-1.5 rounded-lg bg-[#ff4d4f]/15 hover:bg-[#ff4d4f]/30 text-[#ff4d4f] cursor-pointer"
                title="Demolish (50% refund)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Upgrade & Recipe Assignment */}
          {isUnlocked && activeItemDef && (
            <>
              <button
                type="button"
                disabled={cash < upgradeCost}
                onClick={() => upgradeSlot(activeSlot.index)}
                className={`w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  cash >= upgradeCost
                    ? 'bg-[#2ed573] text-[#0c0c10] hover:bg-[#4ae88c] cursor-pointer'
                    : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" />
                Upgrade Lv.{activeSlot.level + 1} · ¥{upgradeCost}
              </button>

              {activeItemDef.kind === 'cooking' && (
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 uppercase block mb-1">
                    Assigned Signature Dish
                  </label>
                  <select
                    value={activeSlot.assignedRecipeId ?? ''}
                    onChange={(e) => assignRecipeToSlot(activeSlot.index, e.target.value)}
                    className="w-full bg-black/60 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white outline-none"
                  >
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} (¥{r.unitPrice}{r.reactionVfx ? ` · ${r.reactionVfx}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          {/* Active Adjacency Bonus Readout */}
          {(activeLinks.length > 0 || bonus?.drinkUpsellBonus > 0) && (
            <div className="pt-2 border-t border-white/10 flex flex-col gap-1">
              <div className="text-[10px] font-mono text-zinc-400 flex items-center gap-1">
                <Link2 className="w-3 h-3 text-[#ff9f43]" />
                ACTIVE ADJACENCY SYNERGIES
              </div>
              {activeLinks.map((l, idx) => (
                <div
                  key={idx}
                  className="text-[11px] font-mono px-2 py-1 rounded bg-white/5 border border-white/10"
                  style={{ color: l.color }}
                >
                  #{l.fromSlot + 1} ↔ #{l.toSlot + 1}: {l.label}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Build Catalog (available when unlocked slot selected) */}
        {isUnlocked && (
          <div>
            <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1.5">
              {activeSlot.itemType ? 'Replace With Structure' : 'Build Structure'}
            </div>
            <div className="flex flex-col gap-1.5">
              {SLOT_ITEM_LIST.map((item) => {
                const tierLocked = tier < item.unlockTier;
                const affordable = cash >= item.buildCost && !tierLocked;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!affordable}
                    onClick={() => buildOnSlot(activeSlot.index, item.id)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      tierLocked
                        ? 'opacity-40 border-white/5 bg-white/5 cursor-not-allowed'
                        : affordable
                          ? 'border-white/15 bg-white/6 hover:border-[#ff9f43] hover:bg-[#ff9f43]/12 cursor-pointer'
                          : 'opacity-55 border-white/8 bg-white/4 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold" style={{ color: item.color }}>
                        {item.name}
                      </span>
                      <span className="font-mono text-[#ffbe76]">
                        {tierLocked ? `TIER ${item.unlockTier}` : `¥${item.buildCost}`}
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">{item.description}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!isUnlocked && (
          <div className="p-3 rounded-xl bg-[#ff9f43]/10 border border-[#ff9f43]/30 text-xs text-[#ffbe76]">
            Unlock next alley tier in <strong>Staff & Tiers</strong> ({TIER_UNLOCK_COSTS[Math.min(4, tier + 1)].label}).
          </div>
        )}
      </div>
    </div>
  );
}
