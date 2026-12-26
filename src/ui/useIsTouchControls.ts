import { useEffect, useState } from 'react';
import { useGameStore } from '../sim/store';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPts = (navigator.maxTouchPoints ?? 0) > 0;
  const narrow = window.innerWidth < 768;
  return coarse || (touchPts && narrow) || narrow;
}

/**
 * Reactive hook deciding whether to display Roblox mobile touch controls
 * (virtual thumbstick, jump/interact buttons, top quick-dock).
 */
export function useIsTouchControls(): boolean {
  const controlMode = useGameStore((s) => s.controlMode ?? 'auto');
  const [autoTouch, setAutoTouch] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => setAutoTouch(detectTouchDevice());
    const mq = window.matchMedia?.('(pointer: coarse)');
    update();
    window.addEventListener('resize', update);
    mq?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  if (controlMode === 'touch') return true;
  if (controlMode === 'desktop') return false;
  return autoTouch;
}
