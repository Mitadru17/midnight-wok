import { Settings2 } from 'lucide-react';
import { useGameStore } from '../sim/store';
import { useIsTouchControls } from './useIsTouchControls';

/**
 * Roblox-style ProximityPrompt callout appearing cleanly when the player walks
 * near a cooking stall, build pad, VIP critic, or parked Midnight Supplier Van.
 */
export function ProximityPromptBanner() {
  const isTouch = useIsTouchControls();
  const prompt = useGameStore((s) => s.activePrompt);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const vipActive = useGameStore((s) => s.vipRush.active);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const pendingReceipt = useGameStore((s) => s.pendingReceipt);
  const triggerActivePrompt = useGameStore((s) => s.triggerActivePrompt);

  if (!prompt || activeDrawer || vipActive || steamStripMode || pendingReceipt) {
    return null;
  }

  return (
    <div
      data-testid="proximity-prompt"
      style={
        isTouch
          ? { bottom: 'max(1.1rem, env(safe-area-inset-bottom))' }
          : undefined
      }
      className={`fixed left-1/2 -translate-x-1/2 z-20 pointer-events-auto ${
        isTouch ? 'max-w-[144px]' : 'bottom-[4.85rem] max-w-[380px]'
      }`}
    >
      <div
        className={`lacquer-panel rounded-2xl flex items-center gap-2 transition animate-modal-pop ${
          isTouch ? 'px-2.5 py-1.5 flex-col text-center gap-1' : 'px-3 py-2'
        }`}
        style={{ borderColor: `${prompt.accentColor}88` }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerActivePrompt(false);
          }}
          className={`flex items-center gap-2.5 text-left cursor-pointer active:scale-95 transition min-w-0 ${
            isTouch ? 'flex-col gap-1 text-center' : ''
          }`}
        >
          {!isTouch && (
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-extrabold border shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.4)]"
              style={{
                background: `${prompt.accentColor}2e`,
                borderColor: `${prompt.accentColor}cc`,
                color: '#fff6ea',
              }}
            >
              E
            </span>
          )}
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-bold text-[#faf3e6] leading-tight truncate max-w-[126px] sm:max-w-[210px]">
              {isTouch ? prompt.shortAction : prompt.title}
            </div>
            <div className="text-[9px] sm:text-[10px] font-mono text-[#cec0ae] leading-tight truncate max-w-[126px] sm:max-w-[210px] mt-0.5">
              {isTouch ? prompt.title.split('·')[1]?.trim() || prompt.title : prompt.subtitle}
            </div>
          </div>
        </button>

        {!isTouch && prompt.kind === 'cook_stall' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerActivePrompt(true);
            }}
            title="Manage / Upgrade Stall (F)"
            className="ml-1 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#f6efe4]/[0.08] hover:bg-[#ffb460]/22 border border-[#ffb460]/30 text-[10px] font-mono font-bold text-[#ffd089] cursor-pointer transition shrink-0"
          >
            <Settings2 className="w-3 h-3" />
            <span>F</span>
          </button>
        )}
      </div>
    </div>
  );
}
