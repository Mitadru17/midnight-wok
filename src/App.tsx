import { useEffect, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { AlleyCanvas } from './scene/AlleyCanvas';
import { playerInput } from './sim/playerInput';
import { useGameStore } from './sim/store';
import { AlleyBuildDrawer } from './ui/AlleyBuildDrawer';
import { BottomDock } from './ui/BottomDock';
import { FranchiseDrawer } from './ui/FranchiseDrawer';
import { GrimoireDrawer } from './ui/GrimoireDrawer';
import { MidnightVanDrawer } from './ui/MidnightVanDrawer';
import { ProximityPromptBanner } from './ui/ProximityPromptBanner';
import { SettingsModal } from './ui/SettingsModal';
import { SpiceLabDrawer } from './ui/SpiceLabDrawer';
import { StaffUpgradesDrawer } from './ui/StaffUpgradesDrawer';
import { SteamStripOverlay } from './ui/SteamStripOverlay';
import { ThermalReceiptModal } from './ui/ThermalReceiptModal';
import { TopHud } from './ui/TopHud';
import { TouchControls } from './ui/TouchControls';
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
  const triggerActivePrompt = useGameStore((s) => s.triggerActivePrompt);
  const setShiftLock = useGameStore((s) => s.setShiftLock);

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

  // Global keyboard shortcuts (WASD/Arrows move, Shift sprint, Space jump, E/F prompts,
  // L Shift-Lock, H Steam Strip, 1–5 camera presets, Esc close drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      const s = useGameStore.getState();

      if (e.code === 'Escape') {
        setActiveDrawer(null);
        if (s.shiftLock) setShiftLock(false);
        return;
      }

      if (e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        toggleSteamStripMode();
        return;
      }

      // Camera presets 1–5
      if (e.code === 'Digit1') {
        setCameraPreset('play');
        return;
      } else if (e.code === 'Digit2') {
        setCameraPreset('overview');
        return;
      } else if (e.code === 'Digit3') {
        setCameraPreset('wok');
        return;
      } else if (e.code === 'Digit4') {
        setCameraPreset('street');
        return;
      } else if (e.code === 'Digit5') {
        setCameraPreset('grid');
        return;
      }

      // Block Roblox gameplay movement/actions while modals, VIP Rush, receipt, or Steam Strip are active
      const blocked =
        s.activeDrawer !== null ||
        s.vipRush.active ||
        s.pendingReceipt !== null ||
        s.steamStripMode;
      if (blocked) return;

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        soundEngine.unlock();
        playerInput.setKey(e.code, true);
      } else if (e.code === 'Space') {
        e.preventDefault();
        soundEngine.unlock();
        playerInput.requestJump();
      } else if (e.code === 'KeyE' && !e.repeat) {
        triggerActivePrompt(false);
      } else if (e.code === 'KeyF' && !e.repeat) {
        triggerActivePrompt(true);
      } else if (e.code === 'KeyL' && !e.repeat) {
        setShiftLock(!s.shiftLock);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        playerInput.setKey(e.code, false);
      }
    };

    const onBlur = () => {
      playerInput.clearKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    toggleSteamStripMode,
    setActiveDrawer,
    setCameraPreset,
    triggerActivePrompt,
    setShiftLock,
  ]);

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
              <TouchControls />
              <ProximityPromptBanner />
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
