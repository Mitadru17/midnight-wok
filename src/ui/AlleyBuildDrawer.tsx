import { useMemo } from 'react';
import {
  ArrowUpCircle,
  Bike,
  Blend,
  CupSoda,
  Flame,
  Lamp,
  Link2,
  Lock,
  Plus,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { evaluateAlleySynergies } from '../sim/adjacency';
import {
  getUnlockedSlotCount,
  SLOT_ITEM_LIST,
  SLOT_ITEMS,
  TIER_UNLOCK_COSTS,
} from '../sim/data';
import { buildRecipesMap, getSlotUpgradeCost } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { SlotItemType } from '../sim/types';
import { HoverModal } from './HoverModal';

function getSlotIcon(itemType: SlotItemType) {
  switch (itemType) {
    case 'drink_bar':
      return CupSoda;
    case 'lantern_arch':
      return Lamp;
    case 'scooter_pad':
      return Bike;
    case 'auto_mixer':
      return Blend;
    case 'skewer_grill':
    case 'wok_station':
      return Flame;
    default:
      return UtensilsCrossed;
  }
}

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
  const upgradeCost = activeSlot.itemType
    ? getSlotUpgradeCost(activeSlot.itemType, activeSlot.level)
    : 0;

  const { slotBonuses, synergyLinks } = useMemo(
    () => evaluateAlleySynergies(slots, buildRecipesMap(recipes)),
    [slots, recipes],
  );

  const activeLinks = synergyLinks.filter(
    (l) => l.fromSlot === activeSlot.index || l.toSlot === activeSlot.index,
  );
  const bonus = slotBonuses[activeSlot.index];

  const synergySlotSet = useMemo(() => {
    const set = new Set<number>();
    for (const l of synergyLinks) {
      set.add(l.fromSlot);
      set.add(l.toSlot);
    }
    return set;
  }, [synergyLinks]);

  const rows = [0, 1, 2, 3, 4, 5];

  const renderSlotTile = (slotIdx: number) => {
    const s = slots[slotIdx];
    const open = s.index < unlockedCount;
    const selected = s.index === activeSlot.index;
    const item = s.itemType ? SLOT_ITEMS[s.itemType] : null;
    const hasSynergy = synergySlotSet.has(s.index);
    const Icon = item ? getSlotIcon(item.id) : null;

    return (
      <button
        key={s.index}
        type="button"
        onClick={() => setSelectedSlotIndex(s.index)}
        className={`relative px-2 py-2 rounded-xl border text-left transition cursor-pointer active:scale-95 min-w-0 ${
          !open
            ? selected
              ? 'border-[#ffb460]/50 bg-[#f6efe4]/[0.05] text-[#c3b4a2]'
              : 'border-[#f6efe4]/[0.07] bg-[#f6efe4]/[0.02] text-[#9b8c7c] hover:bg-[#f6efe4]/[0.05]'
            : selected
              ? 'border-[#ffd089] bg-[#ffb460]/22 text-[#fff8ee] shadow-[0_0_16px_rgba(255,180,96,0.22)]'
              : 'border-[#ffb460]/18 bg-[#f6efe4]/[0.04] text-[#ede2d3] hover:border-[#ffb460]/45 hover:bg-[#ffb460]/10'
        }`}
      >
        {hasSynergy && (
          <span
            title="Synergy Active"
            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#facc15] ring-2 ring-[#161013] shadow-[0_0_8px_#facc15]"
          />
        )}

        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[11px] font-bold text-[#ffd089]">
            #{s.index + 1}
          </span>
          {!open ? (
            <Lock className="w-3 h-3 text-[#9b8c7c]" />
          ) : item ? (
            <span
              className="font-mono text-[10px] font-bold px-1 rounded bg-black/45"
              style={{ color: item.color }}
            >
              L{s.level}
            </span>
          ) : (
            <Plus className="w-3.5 h-3.5 text-[#cec0ae]" />
          )}
        </div>

        <div className="flex items-center gap-1.5 mt-1 min-w-0">
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: item?.color }} />}
          <span className="text-[11px] font-semibold truncate">
            {!open ? 'Locked' : item ? item.name.replace('Matcha / ', '').replace('Dispatch ', '') : 'Empty'}
          </span>
        </div>
      </button>
    );
  };

  return (
    <HoverModal
      seal="街"
      title="Alley Build"
      subtitle={`Two lantern lanes · ${unlockedCount}/12 pads open · Place utilities beside stalls for golden synergies.`}
      maxWidthClass="max-w-3xl"
      onClose={() => setActiveDrawer(null)}
      bodyClassName="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-[296px_1fr]"
    >
      {/* Left Column: Visual Alley Lane Map */}
      <div className="p-4 md:overflow-y-auto md:border-r border-[#ffb460]/12 bg-[#0b080b]/35">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#cec0ae] mb-2">
          <span>West Lane</span>
          <span className="text-[#ffd089]">Alley</span>
          <span>East Lane</span>
        </div>

        <div className="relative flex flex-col gap-2">
          {rows.map((row) => {
            const leftIdx = row * 2;
            const rightIdx = row * 2 + 1;
            const rowLinked = synergyLinks.some(
              (l) =>
                (l.fromSlot === leftIdx && l.toSlot === rightIdx) ||
                (l.fromSlot === rightIdx && l.toSlot === leftIdx),
            );
            return (
              <div key={row} className="grid grid-cols-[1fr_20px_1fr] items-center gap-1">
                {renderSlotTile(leftIdx)}
                <div className="relative h-full flex items-center justify-center">
                  <div className="absolute inset-y-[-6px] w-[2px] alley-road-strip opacity-70" />
                  {rowLinked && (
                    <span className="relative z-10 w-3.5 h-3.5 rounded-full bg-[#facc15]/25 border border-[#facc15] flex items-center justify-center shadow-[0_0_8px_rgba(250,204,21,0.65)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#facc15]" />
                    </span>
                  )}
                </div>
                {renderSlotTile(rightIdx)}
              </div>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#ffb460]/12 flex items-center justify-center gap-2 text-[11px] text-[#cec0ae]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#facc15] shadow-[0_0_6px_#facc15]" />
          <span>Gold dot = active adjacency synergy</span>
        </div>
      </div>

      {/* Right Column: Selected Slot Inspector */}
      <div className="p-4 flex flex-col gap-3.5 md:overflow-y-auto">
        {/* Inspector Header */}
        <div className="rounded-2xl border border-[#ffb460]/25 bg-gradient-to-b from-[#1e1518]/90 to-[#120d11]/90 p-3.5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-mono font-semibold text-[#ffd089]">
                SLOT #{activeSlot.index + 1}
              </div>
              <div className="font-display text-2xl leading-tight text-[#faf3e6] truncate">
                {!isUnlocked
                  ? 'Locked Build Pad'
                  : activeItemDef
                    ? `${activeItemDef.name} · Lv.${activeSlot.level}`
                    : 'Empty Lantern Pad'}
              </div>
            </div>
            {isUnlocked && activeSlot.itemType && activeSlot.index !== 0 && (
              <button
                type="button"
                onClick={() => clearSlot(activeSlot.index)}
                className="p-2 rounded-xl bg-[#d9463c]/20 hover:bg-[#d9463c]/40 border border-[#ff8a80]/30 text-[#ff9990] cursor-pointer transition"
                title="Demolish (50% refund)"
                aria-label="Demolish slot"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isUnlocked && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#ffb460]/12 border border-[#ffb460]/35 text-xs text-[#ffe1b3]">
              <span>
                Opens at <strong>{TIER_UNLOCK_COSTS[Math.min(4, tier + 1)].label}</strong> (Tier{' '}
                {Math.min(4, tier + 1)})
              </span>
              <button
                type="button"
                onClick={() => setActiveDrawer('staff')}
                className="px-2.5 py-1 rounded-lg bg-[#ffb460] text-[#1a1008] font-bold text-[11px] cursor-pointer shrink-0 hover:bg-[#ffc67d] transition"
              >
                Staff & Tiers
              </button>
            </div>
          )}

          {isUnlocked && activeItemDef && (
            <>
              <button
                type="button"
                disabled={cash < upgradeCost}
                onClick={() => upgradeSlot(activeSlot.index)}
                className={`w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition ${
                  cash >= upgradeCost
                    ? 'bg-gradient-to-b from-[#49e38f] to-[#28b967] hover:from-[#64ec9f] hover:to-[#34cc75] text-[#091c11] shadow-[0_6px_18px_rgba(56,217,128,0.28)] cursor-pointer active:scale-[0.98]'
                    : 'bg-[#f6efe4]/[0.07] text-[#a39484] border border-[#f6efe4]/10 cursor-not-allowed'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" />
                Upgrade Lv.{activeSlot.level + 1} · ¥{upgradeCost.toLocaleString()}
              </button>

              {activeItemDef.kind === 'cooking' && (
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#cec0ae] mb-1.5">
                    Serve Recipe
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recipes.map((r) => {
                      const active = activeSlot.assignedRecipeId === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => assignRecipeToSlot(activeSlot.index, r.id)}
                          className={`px-2.5 py-1.5 rounded-xl border text-left text-xs transition cursor-pointer active:scale-95 ${
                            active
                              ? 'border-[#ffd089] bg-[#ffb460]/22 text-[#fff8ee] font-semibold'
                              : 'border-[#ffb460]/18 bg-[#f6efe4]/[0.04] text-[#dfd3c3] hover:border-[#ffb460]/45 hover:bg-[#ffb460]/10'
                          }`}
                        >
                          <span>{r.name}</span>
                          <span className="font-mono text-[11px] text-[#ffd089] ml-1.5 tabular-nums">
                            ¥{r.unitPrice}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Active Synergies Tags */}
          {(activeLinks.length > 0 || (bonus?.drinkUpsellBonus ?? 0) > 0) && (
            <div className="pt-2.5 border-t border-[#ffb460]/15 flex flex-col gap-1.5">
              <div className="text-[11px] font-mono font-semibold text-[#ffd089] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                ACTIVE SYNERGIES
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeLinks.map((l, idx) => (
                  <span
                    key={idx}
                    className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-black/45 border"
                    style={{ color: l.color, borderColor: `${l.color}55` }}
                  >
                    #{l.fromSlot + 1} ↔ #{l.toSlot + 1}: {l.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Build / Replace Catalog */}
        {isUnlocked && (
          <section>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#cec0ae] mb-2">
              {activeSlot.itemType ? 'Replace With Structure' : 'Build On This Pad'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SLOT_ITEM_LIST.map((item) => {
                const tierLocked = tier < item.unlockTier;
                const affordable = cash >= item.buildCost && !tierLocked;
                const Icon = getSlotIcon(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!affordable}
                    onClick={() => buildOnSlot(activeSlot.index, item.id)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      tierLocked
                        ? 'opacity-45 border-[#f6efe4]/10 bg-[#f6efe4]/[0.02] cursor-not-allowed'
                        : affordable
                          ? 'border-[#ffb460]/22 bg-[#f6efe4]/[0.04] hover:border-[#ffd089]/75 hover:bg-[#ffb460]/12 cursor-pointer active:scale-95'
                          : 'opacity-60 border-[#f6efe4]/10 bg-[#f6efe4]/[0.03] cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: item.color }} />
                        <span className="text-xs font-semibold truncate" style={{ color: item.color }}>
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#ffd089] shrink-0 tabular-nums">
                        {tierLocked ? `T${item.unlockTier}` : `¥${item.buildCost}`}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-[#cfc2b1] mt-1">
                      {item.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </HoverModal>
  );
}
