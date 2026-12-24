import { useState } from 'react';
import { Download, RotateCcw, Settings, Upload, Wrench, X } from 'lucide-react';
import { useGameStore } from '../sim/store';

export function SettingsModal() {
  const matrixSeed = useGameStore((s) => s.matrixSeed);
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
    pushToast('Exported save JSON!', '#2ed573');
  };

  const handleImport = () => {
    if (importSaveJson(importText)) {
      pushToast('Save imported cleanly!', '#2ed573');
    } else {
      pushToast('Invalid save JSON format.', '#ff4d4f');
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-auto">
      <div className="hud-panel rounded-2xl w-[460px] max-w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#ff9f43]" />
            <h2 className="font-display text-2xl text-white">Settings & Save Data</h2>
          </div>
          <button type="button" onClick={() => setActiveDrawer(null)} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex flex-col gap-4 text-xs">
          {/* Save Export / Import */}
          <div className="flex flex-col gap-2">
            <div className="text-[10px] font-mono uppercase text-zinc-400">Manual JSON Backup</div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
              <button
                type="button"
                onClick={handleImport}
                className="flex-1 py-2 rounded-lg bg-[#ff9f43]/25 hover:bg-[#ff9f43]/40 text-[#ffbe76] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Import Pasted
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste exported JSON save here..."
              rows={3}
              className="w-full rounded-lg bg-black/50 border border-white/15 p-2 font-mono text-[10px] text-zinc-200 outline-none"
            />
          </div>

          {/* New Save with Seeded Matrix Toggle */}
          <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col gap-2">
            <div className="text-[10px] font-mono uppercase text-zinc-400">New Save / Seeded Matrix</div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={seededToggle}
                onChange={(e) => setSeededToggle(e.target.checked)}
                className="accent-[#ff9f43]"
              />
              <span>Enable deterministic Seeded Matrix shuffle</span>
            </label>
            {seededToggle && (
              <input
                type="number"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                className="bg-black/50 border border-white/15 rounded px-2.5 py-1.5 font-mono text-xs text-white"
              />
            )}
            <button
              type="button"
              onClick={() => {
                newSave({ seededMatrix: seededToggle, seed: parseInt(seedInput, 10) || 20261224 });
                pushToast(seededToggle ? `New Seeded Save (#${seedInput})` : 'Started fresh canonical save!', '#ff9f43');
              }}
              className="py-2 rounded-lg bg-[#ff4d4f]/20 hover:bg-[#ff4d4f]/35 border border-[#ff4d4f]/40 text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Start New Save / Hard Reset
            </button>
          </div>

          {/* Fast-Test / Debug Toggle */}
          <div className="rounded-xl bg-black/40 border border-white/10 p-3">
            <button
              type="button"
              onClick={() => setShowDev((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-mono uppercase text-[#38bdf8] cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" /> Fast-Test / Debug Controls
              </span>
              <span>{showDev ? 'HIDE' : 'SHOW'}</span>
            </button>

            {showDev && (
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button type="button" onClick={devGrantTestBundle} className="py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer">
                  +¥25k & All Spices
                </button>
                <button type="button" onClick={devUnlockTier4} className="py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer">
                  Unlock Tier 4
                </button>
                <button type="button" onClick={() => devSimulateAfkSeconds(180)} className="py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer">
                  Test 3m AFK Ticket
                </button>
                <button type="button" onClick={devSummonMidnightVan} className="py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer">
                  Summon Van
                </button>
                <button type="button" onClick={devSummonVipCritic} className="py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer">
                  Summon VIP Critic
                </button>
                <button type="button" onClick={devLoadShowcaseAlley} className="py-1.5 rounded bg-[#ff9f43]/25 hover:bg-[#ff9f43]/40 text-[#ffbe76] text-[11px] cursor-pointer">
                  Load Showcase Alley
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
