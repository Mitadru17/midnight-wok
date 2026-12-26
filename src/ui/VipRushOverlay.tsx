import { useEffect } from 'react';
import { Flame, Pause, Sparkles } from 'lucide-react';
import { BASE_DISHES, INGREDIENTS, TRAITS } from '../sim/data';
import { useGameStore } from '../sim/store';
import { VIP_CRITIC_LABELS } from '../sim/vipRush';
import { soundEngine } from '../audio/soundEngine';

export function VipRushOverlay() {
  const rush = useGameStore((s) => s.vipRush);
  const vipHeatingHeld = useGameStore((s) => s.vipHeatingHeld);
  const setVipHeatingHeld = useGameStore((s) => s.setVipHeatingHeld);
  const pressVipToss = useGameStore((s) => s.pressVipToss);
  const pressVipGarnish = useGameStore((s) => s.pressVipGarnish);
  const tickVip = useGameStore((s) => s.tickVip);

  // Drive smooth high-frequency VIP Rush physics loop
  useEffect(() => {
    if (!rush.active) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(1.0, Math.max(0, (now - last) / 1000));
      last = now;
      tickVip(dt);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [rush.active, tickVip]);

  // Keyboard W (heat) & Space (toss)
  useEffect(() => {
    if (!rush.active) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyW') {
        soundEngine.unlock();
        setVipHeatingHeld(true);
      } else if (e.code === 'Space') {
        e.preventDefault();
        soundEngine.unlock();
        const hit = pressVipToss();
        if (hit) soundEngine.playFlameWhoosh();
        else soundEngine.playWokSizzle(0.7);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyW') setVipHeatingHeld(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      setVipHeatingHeld(false);
    };
  }, [rush.active, setVipHeatingHeld, pressVipToss]);

  if (!rush.active) return null;

  const critic = VIP_CRITIC_LABELS[rush.criticType];
  const zoneLeft = Math.max(0, rush.sweetZoneCenter - rush.sweetZoneWidth / 2);
  const zoneWidth = rush.sweetZoneWidth;

  return (
    <>
      {/* Tab-Switch Auto-Freeze & 1.5s Resume Countdown */}
      {rush.paused && (
        <div className="fixed inset-0 z-50 bg-black/62 flex items-center justify-center p-4 pointer-events-auto animate-backdrop-fade">
          <div className="relative lacquer-modal rounded-2xl px-9 py-7 text-center animate-modal-pop overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2.5px] lacquer-accent-bar" />
            <div className="w-12 h-12 rounded-2xl bg-[#ffb460]/18 border border-[#ffb460]/45 flex items-center justify-center mx-auto mb-3">
              <Pause className="w-6 h-6 text-[#ffd089]" />
            </div>
            <div className="font-display text-3xl text-[#faf3e6]">
              {rush.resumeCountdownSec > 0 ? 'Resuming Rush...' : 'Rush Paused Safely'}
            </div>
            <div className="font-mono text-4xl font-bold text-[#ffd089] mt-2 tabular-nums">
              {rush.resumeCountdownSec > 0 ? `${rush.resumeCountdownSec.toFixed(1)}s` : 'TAB AWAY'}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Anchored Non-Obstructive Burner Controls */}
      <div
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        className="fixed left-1/2 -translate-x-1/2 z-30 w-[min(570px,calc(100vw-16px))] lacquer-modal rounded-2xl overflow-hidden pointer-events-auto animate-modal-pop"
      >
        <div className="h-[2.5px] w-full lacquer-accent-bar" />
        <div className="p-3 sm:p-4">
          <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="text-[10px] font-mono px-2 py-0.5 rounded-md font-bold border"
                  style={{
                    background: `${critic.accent}28`,
                    color: critic.accent,
                    borderColor: `${critic.accent}60`,
                  }}
                >
                  {critic.badge}
                </span>
                <span className="font-display text-xl sm:text-2xl leading-none text-[#faf3e6] truncate">
                  {critic.title}
                </span>
              </div>
              <div className="text-[10px] sm:text-[11px] font-mono text-[#cec0ae] mt-1 truncate">
                ORDER: {BASE_DISHES[rush.targetDishId].name} ·{' '}
                {rush.targetTraits.map((t) => TRAITS[t].name).join(' + ')}
              </div>
            </div>

            <div className="text-right font-mono tabular-nums shrink-0">
              <div className="text-xl sm:text-2xl font-bold leading-none text-[#ffd089]">
                {rush.timeRemainingSec.toFixed(1)}s
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#5ef29d] mt-1">
                {rush.multiplier.toFixed(2)}× · {Math.round(rush.score)} PTS
              </div>
            </div>
          </div>

          {/* Heat Bar with Moving Wok Hei Sweet Zone */}
          <div className="mb-2.5 sm:mb-3">
            <div className="flex justify-between text-[10px] sm:text-[11px] font-mono mb-1">
              <span className="text-[#cec0ae]">BURNER HEAT (HOLD)</span>
              <span
                className={
                  rush.scorchPenaltyActive ? 'text-[#ff7661] font-bold' : 'text-[#5ef29d] font-bold'
                }
              >
                {rush.scorchPenaltyActive ? 'SCORCHING!' : `${Math.round(rush.heat)}%`}
              </span>
            </div>
            <div className="relative h-6 rounded-xl bg-[#090608]/85 border border-[#ffb460]/25 overflow-hidden">
              {/* Sweet Zone */}
              <div
                className="absolute top-0 bottom-0 bg-[#38d980]/28 border-x-2 border-[#38d980]"
                style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }}
              />
              {/* Scorch Danger Zone */}
              <div className="absolute top-0 bottom-0 right-0 w-[8%] bg-[#d9463c]/40" />
              {/* Heat Needle */}
              <div
                className="absolute top-0.5 bottom-0.5 w-2.5 rounded-sm bg-gradient-to-b from-[#ffe09e] to-[#ff763b] shadow-[0_0_12px_#ff9f43] transition-all duration-75"
                style={{ left: `calc(${Math.min(97.5, Math.max(0, rush.heat))}% - 5px)` }}
              />
            </div>
          </div>

          {/* Controls Row: Heat Pump + Rhythmic Toss Ring */}
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 mb-2 sm:mb-2.5">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.stopPropagation();
                soundEngine.unlock();
                setVipHeatingHeld(true);
              }}
              onPointerUp={() => setVipHeatingHeld(false)}
              onPointerCancel={() => setVipHeatingHeld(false)}
              onPointerLeave={() => setVipHeatingHeld(false)}
              className={`py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 sm:gap-2 border transition cursor-pointer touch-none select-none ${
                vipHeatingHeld
                  ? 'bg-gradient-to-b from-[#e05246] to-[#b9322c] border-[#ffd089] text-white scale-[0.98]'
                  : 'bg-[#ffb460]/18 border-[#ffb460]/50 text-[#ffd089] hover:bg-[#ffb460]/28'
              }`}
            >
              <Flame className="w-4 h-4 shrink-0" />
              <span>Hold Burner (W)</span>
            </button>

            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => {
                soundEngine.unlock();
                const hit = pressVipToss();
                if (hit) soundEngine.playFlameWhoosh();
                else soundEngine.playWokSizzle(0.7);
              }}
              className={`py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 sm:gap-2 border transition cursor-pointer touch-none select-none ${
                rush.tossPromptActive
                  ? 'bg-[#facc15] border-white text-[#1a1008] animate-pulse shadow-[0_0_18px_rgba(250,204,21,0.55)]'
                  : 'bg-[#f6efe4]/[0.08] border-[#ffb460]/25 text-[#f6efe4] hover:bg-[#ffb460]/16'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {rush.tossPromptActive
                  ? `TOSS! (${rush.tossPromptTimeLeft.toFixed(1)}s)`
                  : 'Wok Toss'}
              </span>
            </button>
          </div>

          {/* 3 Garnish Finisher Buttons */}
          <div className="grid grid-cols-3 gap-2">
            {rush.garnishTargets.map((ingId, idx) => {
              const done = rush.garnishHitFlags[idx];
              return (
                <button
                  key={`${ingId}_${idx}`}
                  type="button"
                  disabled={done}
                  onClick={() => {
                    soundEngine.unlock();
                    if (pressVipGarnish(ingId)) soundEngine.playChime(true);
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-mono font-semibold border transition ${
                    done
                      ? 'bg-[#38d980]/20 border-[#38d980]/55 text-[#62f0a0]'
                      : 'bg-[#f6efe4]/[0.06] border-[#ffb460]/22 text-[#f2e8da] hover:border-[#ffd089] hover:bg-[#ffb460]/14 cursor-pointer'
                  }`}
                >
                  {done ? '✓ ' : '+ '}
                  {INGREDIENTS[ingId].shortName}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
