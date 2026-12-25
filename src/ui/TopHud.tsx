import { useState } from 'react';
import {
  Camera,
  Flame,
  Minimize2,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FRANCHISE_CITIES, TIER_UNLOCK_COSTS } from '../sim/data';
import { computeAlleyRates, getMaxWokHeat, getWokHeatChargeSeconds } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { CameraPreset } from '../sim/types';
import { soundEngine } from '../audio/soundEngine';

const CAM_LABELS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'overview', label: 'Alley' },
  { id: 'wok', label: 'Wok' },
  { id: 'street', label: 'Street' },
  { id: 'grid', label: 'Grid' },
];

export function TopHud() {
  const cash = useGameStore((s) => s.cash);
  const streetRep = useGameStore((s) => s.streetRep);
  const nextVipMilestoneRep = useGameStore((s) => s.nextVipMilestoneRep);
  const wokHeat = useGameStore((s) => s.wokHeat);
  const wokHeatProgressSec = useGameStore((s) => s.wokHeatProgressSec);
  const stoveLevel = useGameStore((s) => s.upgrades.stoveLevel);
  const wokHeatCapLevel = useGameStore((s) => s.upgrades.wokHeatCapLevel);
  const relics = useGameStore((s) => s.upgrades.relics);
  const tier = useGameStore((s) => s.tier);
  const cityId = useGameStore((s) => s.cityId);
  const vipPending = useGameStore((s) => s.vipPending);
  const viralQueueEndsAt = useGameStore((s) => s.viralQueueEndsAt);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const audio = useGameStore((s) => s.audio);

  const launchVipRush = useGameStore((s) => s.launchVipRush);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const toggleSteamStripMode = useGameStore((s) => s.toggleSteamStripMode);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const setAudioSettings = useGameStore((s) => s.setAudioSettings);

  const [audioOpen, setAudioOpen] = useState(false);

  const stateSnap = useGameStore.getState();
  const rates = computeAlleyRates(stateSnap, Date.now());
  const maxHeat = getMaxWokHeat(wokHeatCapLevel);
  const chargeSec = getWokHeatChargeSeconds(stoveLevel, relics);
  const repPct = Math.min(100, Math.round((streetRep / Math.max(1, nextVipMilestoneRep)) * 100));
  const viralLeft = Math.max(0, Math.round((viralQueueEndsAt - Date.now()) / 1000));
  const city = FRANCHISE_CITIES[cityId];

  const handleToggleMute = () => {
    soundEngine.unlock();
    const next = { ...audio, muted: !audio.muted };
    setAudioSettings({ muted: next.muted });
    soundEngine.applySettings(next);
  };

  return (
    <div className="fixed top-3 left-3 right-3 z-20 flex items-start justify-between gap-2 pointer-events-none">
      {/* Left Cluster: Cash/City/Rep Pill + Adjacent VIP Wok Heat Flame Pill */}
      <div className="flex items-center gap-2 pointer-events-auto min-w-0">
        {/* Main Treasury & Rep Pill */}
        <div className="lacquer-panel rounded-2xl px-3.5 py-2 flex items-center gap-3.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold leading-none text-[#ffd089] tabular-nums drop-shadow-[0_0_8px_rgba(255,180,96,0.28)]">
                ¥{Math.floor(cash).toLocaleString()}
              </span>
              <span className="font-mono text-xs font-semibold text-[#38d980] tabular-nums">
                +¥{rates.cashPerSec.toFixed(1)}/s
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] leading-tight text-[#cec0ae] mt-1 whitespace-nowrap">
              <span className="font-semibold text-[#ffb460]">
                {city.jpLabel} {city.name}
              </span>
              <span className="text-[#ffb460]/40">·</span>
              <span>T{tier} {TIER_UNLOCK_COSTS[tier].label}</span>
            </div>
          </div>

          <div className="h-8 w-px bg-[#ffb460]/18 shrink-0" />

          {/* Slim Rep Progress */}
          <div className="w-24 sm:w-28 shrink-0">
            <div className="flex justify-between items-baseline text-[11px] font-mono leading-none mb-1.5">
              <span className="text-[#cec0ae] tracking-wider">REP</span>
              <span className="text-[#f6efe4] font-semibold tabular-nums">{Math.floor(streetRep)}</span>
            </div>
            <div className="h-1.5 bg-[#f6efe4]/10 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#d9463c] via-[#ff9f43] to-[#ffd089] transition-all duration-300"
                style={{ width: `${repPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Adjacent VIP / Wok Heat Flame Pill */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playFlameWhoosh();
            launchVipRush();
          }}
          title="Click to spend 2 Wok Heat and launch 40s VIP Critic Rush"
          className={`lacquer-panel rounded-2xl px-3 py-2 flex items-center gap-2.5 transition cursor-pointer active:scale-95 shrink-0 ${
            vipPending
              ? 'border-[#d8b4fe]/85 bg-gradient-to-r from-[#3b1c48]/95 to-[#241320]/95 animate-pulse-lantern'
              : wokHeat >= 2
                ? 'border-[#ffb460]/70 hover:border-[#ffd089] hover:bg-[#ff9f43]/15'
                : 'hover:border-[#ffb460]/45'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
              vipPending
                ? 'bg-[#c084fc]/25 border-[#d8b4fe]/60 text-[#f3e8ff]'
                : wokHeat >= 2
                  ? 'bg-gradient-to-t from-[#d9463c]/40 to-[#ff9f43]/25 border-[#ffb460]/60 text-[#ffd089]'
                  : 'bg-[#f6efe4]/[0.05] border-[#ffb460]/20 text-[#cec0ae]'
            }`}
          >
            <Flame className="w-4 h-4" />
          </div>
          <div className="flex flex-col items-start">
            <div className="flex items-center gap-1">
              {Array.from({ length: maxHeat }).map((_, i) => (
                <span
                  key={i}
                  className={`w-2 h-3 rounded-[3px] transition-all ${
                    i < wokHeat
                      ? 'bg-gradient-to-t from-[#d9463c] via-[#ff9f43] to-[#ffe09e] shadow-[0_0_6px_rgba(255,159,67,0.7)]'
                      : 'bg-[#f6efe4]/12'
                  }`}
                />
              ))}
            </div>
            <span
              className={`text-[11px] font-mono font-semibold leading-none mt-1 tabular-nums whitespace-nowrap ${
                vipPending
                  ? 'text-[#f3e8ff]'
                  : wokHeat >= 2
                    ? 'text-[#ffd089]'
                    : 'text-[#cec0ae]'
              }`}
            >
              {vipPending
                ? 'VIP READY'
                : wokHeat >= maxHeat
                  ? 'HEAT MAX'
                  : `VIP ${wokHeat}/2 · ${Math.max(0, Math.round(chargeSec - wokHeatProgressSec))}s`}
            </span>
          </div>
        </button>

        {viralLeft > 0 && (
          <div className="lacquer-panel rounded-2xl flex items-center gap-1.5 px-3 py-2 border-[#38d980]/55 text-[#5ef29d] text-xs font-mono font-semibold tabular-nums whitespace-nowrap shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
            <span>VIRAL 3x · {Math.floor(viralLeft / 60)}:{String(viralLeft % 60).padStart(2, '0')}</span>
          </div>
        )}
      </div>

      {/* Right Cluster: Camera Switcher, Audio, Steam Strip (D), Settings */}
      <div className="lacquer-panel rounded-2xl px-2 py-1.5 flex items-center gap-1.5 pointer-events-auto relative shrink-0">
        <div className="hidden md:flex items-center gap-1 pr-1.5 border-r border-[#ffb460]/18">
          <Camera className="w-3.5 h-3.5 text-[#cec0ae] ml-1 mr-0.5" />
          {CAM_LABELS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCameraPreset(c.id)}
              className={`px-2.5 py-1 rounded-xl text-xs font-medium transition cursor-pointer active:scale-95 ${
                cameraPreset === c.id
                  ? 'bg-[#ffb460]/22 text-[#ffd089] border border-[#ffb460]/55 shadow-[inset_0_1px_0_rgba(255,230,190,0.2)]'
                  : 'text-[#cec0ae] hover:text-[#faf3e6] hover:bg-[#f6efe4]/[0.07] border border-transparent'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setAudioOpen((o) => !o)}
          className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[#ffb460]/14 text-[#f6efe4] cursor-pointer transition active:scale-95"
          title="Audio Mixer"
          aria-label="Audio Mixer"
        >
          {audio.muted ? (
            <VolumeX className="w-4 h-4 text-[#ff6b63]" />
          ) : (
            <Volume2 className="w-4 h-4 text-[#ffd089]" />
          )}
        </button>

        {audioOpen && (
          <div className="lacquer-panel absolute right-0 top-12 w-60 p-3.5 rounded-2xl flex flex-col gap-3 z-50 animate-modal-pop">
            <div className="flex justify-between items-center text-xs font-semibold text-[#faf3e6]">
              <span>Night-Market Audio</span>
              <button
                type="button"
                onClick={handleToggleMute}
                className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-[#ffb460]/18 hover:bg-[#ffb460]/30 border border-[#ffb460]/35 text-[#ffd089] cursor-pointer transition"
              >
                {audio.muted ? 'UNMUTE' : 'MUTE'}
              </button>
            </div>
            {(['masterVolume', 'rainVolume', 'sfxVolume'] as const).map((key) => (
              <label key={key} className="flex flex-col gap-1.5 text-[11px] font-mono text-[#cec0ae] uppercase">
                <div className="flex justify-between">
                  <span>{key.replace('Volume', '')}</span>
                  <span className="text-[#f6efe4] tabular-nums">{Math.round(audio[key] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audio[key]}
                  onChange={(e) => {
                    soundEngine.unlock();
                    const v = parseFloat(e.target.value);
                    const next = { ...audio, [key]: v, muted: false };
                    setAudioSettings({ [key]: v, muted: false });
                    soundEngine.applySettings(next);
                  }}
                  className="accent-[#ff9f43] cursor-pointer"
                />
              </label>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => toggleSteamStripMode(true)}
          title="Collapse to Steam Strip mode (Shortcut: D)"
          className="flex items-center gap-1 px-2.5 h-8 rounded-xl bg-[#f6efe4]/[0.06] hover:bg-[#ffb460]/18 border border-[#ffb460]/22 text-xs font-mono font-semibold text-[#f6efe4] cursor-pointer transition active:scale-95"
        >
          <Minimize2 className="w-3.5 h-3.5 text-[#ffb460]" />
          <span>D</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer('settings')}
          title="Settings & Fast-Test Tools"
          aria-label="Settings & Fast-Test Tools"
          className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-[#ffb460]/18 text-[#e8dccb] hover:text-[#ffd089] cursor-pointer transition active:scale-95"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
