import { Flame, Sparkles, Users, X } from 'lucide-react';
import { STAFF_COSTS, TIER_UNLOCK_COSTS } from '../sim/data';
import {
  getHeatCapUpgradeCost,
  getMaxWokHeat,
  getStaffHireCost,
  getStoveUpgradeCost,
  getWokHeatChargeSeconds,
} from '../sim/economy';
import { useGameStore } from '../sim/store';

export function StaffUpgradesDrawer() {
  const cash = useGameStore((s) => s.cash);
  const streetRep = useGameStore((s) => s.streetRep);
  const tier = useGameStore((s) => s.tier);
  const staff = useGameStore((s) => s.staff);
  const upgrades = useGameStore((s) => s.upgrades);

  const hireStaff = useGameStore((s) => s.hireStaff);
  const upgradeStove = useGameStore((s) => s.upgradeStove);
  const upgradeWokHeatCap = useGameStore((s) => s.upgradeWokHeatCap);
  const unlockNextTier = useGameStore((s) => s.unlockNextTier);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const nextTier = tier < 4 ? tier + 1 : null;
  const nextTierReq = nextTier ? TIER_UNLOCK_COSTS[nextTier] : null;
  const stoveCost = getStoveUpgradeCost(upgrades.stoveLevel);
  const capCost = getHeatCapUpgradeCost(upgrades.wokHeatCapLevel);
  const chargeSec = getWokHeatChargeSeconds(upgrades.stoveLevel, upgrades.relics);
  const maxHeat = getMaxWokHeat(upgrades.wokHeatCapLevel);

  return (
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[380px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Staff & Expansion</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-4">
        {/* Tier Expansion Card */}
        <div className="rounded-xl bg-[#ff9f43]/10 border border-[#ff9f43]/35 p-3">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] font-mono uppercase text-[#ffbe76]">Current Alley Tier</span>
            <span className="font-mono text-xs font-bold text-[#facc15]">TIER {tier}/4</span>
          </div>
          <div className="font-display text-2xl text-white">{TIER_UNLOCK_COSTS[tier].label}</div>
          <div className="text-[11px] font-mono text-zinc-300 mt-1">
            {TIER_UNLOCK_COSTS[tier].slotsUnlocked} slots · {TIER_UNLOCK_COSTS[tier].maxMixSteps}-step mixing
          </div>

          {nextTier && nextTierReq ? (
            <button
              type="button"
              disabled={cash < nextTierReq.cash || streetRep < nextTierReq.rep}
              onClick={unlockNextTier}
              className={`mt-3 w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                cash >= nextTierReq.cash && streetRep >= nextTierReq.rep
                  ? 'bg-[#ff9f43] text-[#0c0c10] hover:bg-[#ffb467] cursor-pointer'
                  : 'bg-white/10 text-zinc-500 cursor-not-allowed'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Unlock T{nextTier}: {nextTierReq.label} (¥{nextTierReq.cash} · {nextTierReq.rep} Rep)
            </button>
          ) : (
            <div className="mt-2 text-[11px] font-mono text-[#2ed573]">
              Neon Arcade unlocked! Franchise New City available.
            </div>
          )}
        </div>

        {/* Staff Hiring */}
        <div>
          <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1.5">AFK Syndicate Crew</div>
          <div className="flex flex-col gap-2">
            {(['prepCooks', 'wokChefs', 'scooterCouriers'] as const).map((kind) => {
              const info = STAFF_COSTS[kind];
              const count = staff[kind];
              const cost = getStaffHireCost(kind, count);
              return (
                <div key={kind} className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {info.label} <span className="font-mono text-[#ffbe76] ml-1">×{count}</span>
                    </div>
                    <div className="text-[10px] text-zinc-400">{info.effect}</div>
                  </div>
                  <button
                    type="button"
                    disabled={cash < cost}
                    onClick={() => hireStaff(kind)}
                    className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold transition ${
                      cash >= cost
                        ? 'bg-[#2ed573] text-[#0c0c10] hover:bg-[#49e78a] cursor-pointer'
                        : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    ¥{cost}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Stove & Wok Heat Upgrades */}
        <div>
          <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1.5 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#ff4d4f]" /> Wok Heat Burners
          </div>
          <div className="flex flex-col gap-2">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Jet Stove Speed (Lv.{upgrades.stoveLevel})</div>
                <div className="text-[10px] font-mono text-zinc-400">1 charge / {chargeSec}s</div>
              </div>
              <button
                type="button"
                disabled={cash < stoveCost}
                onClick={upgradeStove}
                className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold ${
                  cash >= stoveCost ? 'bg-[#ff9f43] text-[#0c0c10] cursor-pointer' : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                }`}
              >
                ¥{stoveCost}
              </button>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Wok Heat Tank ({maxHeat}/8)</div>
                <div className="text-[10px] font-mono text-zinc-400">Store more charges while coding</div>
              </div>
              <button
                type="button"
                disabled={upgrades.wokHeatCapLevel >= 3 || cash < capCost}
                onClick={upgradeWokHeatCap}
                className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold ${
                  upgrades.wokHeatCapLevel >= 3
                    ? 'bg-white/10 text-[#2ed573]'
                    : cash >= capCost
                      ? 'bg-[#ff9f43] text-[#0c0c10] cursor-pointer'
                      : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                }`}
              >
                {upgrades.wokHeatCapLevel >= 3 ? 'MAX' : `¥${capCost}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
