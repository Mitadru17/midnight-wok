import { Flame, Maximize2, Radio, Truck, Volume2, VolumeX } from 'lucide-react';
import { computeAlleyRates, getMaxWokHeat } from '../sim/economy';
import { useGameStore } from '../sim/store';
import { soundEngine } from '../audio/soundEngine';

/**
 * One-key Steam Strip / Dock Mode (D key) — ultra-compact bottom corner ticker
 * using minimal GPU alongside coding sessions.
 */
export function SteamStripOverlay() {
  const cash = useGameStore((s) => s.cash);
  const wokHeat = useGameStore((s) => s.wokHeat);
  const wokHeatCapLevel = useGameStore((s) => s.upgrades.wokHeatCapLevel);
  const vipPending = useGameStore((s) => s.vipPending);
  const vanParked = useGameStore((s) => s.midnightVan.isParked);
  const audio = useGameStore((s) => s.audio);
  const setAudioSettings = useGameStore((s) => s.setAudioSettings);
  const toggleSteamStripMode = useGameStore((s) => s.toggleSteamStripMode);
  const launchVipRush = useGameStore((s) => s.launchVipRush);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const rates = computeAlleyRates(useGameStore.getState(), Date.now());
  const maxHeat = getMaxWokHeat(wokHeatCapLevel);

  return (
    <div className="fixed bottom-4 right-4 z-30 pointer-events-auto">
      <div className="hud-panel rounded-full px-4 py-2 flex items-center gap-3.5 text-xs">
        <span className="font-mono font-bold text-[#ffbe76] tabular-nums">
          ¥{Math.floor(cash).toLocaleString()}
        </span>
        <span className="font-mono text-[#2ed573] tabular-nums">
          +¥{rates.cashPerSec.toFixed(1)}/s
        </span>

        <div className="h-4 w-px bg-white/15" />

        <div className="flex items-center gap-1" title="Wok Heat">
          <Flame className="w-3.5 h-3.5 text-[#ff9f43]" />
          <div className="flex gap-0.5">
            {Array.from({ length: maxHeat }).map((_, i) => (
              <span
                key={i}
                className={`w-1.5 h-3 rounded-xs ${i < wokHeat ? 'bg-[#ff9f43]' : 'bg-white/15'}`}
              />
            ))}
          </div>
        </div>

        {vipPending && (
          <button
            type="button"
            onClick={() => {
              toggleSteamStripMode(false);
              launchVipRush();
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#c084fc]/25 border border-[#c084fc]/60 text-[#e9d5ff] font-mono text-[10px] animate-pulse cursor-pointer"
          >
            <Radio className="w-3 h-3" />
            VIP
          </button>
        )}

        {vanParked && (
          <button
            type="button"
            onClick={() => {
              toggleSteamStripMode(false);
              setActiveDrawer('midnight_van');
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ff9f43]/25 border border-[#ff9f43]/60 text-[#ffbe76] font-mono text-[10px] animate-pulse cursor-pointer"
          >
            <Truck className="w-3 h-3" />
            VAN
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            const next = { ...audio, muted: !audio.muted };
            setAudioSettings({ muted: next.muted });
            soundEngine.applySettings(next);
          }}
          className="text-zinc-300 hover:text-white cursor-pointer"
          title="Toggle Rain Audio"
        >
          {audio.muted ? <VolumeX className="w-3.5 h-3.5 text-[#ff4d4f]" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => toggleSteamStripMode(false)}
          className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 font-mono text-[10px] cursor-pointer"
          title="Expand HUD (D)"
        >
          <Maximize2 className="w-3 h-3" />
          Expand (D)
        </button>
      </div>
    </div>
  );
}
