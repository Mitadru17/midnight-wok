import { CheckCircle2, Globe, Lock, X } from 'lucide-react';
import { FRANCHISE_CITIES, FRANCHISE_CITY_ORDER } from '../sim/data';
import { useGameStore } from '../sim/store';

export function FranchiseDrawer() {
  const tier = useGameStore((s) => s.tier);
  const cityId = useGameStore((s) => s.cityId);
  const unlockedCities = useGameStore((s) => s.unlockedCities);
  const franchiseCount = useGameStore((s) => s.franchiseCount);
  const discoveredMutations = useGameStore((s) => s.discoveredMutations);
  const franchiseToCity = useGameStore((s) => s.franchiseToCity);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  return (
    <div className="fixed top-20 bottom-20 left-3 z-30 w-[390px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl flex flex-col overflow-hidden pointer-events-auto">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#ff9f43]" />
          <h2 className="font-display text-2xl tracking-wide text-[#fff3e0]">Franchise New City</h2>
        </div>
        <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-3">
        <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-xs text-zinc-300">
          Franchising resets cash, stalls, and tier back to Tokyo-1 style startup while <strong>keeping your Recipe Grimoire ({discoveredMutations.length} mutations), Recipes, Unlocked Ingredients & Relics</strong>, plus permanent city multipliers.
          <div className="font-mono text-[10px] text-[#ffbe76] mt-1.5">
            Active City: {FRANCHISE_CITIES[cityId].name} · Franchises completed: {franchiseCount}
          </div>
        </div>

        {tier < 4 && (
          <div className="rounded-xl bg-[#ff4d4f]/12 border border-[#ff4d4f]/35 p-3 flex items-center gap-2 text-xs text-red-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Reach Tier 4 (Neon Arcade) to launch your next city franchise.</span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {FRANCHISE_CITY_ORDER.map((cid) => {
            const city = FRANCHISE_CITIES[cid];
            const owned = unlockedCities.includes(cid);
            const current = cityId === cid;
            return (
              <div
                key={cid}
                className="rounded-xl p-3 border bg-white/5 flex items-center justify-between gap-2"
                style={{ borderColor: current ? city.accentColor : 'rgba(255,255,255,0.1)' }}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xl" style={{ color: city.accentColor }}>
                      {city.jpLabel} {city.name}
                    </span>
                    {owned && <CheckCircle2 className="w-3.5 h-3.5 text-[#2ed573]" />}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-300 mt-0.5">{city.perkLabel}</div>
                </div>

                <button
                  type="button"
                  disabled={tier < 4 || current}
                  onClick={() => franchiseToCity(cid)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    current
                      ? 'bg-white/10 text-[#ffbe76]'
                      : tier >= 4
                        ? 'bg-[#ff9f43] text-[#0c0c10] hover:bg-[#ffb56a] cursor-pointer'
                        : 'bg-white/10 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  {current ? 'ACTIVE' : 'MOVE'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
