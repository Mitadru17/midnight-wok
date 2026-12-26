import {
  BookOpen,
  FlaskConical,
  Globe,
  Grid,
  Truck,
  Users,
} from 'lucide-react';
import { useGameStore } from '../sim/store';
import type { DrawerTab } from '../sim/types';
import { useIsTouchControls } from './useIsTouchControls';

export function BottomDock() {
  const isTouch = useIsTouchControls();
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const vanParked = useGameStore((s) => s.midnightVan.isParked);
  const tier = useGameStore((s) => s.tier);
  const vipActive = useGameStore((s) => s.vipRush.active);
  const cameraPreset = useGameStore((s) => s.cameraPreset);

  if (vipActive) return null;

  const items: Array<{
    id: Exclude<DrawerTab, null>;
    label: string;
    shortLabel: string;
    icon: typeof FlaskConical;
    badge?: string;
    glow?: boolean;
  }> = [
    { id: 'spice_lab', label: 'Spice Lab', shortLabel: 'Spice', icon: FlaskConical },
    { id: 'alley_build', label: 'Alley Build', shortLabel: 'Build', icon: Grid },
    { id: 'staff', label: 'Staff & Tiers', shortLabel: 'Staff', icon: Users },
    { id: 'grimoire', label: 'Grimoire', shortLabel: 'Book', icon: BookOpen },
    {
      id: 'midnight_van',
      label: 'Midnight Van',
      shortLabel: 'Van',
      icon: Truck,
      badge: vanParked ? 'OPEN' : undefined,
      glow: vanParked,
    },
    { id: 'franchise', label: 'Franchise', shortLabel: 'City', icon: Globe, badge: tier >= 4 ? 'T4' : undefined },
  ];

  // On phones / touch mode, relocate to a compact top quick-action rail so bottom-left Thumbstick
  // and bottom-right Jump/Interact buttons stay 100% clear with zero overlap.
  if (isTouch) {
    return (
      <div
        data-testid="mobile-quick-dock"
        style={{ top: 'calc(3.05rem + env(safe-area-inset-top))' }}
        className="fixed left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[calc(100vw-16px)]"
      >
        <nav
          aria-label="Alley Management"
          className="lacquer-panel rounded-2xl px-1.5 py-1 flex items-center gap-1"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeDrawer === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={() => setActiveDrawer(active ? null : item.id)}
                className={`relative flex flex-col items-center justify-center w-[54px] py-1.5 rounded-xl text-[9px] font-semibold tracking-wide transition cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-[#ffb460]/22 text-[#ffd089] border border-[#ffb460]/55'
                    : item.glow
                      ? 'bg-[#d9463c]/24 text-[#ffd089] border border-[#ffb460]/60 animate-pulse-lantern'
                      : 'text-[#e3d7c7] hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 text-[#ffb460]" />
                <span className="mt-0.5 leading-none">{item.shortLabel}</span>
                {item.badge && (
                  <span className="absolute -top-1 -right-0.5 text-[8px] font-mono font-bold px-1 rounded bg-[#d9463c] text-[#fff6ea]">
                    {item.badge === 'OPEN' ? '!' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    );
  }

  return (
    <>
      {/* Unobtrusive Desktop PC Roblox Controls Hint Pill — anchored safely beneath TopHud */}
      {!activeDrawer && cameraPreset === 'play' && (
        <div className="hidden lg:flex fixed top-[4.85rem] left-3 z-10 pointer-events-none">
          <div className="lacquer-panel rounded-xl px-2.5 py-1.5 text-[10px] font-mono text-[#cec0ae] flex items-center gap-2 opacity-85">
            <span><strong className="text-[#ffd089]">WASD</strong> Move</span>
            <span className="text-[#ffb460]/35">·</span>
            <span><strong className="text-[#ffd089]">Space</strong> Jump</span>
            <span className="text-[#ffb460]/35">·</span>
            <span><strong className="text-[#ffd089]">RMB</strong> Look</span>
            <span className="text-[#ffb460]/35">·</span>
            <span><strong className="text-[#ffd089]">E</strong> Act</span>
          </div>
        </div>
      )}

      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto max-w-[calc(100vw-24px)]">
        <nav
          aria-label="Alley Management"
          className="lacquer-panel rounded-2xl px-2 py-1.5 flex items-center gap-1 overflow-x-auto"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeDrawer === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={() => setActiveDrawer(active ? null : item.id)}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold tracking-wide whitespace-nowrap transition cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-[#ffb460]/20 text-[#ffd089] shadow-[inset_0_1px_0_rgba(255,232,190,0.22)]'
                    : item.glow
                      ? 'bg-[#d9463c]/22 text-[#ffd089] border border-[#ffb460]/60 animate-pulse-lantern'
                      : 'text-[#e3d7c7] hover:text-white hover:bg-[#ffb460]/12 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#ffd089]' : item.glow ? 'text-[#ffb460]' : 'text-[#ffb460]/80'}`} />
                <span>{item.label}</span>
                {item.badge && (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-[#d9463c] text-[#fff6ea] shadow-[0_2px_6px_rgba(217,70,60,0.5)]">
                    {item.badge}
                  </span>
                )}
                {active && (
                  <span className="absolute left-3 right-3 bottom-1 h-[2px] rounded-full bg-gradient-to-r from-[#d9463c] via-[#ffd089] to-[#d9463c] shadow-[0_0_8px_rgba(255,180,96,0.75)]" />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
}
