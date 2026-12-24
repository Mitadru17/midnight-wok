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
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center pointer-events-auto">
          <div className="hud-panel rounded-2xl px-8 py-6 text-center">
            <Pause className="w-8 h-8 text-[#ff9f43] mx-auto mb-2" />
            <div className="font-display text-3xl text-white">
              {rush.resumeCountdownSec > 0 ? 'Resuming Rush...' : 'Rush Paused Safely'}
            </div>
            <div className="font-mono text-4xl font-bold text-[#ffbe76] mt-2 tabular-nums">
              {rush.resumeCountdownSec > 0 ? `${rush.resumeCountdownSec.toFixed(1)}s` : 'TAB AWAY'}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Anchored Non-Obstructive Burner Controls */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[560px] max-w-[calc(100vw-24px)] hud-panel rounded-2xl p-4 pointer-events-auto">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded font-bold" style={{ background: `${critic.accent}33`, color: critic.accent }}>
                {critic.badge}
              </span>
              <span className="font-display text-xl text-white">{critic.title}</span>
            </div>
            <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
              ORDER: {BASE_DISHES[rush.targetDishId].name} ·{' '}
              {rush.targetTraits.map((t) => TRAITS[t].name).join(' + ')}
            </div>
          </div>

          <div className="text-right font-mono tabular-nums">
            <div className="text-2xl font-bold text-[#ffbe76]">{rush.timeRemainingSec.toFixed(1)}s</div>
            <div className="text-xs text-[#2ed573]">
              {rush.multiplier.toFixed(2)}x · {Math.round(rush.score)} PTS
            </div>
          </div>
        </div>

        {/* Heat Bar with Moving Wok Hei Sweet Zone */}
        <div className="mb-3">
          <div className="flex justify-between text-[10px] font-mono text-zinc-400 mb-1">
            <span>BURNER HEAT (HOLD W / BUTTON)</span>
            <span className={rush.scorchPenaltyActive ? 'text-[#ff4d4f] font-bold' : 'text-[#2ed573]'}>
              {rush.scorchPenaltyActive ? 'SCORCHING!' : `${Math.round(rush.heat)}%`}
            </span>
          </div>
          <div className="relative h-6 rounded-lg bg-black/60 border border-white/15 overflow-hidden">
            {/* Sweet Zone */}
            <div
              className="absolute top-0 bottom-0 bg-[#2ed573]/30 border-x-2 border-[#2ed573]"
              style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }}
            />
            {/* Scorch Danger Zone */}
            <div className="absolute top-0 bottom-0 right-0 w-[8%] bg-[#ff4d4f]/35" />
            {/* Heat Needle */}
            <div
              className="absolute top-0.5 bottom-0.5 w-2 rounded-sm bg-[#ff9f43] shadow-[0_0_10px_#ff9f43] transition-all duration-75"
              style={{ left: `calc(${Math.min(98, Math.max(0, rush.heat))}% - 4px)` }}
            />
          </div>
        </div>

        {/* Controls Row: Heat Pump + Rhythmic Toss Ring */}
        <div className="grid grid-cols-2 gap-2.5 mb-3">
          <button
            type="button"
            onPointerDown={() => {
              soundEngine.unlock();
              setVipHeatingHeld(true);
            }}
            onPointerUp={() => setVipHeatingHeld(false)}
            onPointerLeave={() => setVipHeatingHeld(false)}
            className={`py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 border transition cursor-pointer ${
              vipHeatingHeld
                ? 'bg-[#ff4d4f] border-[#ff9f43] text-white scale-[0.98]'
                : 'bg-[#ff9f43]/20 border-[#ff9f43]/50 text-[#ffbe76] hover:bg-[#ff9f43]/30'
            }`}
          >
            <Flame className="w-4 h-4" />
            Pump Burner (W / Hold)
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              const hit = pressVipToss();
              if (hit) soundEngine.playFlameWhoosh();
              else soundEngine.playWokSizzle(0.7);
            }}
            className={`py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 border transition cursor-pointer ${
              rush.tossPromptActive
                ? 'bg-[#facc15] border-white text-[#0c0c10] animate-pulse'
                : 'bg-white/10 border-white/15 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {rush.tossPromptActive ? `TOSS NOW! (${rush.tossPromptTimeLeft.toFixed(1)}s)` : 'Wok Toss (SPACE)'}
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
                className={`py-1.5 px-2 rounded-lg text-[10px] font-mono border transition ${
                  done
                    ? 'bg-[#2ed573]/20 border-[#2ed573]/50 text-[#2ed573]'
                    : 'bg-white/5 border-white/15 text-zinc-200 hover:border-[#ff9f43] cursor-pointer'
                }`}
              >
                {done ? '✓ ' : '+ '}
                {INGREDIENTS[ingId].shortName}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
