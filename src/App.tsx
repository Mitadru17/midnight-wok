import { useEffect, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { AlleyCanvas } from './scene/AlleyCanvas';
import { useGameStore } from './sim/store';
import { AlleyBuildDrawer } from './ui/AlleyBuildDrawer';
import { BottomDock } from './ui/BottomDock';
import { FranchiseDrawer } from './ui/FranchiseDrawer';
import { GrimoireDrawer } from './ui/GrimoireDrawer';
import { MidnightVanDrawer } from './ui/MidnightVanDrawer';
import { SettingsModal } from './ui/SettingsModal';
import { SpiceLabDrawer } from './ui/SpiceLabDrawer';
import { StaffUpgradesDrawer } from './ui/StaffUpgradesDrawer';
import { SteamStripOverlay } from './ui/SteamStripOverlay';
import { ThermalReceiptModal } from './ui/ThermalReceiptModal';
import { TopHud } from './ui/TopHud';
import { VipRushOverlay } from './ui/VipRushOverlay';

export default function App() {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const hudHiddenForCapture = useGameStore((s) => s.hudHiddenForCapture);
  const lastToast = useGameStore((s) => s.lastToast);

  const tick = useGameStore((s) => s.tick);
  const persist = useGameStore((s) => s.persist);
  const handleVisibilityChange = useGameStore((s) => s.handleVisibilityChange);
  const toggleSteamStripMode = useGameStore((s) => s.toggleSteamStripMode);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);

  const [visibleToast, setVisibleToast] = useState<typeof lastToast>(null);

  // Real-timestamp 1Hz sim tick + 5-second auto-save + visibilitychange hook
  useEffect(() => {
    const tickId = window.setInterval(() => tick(Date.now()), 1000);
    const saveId = window.setInterval(() => persist(), 5000);

    const onVisibility = () => {
      handleVisibilityChange(document.hidden, Date.now());
    };
    const onBeforeUnload = () => persist();
    const onFirstGesture = () => {
      soundEngine.unlock();
      soundEngine.applySettings(useGameStore.getState().audio);
      window.removeEventListener('pointerdown', onFirstGesture);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pointerdown', onFirstGesture);

    return () => {
      window.clearInterval(tickId);
      window.clearInterval(saveId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pointerdown', onFirstGesture);
    };
  }, [tick, persist, handleVisibilityChange]);

  // Global keyboard shortcuts (D = Steam Strip, 1–4 = camera presets, Esc = close drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.code === 'KeyD' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        toggleSteamStripMode();
      } else if (e.code === 'Escape') {
        setActiveDrawer(null);
      } else if (e.code === 'Digit1') {
        setCameraPreset('overview');
      } else if (e.code === 'Digit2') {
        setCameraPreset('wok');
      } else if (e.code === 'Digit3') {
        setCameraPreset('street');
      } else if (e.code === 'Digit4') {
        setCameraPreset('grid');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSteamStripMode, setActiveDrawer, setCameraPreset]);

  // Ephemeral toast banner
  useEffect(() => {
    if (!lastToast) return;
    setVisibleToast(lastToast);
    const id = window.setTimeout(() => setVisibleToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [lastToast]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#08090e]">
      <AlleyCanvas />

      {!hudHiddenForCapture && (
        <>
          {steamStripMode ? (
            <SteamStripOverlay />
          ) : (
            <>
              <TopHud />
              <BottomDock />
              {activeDrawer === 'spice_lab' && <SpiceLabDrawer />}
              {activeDrawer === 'alley_build' && <AlleyBuildDrawer />}
              {activeDrawer === 'staff' && <StaffUpgradesDrawer />}
              {activeDrawer === 'grimoire' && <GrimoireDrawer />}
              {activeDrawer === 'midnight_van' && <MidnightVanDrawer />}
              {activeDrawer === 'franchise' && <FranchiseDrawer />}
              {activeDrawer === 'settings' && <SettingsModal />}
              <VipRushOverlay />
              <ThermalReceiptModal />
            </>
          )}

          {visibleToast && !steamStripMode && (
            <div className="fixed top-20 right-4 z-40 pointer-events-none">
              <div
                className="hud-panel rounded-xl px-3.5 py-2 text-xs font-medium text-white shadow-lg"
                style={{ borderColor: visibleToast.accent }}
              >
                {visibleToast.message}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
