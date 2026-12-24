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

export function BottomDock() {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const vanParked = useGameStore((s) => s.midnightVan.isParked);
  const tier = useGameStore((s) => s.tier);
  const vipActive = useGameStore((s) => s.vipRush.active);

  if (vipActive) return null;

  const items: Array<{ id: Exclude<DrawerTab, null>; label: string; icon: typeof FlaskConical; badge?: string; glow?: boolean }> = [
    { id: 'spice_lab', label: 'Spice Lab', icon: FlaskConical },
    { id: 'alley_build', label: 'Alley Build', icon: Grid },
    { id: 'staff', label: 'Staff & Tiers', icon: Users },
    { id: 'grimoire', label: 'Grimoire', icon: BookOpen },
    {
      id: 'midnight_van',
      label: 'Midnight Van',
      icon: Truck,
      badge: vanParked ? 'OPEN' : undefined,
      glow: vanParked,
    },
    { id: 'franchise', label: 'Franchise', icon: Globe, badge: tier >= 4 ? 'T4' : undefined },
  ];

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
      <div className="hud-panel rounded-2xl px-2.5 py-2 flex items-center gap-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeDrawer === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveDrawer(item.id)}
              className={`relative flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-[#ff9f43]/25 text-[#ffbe76] border border-[#ff9f43]/60'
                  : item.glow
                    ? 'bg-[#ff9f43]/15 text-[#ffbe76] border border-[#ff9f43]/50 animate-pulse-lantern'
                    : 'text-zinc-300 hover:text-white hover:bg-white/8 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{item.label}</span>
              {item.badge && (
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#ff4d4f] text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
