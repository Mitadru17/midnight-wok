import { CheckCircle2, Lock } from 'lucide-react';
import { FRANCHISE_CITIES, FRANCHISE_CITY_ORDER } from '../sim/data';
import { useGameStore } from '../sim/store';
import { HoverModal } from './HoverModal';

export function FranchiseDrawer() {
  const tier = useGameStore((s) => s.tier);
  const cityId = useGameStore((s) => s.cityId);
  const unlockedCities = useGameStore((s) => s.unlockedCities);
  const franchiseCount = useGameStore((s) => s.franchiseCount);
  const discoveredMutations = useGameStore((s) => s.discoveredMutations);
  const franchiseToCity = useGameStore((s) => s.franchiseToCity);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  return (
    <HoverModal
      seal="都"
      title="Franchise"
      subtitle="Move to a new night-market city for permanent bonuses — keep every recipe, mutation, spice & relic."
      maxWidthClass="max-w-3xl"
      onClose={() => setActiveDrawer(null)}
    >
      <div className="flex flex-col gap-3.5">
        {/* Compact Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0b080b]/60 border border-[#ffb460]/18 text-xs">
          <div className="text-[#dfd3c3]">
            Current: <strong className="text-[#ffd089]">{FRANCHISE_CITIES[cityId].name}</strong>
            <span className="mx-2 text-[#ffb460]/40">·</span>
            Mutations kept: <strong className="text-[#f6efe4]">{discoveredMutations.length}</strong>
            <span className="mx-2 text-[#ffb460]/40">·</span>
            Franchises: <strong className="text-[#f6efe4]">{franchiseCount}</strong>
          </div>
          {tier < 4 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#d9463c]/20 border border-[#ff8a80]/40 text-[#ffb5af] font-mono text-[11px] font-semibold">
              <Lock className="w-3 h-3" />
              Requires Tier 4 (Neon Arcade)
            </span>
          )}
        </div>

        {/* 2×2 City Postcard Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {FRANCHISE_CITY_ORDER.map((cid) => {
            const city = FRANCHISE_CITIES[cid];
            const owned = unlockedCities.includes(cid);
            const current = cityId === cid;
            const canLaunch = tier >= 4 && !current;
            return (
              <div
                key={cid}
                className="relative overflow-hidden rounded-2xl p-4 border flex flex-col justify-between gap-4 min-h-[146px] transition"
                style={{
                  borderColor: current ? city.accentColor : 'rgba(255, 180, 96, 0.2)',
                  background: `linear-gradient(155deg, ${city.accentColor}1c 0%, rgba(18, 12, 16, 0.96) 62%)`,
                  boxShadow: current ? `0 0 24px ${city.accentColor}26` : undefined,
                }}
              >
                {/* Expressive oversized kanji watermark */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute -right-2 -top-3 text-[4.8rem] font-bold leading-none opacity-[0.14]"
                  style={{ color: city.accentColor }}
                >
                  {city.jpLabel}
                </span>

                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-mono font-bold tracking-widest uppercase"
                      style={{ color: city.accentColor }}
                    >
                      {city.jpLabel}
                    </span>
                    {owned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#38d980]/15 border border-[#38d980]/40 text-[#5ef29d] text-[10px] font-mono font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        UNLOCKED
                      </span>
                    )}
                  </div>
                  <div className="font-display text-3xl leading-tight text-[#faf3e6] mt-0.5">
                    {city.name}
                  </div>
                  <div className="inline-block mt-2 px-2.5 py-1 rounded-lg bg-black/45 border border-[#f6efe4]/14 text-xs font-mono text-[#f2e8da]">
                    {city.perkLabel}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canLaunch}
                  onClick={() => franchiseToCity(cid)}
                  className={`relative z-10 w-full py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition ${
                    current
                      ? 'bg-[#f6efe4]/12 text-[#ffd089] border border-[#ffb460]/30'
                      : canLaunch
                        ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] hover:from-[#ffc77c] hover:to-[#f09b40] text-[#1a1008] cursor-pointer active:scale-[0.98]'
                        : 'bg-[#f6efe4]/[0.06] text-[#a39484] border border-[#f6efe4]/10 cursor-not-allowed'
                  }`}
                >
                  {current ? 'Current City' : `Launch ${city.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </HoverModal>
  );
}
