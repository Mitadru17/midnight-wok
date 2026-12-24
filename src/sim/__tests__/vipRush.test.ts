import { describe, expect, it } from 'vitest';
import { createInitialState } from '../storage';
import {
  applyVipGarnish,
  beginResumeVipRush,
  completeVipRush,
  pauseVipRush,
  startVipRush,
  tickVipRush,
  triggerWokToss,
} from '../vipRush';

describe('VIP Critic Rush Minigame', () => {
  it('spends 2 Wok Heat on start and climbs multiplier inside sweet zone', () => {
    const base = createInitialState({ now: 1_700_000_000_000 });
    expect(base.wokHeat).toBe(2);
    const started = startVipRush(base, 1_700_000_000_000);
    expect(started.ok).toBe(true);
    expect(started.nextState.wokHeat).toBe(0);

    let rush = started.nextState.vipRush;
    for (let i = 0; i < 15; i++) {
      // keep right near sweet zone center
      const heating = rush.heat < rush.sweetZoneCenter;
      const step = tickVipRush(rush, 0.2, heating);
      rush = step.rush;
    }
    expect(rush.multiplier).toBeGreaterThan(1.4);
    expect(rush.score).toBeGreaterThan(100);
  });

  it('scores toss prompt hits and garnish drops', () => {
    const started = startVipRush(createInitialState({ now: 10_000 }), 10_000, { forceFree: true });
    let rush = { ...started.nextState.vipRush, tossPromptActive: true, tossPromptTimeLeft: 2.0 };
    const tossed = triggerWokToss(rush, 11_000);
    expect(tossed.hit).toBe(true);
    expect(tossed.rush.tossHits).toBe(1);
    expect(tossed.rush.multiplier).toBeGreaterThan(1.3);

    const target = tossed.rush.garnishTargets[0];
    const garnished = applyVipGarnish(tossed.rush, target);
    expect(garnished.matched).toBe(true);
    expect(garnished.rush.garnishCompleted).toBe(1);
  });

  it('pauses on tab switch and requires 1.5s resume countdown before ticking', () => {
    const started = startVipRush(createInitialState({ now: 20_000 }), 20_000, { forceFree: true });
    const paused = pauseVipRush(started.nextState.vipRush);
    const stillPaused = tickVipRush(paused, 0.25, true);
    expect(stillPaused.rush.timeRemainingSec).toBe(paused.timeRemainingSec);

    let resuming = beginResumeVipRush(paused);
    expect(resuming.resumeCountdownSec).toBe(1.5);
    resuming = tickVipRush(resuming, 0.25, false).rush;
    expect(resuming.paused).toBe(true);
    expect(resuming.resumeCountdownSec).toBe(1.25);

    // Finish countdown
    for (let i = 0; i < 6; i++) {
      resuming = tickVipRush(resuming, 0.25, false).rush;
    }
    expect(resuming.paused).toBe(false);
    expect(resuming.resumeCountdownSec).toBe(0);
  });

  it('awards instant cash payout and 12-min Viral Street Queue on completion', () => {
    const now = 1_700_000_000_000;
    const base = createInitialState({ now });
    const started = startVipRush(base, now, { forceFree: true });
    const ready = { ...started.nextState, vipRush: { ...started.nextState.vipRush, score: 1650, tossHits: 3, garnishCompleted: 2 } };
    const done = completeVipRush(ready, now + 40_000);
    expect(done.result.cashPayout).toBeGreaterThan(150);
    expect(done.nextState.cash).toBeCloseTo(base.cash + done.result.cashPayout, 2);
    expect(done.nextState.viralQueueEndsAt).toBe(now + 40_000 + 720_000);
    expect(done.nextState.vipRush.active).toBe(false);
  });
});
