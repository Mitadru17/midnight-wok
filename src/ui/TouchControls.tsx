import { useRef, useState } from 'react';
import { ArrowUp, Flame, Hammer, Sparkles, Truck, UtensilsCrossed } from 'lucide-react';
import { playerInput } from '../sim/playerInput';
import { useGameStore } from '../sim/store';
import { soundEngine } from '../audio/soundEngine';
import { useIsTouchControls } from './useIsTouchControls';

const MAX_RADIUS = 44;

/**
 * Roblox-style mobile controls:
 * - Bottom-left floating virtual thumbstick (walks + auto-sprints near edge)
 * - Bottom-right iconic circular Jump button + dynamic Context Interact / Cook button
 * Strictly stops pointer propagation and tracks pointerId so players can walk,
 * drag-look with another finger, and jump simultaneously.
 */
export function TouchControls() {
  const isTouch = useIsTouchControls();
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const vipActive = useGameStore((s) => s.vipRush.active);
  const pendingReceipt = useGameStore((s) => s.pendingReceipt);
  const activePrompt = useGameStore((s) => s.activePrompt);
  const triggerActivePrompt = useGameStore((s) => s.triggerActivePrompt);
  const manualClickCook = useGameStore((s) => s.manualClickCook);

  const padRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean; sprint: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
  });
  const [jumpHeld, setJumpHeld] = useState(false);

  if (!isTouch || steamStripMode || activeDrawer || vipActive || pendingReceipt) {
    return null;
  }

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      const s = MAX_RADIUS / dist;
      dx *= s;
      dy *= s;
    }
    const nx = dx / MAX_RADIUS;
    const ny = dy / MAX_RADIUS;
    // Screen Y down -> game forward Z is inverted (-ny)
    playerInput.setJoystick(nx, -ny);
    setKnob({ x: dx, y: dy, active: true, sprint: Math.hypot(nx, ny) > 0.86 });
  };

  const resetStick = () => {
    activePointerIdRef.current = null;
    playerInput.setJoystick(0, 0);
    setKnob({ x: 0, y: 0, active: false, sprint: false });
  };

  const renderInteractIcon = () => {
    switch (activePrompt?.kind) {
      case 'build_pad':
      case 'manage_slot':
        return <Hammer className="w-5 h-5" />;
      case 'vip_critic':
        return <Sparkles className="w-5 h-5" />;
      case 'midnight_van':
        return <Truck className="w-5 h-5" />;
      case 'cook_stall':
        return <Flame className="w-5 h-5" />;
      default:
        return <UtensilsCrossed className="w-5 h-5" />;
    }
  };

  const interactLabel = activePrompt?.shortAction ?? 'COOK';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Bottom-Left Roblox Virtual Thumbstick */}
      <div
        ref={padRef}
        data-testid="roblox-thumbstick"
        onPointerDown={(e) => {
          e.stopPropagation();
          soundEngine.unlock();
          if (activePointerIdRef.current !== null) return;
          activePointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture may fail in synthetic tests
          }
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== activePointerIdRef.current) return;
          e.stopPropagation();
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== activePointerIdRef.current) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== activePointerIdRef.current) return;
          e.stopPropagation();
          resetStick();
        }}
        style={{
          bottom: 'max(1rem, env(safe-area-inset-bottom))',
          left: 'max(1rem, env(safe-area-inset-left))',
        }}
        className={`pointer-events-auto fixed w-[118px] h-[118px] rounded-full flex items-center justify-center touch-none transition-colors ${
          knob.sprint
            ? 'bg-[#1a100c]/60 border-2 border-[#ffb460]/80 shadow-[0_0_20px_rgba(255,159,67,0.35)]'
            : 'bg-[#120d11]/55 border-2 border-[#f6efe4]/28 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
        }`}
      >
        {/* Subtle cardinal direction ticks */}
        <span className="absolute top-2.5 w-1.5 h-1.5 rounded-full bg-[#f6efe4]/35" />
        <span className="absolute bottom-2.5 w-1.5 h-1.5 rounded-full bg-[#f6efe4]/25" />
        <span className="absolute left-2.5 w-1.5 h-1.5 rounded-full bg-[#f6efe4]/25" />
        <span className="absolute right-2.5 w-1.5 h-1.5 rounded-full bg-[#f6efe4]/25" />

        {knob.sprint && (
          <span className="absolute -top-5 font-mono text-[9px] font-bold tracking-widest text-[#ffd089] drop-shadow">
            RUN
          </span>
        )}

        {/* Movable inner thumb knob */}
        <div
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
          className={`w-[50px] h-[50px] rounded-full border-2 flex items-center justify-center transition-colors ${
            knob.active
              ? 'bg-gradient-to-b from-[#ffb85f]/85 to-[#d9772c]/85 border-[#ffe6bf] shadow-[0_4px_14px_rgba(255,159,67,0.5)]'
              : 'bg-[#f6efe4]/22 border-[#f6efe4]/55'
          }`}
        >
          <span className="w-3.5 h-3.5 rounded-full bg-[#fff5e4]/65" />
        </div>
      </div>

      {/* Bottom-Right Roblox Circular Action Cluster (Interact + Jump) */}
      <div
        style={{
          bottom: 'max(1rem, env(safe-area-inset-bottom))',
          right: 'max(1rem, env(safe-area-inset-right))',
        }}
        className="fixed pointer-events-none flex items-end gap-2.5"
      >
        {/* Dynamic Context Interact / Cook Button tucked left of Jump */}
        <button
          type="button"
          data-testid="roblox-interact-btn"
          aria-label={activePrompt ? activePrompt.title : 'Cook & Serve'}
          onPointerDown={(e) => {
            e.stopPropagation();
            soundEngine.unlock();
            if (activePrompt) {
              triggerActivePrompt(false);
            } else {
              manualClickCook(0);
              playerInput.triggerCookAnim();
              soundEngine.playWokSizzle(0.85);
            }
          }}
          className={`pointer-events-auto mb-6 w-[58px] h-[58px] rounded-full flex flex-col items-center justify-center gap-0.5 touch-none border-2 active:scale-90 transition cursor-pointer ${
            activePrompt
              ? 'bg-gradient-to-b from-[#d9463c]/92 to-[#9c231c]/95 border-[#ffd089] text-[#fff6ea] shadow-[0_0_20px_rgba(255,159,67,0.45)]'
              : 'bg-[#1a1216]/72 border-[#ffb460]/45 text-[#ffd089] shadow-[0_8px_20px_rgba(0,0,0,0.45)]'
          }`}
        >
          {renderInteractIcon()}
          <span className="font-mono text-[9px] font-bold leading-none tracking-wider">
            {interactLabel}
          </span>
        </button>

        {/* Iconic Circular Roblox Jump Button */}
        <button
          type="button"
          data-testid="roblox-jump-btn"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.stopPropagation();
            soundEngine.unlock();
            setJumpHeld(true);
            playerInput.requestJump();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setJumpHeld(false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            setJumpHeld(false);
          }}
          onPointerLeave={() => setJumpHeld(false)}
          className={`pointer-events-auto w-[66px] h-[66px] rounded-full flex flex-col items-center justify-center touch-none border-2 transition cursor-pointer ${
            jumpHeld
              ? 'bg-[#ffb460]/85 border-[#fff4e0] text-[#1a1008] scale-95 shadow-[0_0_20px_rgba(255,180,96,0.6)]'
              : 'bg-[#120d11]/62 border-[#f6efe4]/45 text-[#f6efe4] shadow-[0_8px_24px_rgba(0,0,0,0.5)]'
          }`}
        >
          <ArrowUp className="w-7 h-7 stroke-[2.6]" />
        </button>
      </div>
    </div>
  );
}
