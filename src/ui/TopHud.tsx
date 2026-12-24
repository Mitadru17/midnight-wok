import { useState } from 'react';
import {
  Camera,
  Flame,
  Minimize2,
  Settings,
  Volume2,
  VolumeX,
  Sparkles,
} from 'lucide-react';
import { FRANCHISE_CITIES, TIER_UNLOCK_COSTS } from '../sim/data';
import { computeAlleyRates, getMaxWokHeat, getWokHeatChargeSeconds } from '../sim/economy';
import { useGameStore } from '../sim/store';
import type { CameraPreset, QualityTier } from '../sim/types';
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
  const qualityTier = useGameStore((s) => s.qualityTier);
  const audio = useGameStore((s) => s.audio);

  const launchVipRush = useGameStore((s) => s.launchVipRush);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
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
    <div className="fixed top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
      {/* Left Cluster: Cash, Rep, Wok Heat */}
      <div className="hud-panel rounded-xl px-3.5 py-2 flex items-center gap-4 pointer-events-auto">
        <div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-lg font-bold text-[#ffbe76] tabular-nums">
              ¥{Math.floor(cash).toLocaleString()}
            </span>
            <span className="font-mono text-[11px] text-[#2ed573] tabular-nums">
              +¥{rates.cashPerSec.toFixed(1)}/s
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px] tracking-wider uppercase text-zinc-400">
            <span className="font-semibold text-[#ff9f43]">
              {city.jpLabel} {city.name}
            </span>
            <span>•</span>
            <span>T{tier} {TIER_UNLOCK_COSTS[tier].label}</span>
          </div>
        </div>

        <div className="h-8 w-px bg-white/10" />

        {/* Street Rep Bar */}
        <div className="w-28">
          <div className="flex justify-between text-[10px] text-zinc-400 font-mono mb-1">
            <span>REP</span>
            <span className="tabular-nums">{Math.floor(streetRep)}</span>
          </div>
          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#ff9f43] to-[#ff4d4f] transition-all duration-300"
              style={{ width: `${repPct}%` }}
            />
          </div>
        </div>

        <div className="h-8 w-px bg-white/10" />

        {/* Wok Heat Gauge (Clickable to launch VIP Critic Rush) */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playFlameWhoosh();
            launchVipRush();
          }}
          title="Click to spend 2 Wok Heat and launch 40s VIP Critic Rush"
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
            vipPending
              ? 'border-[#c084fc]/80 bg-[#c084fc]/20 animate-pulse-lantern'
              : wokHeat >= 2
                ? 'border-[#ff9f43]/50 bg-[#ff9f43]/15 hover:bg-[#ff9f43]/25'
                : 'border-white/10 bg-white/5 hover:bg-white/10'
          }`}
        >
          <Flame className={`w-4 h-4 ${vipPending ? 'text-[#c084fc]' : wokHeat >= 2 ? 'text-[#ff9f43]' : 'text-zinc-500'}`} />
          <div className="flex flex-col items-start">
            <div className="flex items-center gap-1">
              {Array.from({ length: maxHeat }).map((_, i) => (
                <span
                  key={i}
                  className={`w-2.5 h-3.5 rounded-sm transition ${
                    i < wokHeat
                      ? 'bg-gradient-to-t from-[#ff4d4f] to-[#ffd166] shadow-[0_0_6px_rgba(255,159,67,0.65)]'
                      : 'bg-white/12'
                  }`}
                />
              ))}
            </div>
            <span className="text-[9px] font-mono text-zinc-300 mt-0.5 tabular-nums">
              {vipPending
                ? 'VIP READY — CLICK!'
                : wokHeat >= maxHeat
                  ? 'HEAT MAX'
                  : `VIP ${wokHeat}/2 · ${Math.max(0, Math.round(chargeSec - wokHeatProgressSec))}s`}
            </span>
          </div>
        </button>

        {viralLeft > 0 && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2ed573]/15 border border-[#2ed573]/40 text-[#2ed573] text-xs font-mono tabular-nums">
            <Sparkles className="w-3.5 h-3.5" />
            <span>VIRAL 3x · {Math.floor(viralLeft / 60)}:{String(viralLeft % 60).padStart(2, '0')}</span>
          </div>
        )}
      </div>

      {/* Right Cluster: Camera Presets, Quality Tier, Audio, Steam Strip, Settings */}
      <div className="hud-panel rounded-xl px-2.5 py-1.5 flex items-center gap-2 pointer-events-auto relative">
        <div className="hidden md:flex items-center gap-1 pr-1 border-r border-white/10">
          <Camera className="w-3.5 h-3.5 text-zinc-400 mr-0.5" />
          {CAM_LABELS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCameraPreset(c.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                cameraPreset === c.id
                  ? 'bg-[#ff9f43]/25 text-[#ffbe76] border border-[#ff9f43]/50'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Graphics quality"
          value={qualityTier}
          onChange={(e) => setQualityTier(e.target.value as QualityTier)}
          className="bg-black/40 border border-white/15 rounded-md px-2 py-1 text-[11px] font-mono text-zinc-200 outline-none cursor-pointer"
        >
          <option value="high">HIGH</option>
          <option value="medium">MED</option>
          <option value="low">LOW</option>
        </select>

        <button
          type="button"
          onClick={() => setAudioOpen((o) => !o)}
          className="p-1.5 rounded-md hover:bg-white/10 text-zinc-300 cursor-pointer"
          title="Audio Mixer"
        >
          {audio.muted ? <VolumeX className="w-4 h-4 text-[#ff4d4f]" /> : <Volume2 className="w-4 h-4 text-[#ffbe76]" />}
        </button>

        {audioOpen && (
          <div className="hud-panel absolute right-0 top-12 w-56 p-3 rounded-xl flex flex-col gap-2.5 z-50">
            <div className="flex justify-between items-center text-xs font-medium text-zinc-200">
              <span>Night-Market Audio</span>
              <button
                type="button"
                onClick={handleToggleMute}
                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                {audio.muted ? 'UNMUTE' : 'MUTE'}
              </button>
            </div>
            {(['masterVolume', 'rainVolume', 'sfxVolume'] as const).map((key) => (
              <label key={key} className="flex flex-col gap-1 text-[10px] font-mono text-zinc-400 uppercase">
                <div className="flex justify-between">
                  <span>{key.replace('Volume', '')}</span>
                  <span>{Math.round(audio[key] * 100)}%</span>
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
          className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-mono text-zinc-200 cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>D</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer('settings')}
          title="Settings & Fast-Test Tools"
          className="p-1.5 rounded-md hover:bg-white/10 text-zinc-300 cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
