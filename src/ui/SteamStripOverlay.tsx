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
      <div className="lacquer-panel rounded-full px-4 py-2 flex items-center gap-3 text-xs">
        <span className="font-mono font-bold text-[#ffd089] tabular-nums">
          ¥{Math.floor(cash).toLocaleString()}
        </span>
        <span className="font-mono font-semibold text-[#38d980] tabular-nums">
          +¥{rates.cashPerSec.toFixed(1)}/s
        </span>

        <div className="h-4 w-px bg-[#ffb460]/20" />

        <div className="flex items-center gap-1" title="Wok Heat">
          <Flame className="w-3.5 h-3.5 text-[#ffb460]" />
          <div className="flex gap-0.5">
            {Array.from({ length: maxHeat }).map((_, i) => (
              <span
                key={i}
                className={`w-1.5 h-3 rounded-xs ${i < wokHeat ? 'bg-gradient-to-t from-[#d9463c] to-[#ffd089]' : 'bg-[#f6efe4]/15'}`}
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
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#c084fc]/25 border border-[#d8b4fe]/60 text-[#f3e8ff] font-mono text-[11px] font-semibold animate-pulse cursor-pointer"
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
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d9463c]/30 border border-[#ffb460]/60 text-[#ffd089] font-mono text-[11px] font-semibold animate-pulse cursor-pointer"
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
          className="text-[#e3d7c7] hover:text-white cursor-pointer"
          title="Toggle Rain Audio"
          aria-label="Toggle Rain Audio"
        >
          {audio.muted ? <VolumeX className="w-3.5 h-3.5 text-[#ff6b63]" /> : <Volume2 className="w-3.5 h-3.5 text-[#ffd089]" />}
        </button>

        <button
          type="button"
          onClick={() => toggleSteamStripMode(false)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ffb460]/18 hover:bg-[#ffb460]/30 border border-[#ffb460]/35 text-[#ffd089] font-mono text-[11px] font-semibold cursor-pointer transition"
          title="Expand HUD (D)"
        >
          <Maximize2 className="w-3 h-3" />
          Expand (D)
        </button>
      </div>
    </div>
  );
}
