import { useState } from 'react';
import { Download, Gamepad2, Monitor, RotateCcw, Upload, Wrench } from 'lucide-react';
import { playerInput } from '../sim/playerInput';
import { useGameStore } from '../sim/store';
import type { ControlMode, QualityTier } from '../sim/types';
import { HoverModal } from './HoverModal';

const QUALITY_OPTIONS: Array<{ id: QualityTier; label: string; hint: string }> = [
  { id: 'high', label: 'HIGH', hint: 'Bloom & full rain' },
  { id: 'medium', label: 'MED', hint: 'Balanced 60fps' },
  { id: 'low', label: 'LOW', hint: 'Battery saver' },
];

const CONTROL_OPTIONS: Array<{ id: ControlMode; label: string; hint: string }> = [
  { id: 'auto', label: 'AUTO', hint: 'Auto-detect phone/PC' },
  { id: 'touch', label: 'TOUCH', hint: 'Thumbstick & buttons' },
  { id: 'desktop', label: 'PC', hint: 'WASD & mouse look' },
];

export function SettingsModal() {
  const matrixSeed = useGameStore((s) => s.matrixSeed);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const controlMode = useGameStore((s) => s.controlMode ?? 'auto');
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const setControlMode = useGameStore((s) => s.setControlMode);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const exportSaveJson = useGameStore((s) => s.exportSaveJson);
  const importSaveJson = useGameStore((s) => s.importSaveJson);
  const newSave = useGameStore((s) => s.newSave);
  const pushToast = useGameStore((s) => s.pushToast);

  const devGrantTestBundle = useGameStore((s) => s.devGrantTestBundle);
  const devSimulateAfkSeconds = useGameStore((s) => s.devSimulateAfkSeconds);
  const devSummonMidnightVan = useGameStore((s) => s.devSummonMidnightVan);
  const devSummonVipCritic = useGameStore((s) => s.devSummonVipCritic);
  const devUnlockTier4 = useGameStore((s) => s.devUnlockTier4);
  const devLoadShowcaseAlley = useGameStore((s) => s.devLoadShowcaseAlley);

  const [importText, setImportText] = useState('');
  const [seededToggle, setSeededToggle] = useState(matrixSeed !== null);
  const [seedInput, setSeedInput] = useState(String(matrixSeed ?? 20261224));
  const [showDev, setShowDev] = useState(false);

  const handleExport = () => {
    const json = exportSaveJson();
    setImportText(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `midnight-wok-save-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported save JSON!', '#38d980');
  };

  const handleImport = () => {
    if (importSaveJson(importText)) {
      pushToast('Save imported cleanly!', '#38d980');
    } else {
      pushToast('Invalid save JSON format.', '#ff6b63');
    }
  };

  return (
    <HoverModal
      seal="設"
      title="Settings"
      subtitle="Controls, graphics quality, save backups, and fast-test tools."
      maxWidthClass="max-w-lg"
      onClose={() => setActiveDrawer(null)}
    >
      <div className="flex flex-col gap-3.5 text-xs">
        {/* Controls Mode (Roblox PC vs Mobile Touch) */}
        <section className="lacquer-card rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#ffd089]">
              <Gamepad2 className="w-3.5 h-3.5" /> Controls Mode
            </span>
            <span className="text-[11px] text-[#cec0ae]">
              {CONTROL_OPTIONS.find((c) => c.id === controlMode)?.hint}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/45 border border-[#ffb460]/18">
            {CONTROL_OPTIONS.map((opt) => {
              const active = controlMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setControlMode(opt.id)}
                  className={`py-2 rounded-lg font-mono text-xs font-bold tracking-wider transition cursor-pointer ${
                    active
                      ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] text-[#1a1008] shadow-[0_3px_10px_rgba(255,159,67,0.3)]'
                      : 'text-[#dfd3c3] hover:text-white hover:bg-[#f6efe4]/[0.06]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              playerInput.resetPlayerPosition();
              setCameraPreset('play');
              setActiveDrawer(null);
              pushToast('Respawned chef at alley center!', '#ffd089');
            }}
            className="py-2 px-3 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#ffb460]/18 border border-[#ffb460]/22 text-[#faf3e6] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#ffb460]" /> Respawn Chef
          </button>
        </section>

        {/* Graphics Quality Segmented Pill Bar */}
        <section className="lacquer-card rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#ffd089]">
              <Monitor className="w-3.5 h-3.5" /> Graphics Quality
            </span>
            <span className="text-[11px] text-[#cec0ae]">
              {QUALITY_OPTIONS.find((q) => q.id === qualityTier)?.hint}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/45 border border-[#ffb460]/18">
            {QUALITY_OPTIONS.map((opt) => {
              const active = qualityTier === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setQualityTier(opt.id)}
                  className={`py-2 rounded-lg font-mono text-xs font-bold tracking-wider transition cursor-pointer ${
                    active
                      ? 'bg-gradient-to-b from-[#ffb85f] to-[#e88a2e] text-[#1a1008] shadow-[0_3px_10px_rgba(255,159,67,0.3)]'
                      : 'text-[#dfd3c3] hover:text-white hover:bg-[#f6efe4]/[0.06]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Save Backup / Restore */}
        <section className="lacquer-card rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#cec0ae]">
            Save Backup & Restore
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="py-2 px-3 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.14] border border-[#ffb460]/20 text-[#faf3e6] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5 text-[#ffb460]" /> Export JSON
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="py-2 px-3 rounded-xl bg-[#ffb460]/18 hover:bg-[#ffb460]/30 border border-[#ffb460]/40 text-[#ffd089] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Upload className="w-3.5 h-3.5" /> Import Pasted
            </button>
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste exported JSON save here..."
            rows={2}
            className="w-full rounded-xl bg-[#0a0709]/85 border border-[#ffb460]/20 p-2.5 font-mono text-[11px] text-[#f6efe4] placeholder-[#9b8c7c] outline-none focus:border-[#ffd089]"
          />
        </section>

        {/* New Save & Seeded Matrix */}
        <section className="lacquer-card rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#cec0ae]">
            New Save / Seeded Matrix
          </div>
          <label className="flex items-center gap-2.5 cursor-pointer text-[#ede2d3]">
            <input
              type="checkbox"
              checked={seededToggle}
              onChange={(e) => setSeededToggle(e.target.checked)}
              className="w-4 h-4 accent-[#ff9f43] cursor-pointer"
            />
            <span>Enable deterministic Seeded Matrix shuffle</span>
          </label>
          {seededToggle && (
            <input
              type="number"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              className="bg-[#0a0709]/85 border border-[#ffb460]/25 rounded-xl px-3 py-1.5 font-mono text-xs text-[#faf3e6] outline-none focus:border-[#ffd089]"
            />
          )}
          <button
            type="button"
            onClick={() => {
              newSave({ seededMatrix: seededToggle, seed: parseInt(seedInput, 10) || 20261224 });
              pushToast(
                seededToggle ? `New Seeded Save (#${seedInput})` : 'Started fresh canonical save!',
                '#ffb460',
              );
            }}
            className="py-2 rounded-xl bg-[#d9463c]/20 hover:bg-[#d9463c]/35 border border-[#ff8a80]/40 text-[#ffbdb8] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Start New Save / Hard Reset
          </button>
        </section>

        {/* Collapsible Fast-Test Tools */}
        <section className="rounded-2xl bg-black/45 border border-[#38bdf8]/28 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#7dd3fc]">
              <Wrench className="w-3.5 h-3.5" /> Fast-Test Tools
            </span>
            <button
              type="button"
              onClick={() => setShowDev((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-[#38bdf8]/15 hover:bg-[#38bdf8]/28 border border-[#38bdf8]/40 text-[#bae6fd] font-mono text-[11px] font-bold cursor-pointer transition"
            >
              {showDev ? 'HIDE' : 'SHOW'}
            </button>
          </div>

          {showDev && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                type="button"
                onClick={devGrantTestBundle}
                className="py-2 px-2 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.16] border border-[#ffb460]/20 text-[#faf3e6] text-xs font-medium cursor-pointer transition"
              >
                +¥25k & All Spices
              </button>
              <button
                type="button"
                onClick={devUnlockTier4}
                className="py-2 px-2 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.16] border border-[#ffb460]/20 text-[#faf3e6] text-xs font-medium cursor-pointer transition"
              >
                Unlock Tier 4
              </button>
              <button
                type="button"
                onClick={() => devSimulateAfkSeconds(180)}
                className="py-2 px-2 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.16] border border-[#ffb460]/20 text-[#faf3e6] text-xs font-medium cursor-pointer transition"
              >
                Test 3m AFK Ticket
              </button>
              <button
                type="button"
                onClick={devSummonMidnightVan}
                className="py-2 px-2 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.16] border border-[#ffb460]/20 text-[#faf3e6] text-xs font-medium cursor-pointer transition"
              >
                Summon Van
              </button>
              <button
                type="button"
                onClick={devSummonVipCritic}
                className="py-2 px-2 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#f6efe4]/[0.16] border border-[#ffb460]/20 text-[#faf3e6] text-xs font-medium cursor-pointer transition"
              >
                Summon VIP Critic
              </button>
              <button
                type="button"
                onClick={devLoadShowcaseAlley}
                className="py-2 px-2 rounded-xl bg-[#ffb460]/22 hover:bg-[#ffb460]/36 border border-[#ffb460]/45 text-[#ffd089] text-xs font-semibold cursor-pointer transition"
              >
                Load Showcase Alley
              </button>
            </div>
          )}
        </section>
      </div>
    </HoverModal>
  );
}
