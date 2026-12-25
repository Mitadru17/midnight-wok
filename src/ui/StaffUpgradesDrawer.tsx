import { CheckCircle2, Flame, Sparkles, Users } from 'lucide-react';
import { STAFF_COSTS, TIER_UNLOCK_COSTS } from '../sim/data';
import {
  getHeatCapUpgradeCost,
  getMaxWokHeat,
  getStaffHireCost,
  getStoveUpgradeCost,
  getWokHeatChargeSeconds,
} from '../sim/economy';
import { useGameStore } from '../sim/store';
import { HoverModal } from './HoverModal';

function LevelPips({ filled, total }: { filled: number; total: number }) {
  return (
    <div className="flex items-center gap-1" aria-hidden="true">
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`w-2 h-2 rounded-full transition ${
            i < filled
              ? 'bg-[#ffd089] shadow-[0_0_6px_rgba(255,180,96,0.75)]'
              : 'bg-[#f6efe4]/15'
          }`}
        />
      ))}
    </div>
  );
}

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

  const cashPct = nextTierReq ? Math.min(100, Math.round((cash / Math.max(1, nextTierReq.cash)) * 100)) : 100;
  const repPct = nextTierReq ? Math.min(100, Math.round((streetRep / Math.max(1, nextTierReq.rep)) * 100)) : 100;
  const canUnlockTier = Boolean(nextTierReq && cash >= nextTierReq.cash && streetRep >= nextTierReq.rep);

  return (
    <HoverModal
      seal="組"
      title="Staff & Tiers"
      subtitle="Hire your AFK kitchen crew, tune wok burners, and expand the alley."
      maxWidthClass="max-w-3xl"
      onClose={() => setActiveDrawer(null)}
      bodyClassName="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr]"
    >
      {/* Left Column: Crew Hiring + Kitchen Upgrades */}
      <div className="p-4 flex flex-col gap-4 md:overflow-y-auto md:border-r border-[#ffb460]/12">
        <section>
          <div className="flex items-center gap-2 mb-2">
            <Users className="w-3.5 h-3.5 text-[#ffb460]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8dccb]">
              Hire Crew
            </h3>
          </div>
          <div className="flex flex-col gap-2">
            {(['prepCooks', 'wokChefs', 'scooterCouriers'] as const).map((kind) => {
              const info = STAFF_COSTS[kind];
              const count = staff[kind];
              const cost = getStaffHireCost(kind, count);
              const affordable = cash >= cost;
              return (
                <div
                  key={kind}
                  className="lacquer-card rounded-2xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#faf3e6]">{info.label}</span>
                      <span className="font-mono text-xs font-bold text-[#ffd089] tabular-nums">
                        ×{count}
                      </span>
                      <LevelPips filled={Math.min(6, count)} total={6} />
                    </div>
                    <p className="text-xs text-[#cfc2b1] mt-0.5">{info.effect}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => hireStaff(kind)}
                    className={`px-3.5 py-2 rounded-xl font-mono text-xs font-bold shrink-0 tabular-nums transition ${
                      affordable
                        ? 'bg-gradient-to-b from-[#49e38f] to-[#28b967] hover:from-[#64ec9f] hover:to-[#34cc75] text-[#091c11] shadow-[0_4px_14px_rgba(56,217,128,0.25)] cursor-pointer active:scale-95'
                        : 'bg-[#f6efe4]/[0.07] text-[#a39484] cursor-not-allowed'
                    }`}
                  >
                    ¥{cost.toLocaleString()}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <div className="flex items-center gap-2 mb-2">
            <Flame className="w-3.5 h-3.5 text-[#ff7661]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#e8dccb]">
              Kitchen Burners
            </h3>
          </div>
          <div className="flex flex-col gap-2">
            <div className="lacquer-card rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-[#faf3e6]">Jet Stove Speed</span>
                  <span className="font-mono text-xs font-bold text-[#ffd089]">
                    Lv.{upgrades.stoveLevel}
                  </span>
                </div>
                <p className="text-xs font-mono text-[#cfc2b1] mt-0.5 tabular-nums">
                  1 Wok Heat every {chargeSec}s
                </p>
              </div>
              <button
                type="button"
                disabled={cash < stoveCost}
                onClick={upgradeStove}
                className={`px-3.5 py-2 rounded-xl font-mono text-xs font-bold shrink-0 tabular-nums transition ${
                  cash >= stoveCost
                    ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] cursor-pointer active:scale-95'
                    : 'bg-[#f6efe4]/[0.07] text-[#a39484] cursor-not-allowed'
                }`}
              >
                ¥{stoveCost.toLocaleString()}
              </button>
            </div>

            <div className="lacquer-card rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-[#faf3e6]">Wok Heat Tank</span>
                  <LevelPips filled={upgrades.wokHeatCapLevel} total={3} />
                </div>
                <p className="text-xs font-mono text-[#cfc2b1] mt-0.5 tabular-nums">
                  Holds up to {maxHeat} / 8 charges while AFK
                </p>
              </div>
              <button
                type="button"
                disabled={upgrades.wokHeatCapLevel >= 3 || cash < capCost}
                onClick={upgradeWokHeatCap}
                className={`px-3.5 py-2 rounded-xl font-mono text-xs font-bold shrink-0 tabular-nums transition ${
                  upgrades.wokHeatCapLevel >= 3
                    ? 'bg-[#38d980]/15 border border-[#38d980]/40 text-[#5ef29d]'
                    : cash >= capCost
                      ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] cursor-pointer active:scale-95'
                      : 'bg-[#f6efe4]/[0.07] text-[#a39484] cursor-not-allowed'
                }`}
              >
                {upgrades.wokHeatCapLevel >= 3 ? 'MAX' : `¥${capCost.toLocaleString()}`}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Right Column: Next Alley Tier Hero Card */}
      <div className="p-4 flex flex-col justify-between gap-3 bg-gradient-to-b from-[#ffb460]/[0.06] to-[#0a0709]/45 md:overflow-y-auto">
        <div className="rounded-2xl border border-[#ffb460]/35 bg-gradient-to-b from-[#25181a]/95 to-[#140e12]/95 p-4 flex flex-col gap-3 shadow-[inset_0_1px_0_rgba(255,224,178,0.16)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#ffd089]">
              Current Alley Tier
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#ffb460]/20 border border-[#ffb460]/45 font-mono text-[11px] font-bold text-[#ffd089]">
              TIER {tier}/4
            </span>
          </div>

          <div>
            <div className="font-display text-3xl leading-none text-[#faf3e6]">
              {TIER_UNLOCK_COSTS[tier].label}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="px-2 py-0.5 rounded-md bg-black/40 border border-[#ffb460]/20 text-[11px] font-mono text-[#e8dccb]">
                {TIER_UNLOCK_COSTS[tier].slotsUnlocked} open pads
              </span>
              <span className="px-2 py-0.5 rounded-md bg-black/40 border border-[#ffb460]/20 text-[11px] font-mono text-[#e8dccb]">
                {TIER_UNLOCK_COSTS[tier].maxMixSteps}-step spice mix
              </span>
            </div>
          </div>

          {nextTier && nextTierReq ? (
            <div className="pt-3 border-t border-[#ffb460]/18 flex flex-col gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#cec0ae]">
                  Next Expansion · Tier {nextTier}
                </div>
                <div className="font-display text-2xl text-[#ffd089] mt-0.5">
                  {nextTierReq.label}
                </div>
                <div className="text-xs text-[#dfd3c3] mt-1">
                  Unlocks <strong>{nextTierReq.slotsUnlocked} alley pads</strong> and{' '}
                  <strong>{nextTierReq.maxMixSteps}-step mixing</strong>.
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div>
                  <div className="flex justify-between text-[11px] font-mono mb-1">
                    <span className="text-[#cec0ae]">CASH</span>
                    <span className={cash >= nextTierReq.cash ? 'text-[#5ef29d] font-bold' : 'text-[#f6efe4]'}>
                      ¥{Math.floor(cash).toLocaleString()} / ¥{nextTierReq.cash.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#f6efe4]/10 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#ff9f43] to-[#ffd089] transition-all duration-300"
                      style={{ width: `${cashPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-mono mb-1">
                    <span className="text-[#cec0ae]">STREET REP</span>
                    <span className={streetRep >= nextTierReq.rep ? 'text-[#5ef29d] font-bold' : 'text-[#f6efe4]'}>
                      {Math.floor(streetRep)} / {nextTierReq.rep}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#f6efe4]/10 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#d9463c] to-[#ff9f43] transition-all duration-300"
                      style={{ width: `${repPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!canUnlockTier}
                onClick={unlockNextTier}
                className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition ${
                  canUnlockTier
                    ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] shadow-[0_6px_22px_rgba(255,159,67,0.38)] cursor-pointer active:scale-[0.98]'
                    : 'bg-[#f6efe4]/[0.07] text-[#a39484] border border-[#f6efe4]/10 cursor-not-allowed'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                Unlock {nextTierReq.label}
              </button>
            </div>
          ) : (
            <div className="pt-3 border-t border-[#38d980]/25 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#5ef29d]">
                <CheckCircle2 className="w-4 h-4" />
                Neon Arcade Complete!
              </div>
              <p className="text-xs text-[#dfd3c3]">
                Your alley is at peak tier. Expand to a new city and keep every recipe & mutation forever.
              </p>
              <button
                type="button"
                onClick={() => setActiveDrawer('franchise')}
                className="w-full py-2.5 rounded-xl bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] text-[#1a1008] font-bold text-sm cursor-pointer hover:from-[#ffc77c] transition"
              >
                Open Franchise Map
              </button>
            </div>
          )}
        </div>
      </div>
    </HoverModal>
  );
}
