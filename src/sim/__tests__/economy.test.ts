import { describe, expect, it } from 'vitest';
import {
  advanceSimulation,
  advanceWokHeat,
  computeAfkReceipt,
  computeAlleyRates,
  getMaxWokHeat,
  getWokHeatChargeSeconds,
} from '../economy';
import { createInitialState } from '../storage';

describe('Economy & Real-Timestamp AFK Engine', () => {
  it('charges Wok Heat every 90s base and respects cap 5 -> 8', () => {
    const state = createInitialState({ now: 1000 });
    expect(getWokHeatChargeSeconds(0)).toBe(90);
    expect(getWokHeatChargeSeconds(2)).toBe(74);
    expect(getMaxWokHeat(0)).toBe(5);
    expect(getMaxWokHeat(3)).toBe(8);
    expect(getMaxWokHeat(9)).toBe(8);

    const charged = advanceWokHeat({ ...state, wokHeat: 1, wokHeatProgressSec: 0 }, 200);
    expect(charged.wokHeat).toBe(3); // 2 charges in 180s
    expect(charged.gained).toBe(2);
    expect(charged.wokHeatProgressSec).toBeCloseTo(20, 2);

    const capped = advanceWokHeat({ ...state, wokHeat: 3 }, 5000);
    expect(capped.wokHeat).toBe(5);
    expect(capped.wokHeatProgressSec).toBe(0);
  });

  it('caps offline earnings at 8 hours and ignores < 20s absences', () => {
    const start = 1_700_000_000_000;
    const base = createInitialState({ now: start });

    const short = computeAfkReceipt(base, start + 15_000);
    expect(short.receipt).toBeNull();

    const away3m = computeAfkReceipt(base, start + 180_000);
    expect(away3m.receipt).not.toBeNull();
    expect(away3m.receipt!.cashEarned).toBeGreaterThan(0);
    expect(away3m.receipt!.wokHeatGained).toBe(2);
    expect(away3m.receipt!.cappedHours).toBe(false);

    const away20h = computeAfkReceipt(base, start + 20 * 3600 * 1000);
    expect(away20h.receipt).not.toBeNull();
    expect(away20h.receipt!.elapsedSec).toBe(8 * 3600);
    expect(away20h.receipt!.cappedHours).toBe(true);
  });

  it('applies 3x traffic boost during Viral Street Queue', () => {
    const now = 1_700_000_000_000;
    const base = createInitialState({ now });
    const normal = computeAlleyRates(base, now);
    const viral = computeAlleyRates({ ...base, viralQueueEndsAt: now + 600_000 }, now);
    expect(viral.viralActive).toBe(true);
    expect(viral.bowlsPerSec).toBeCloseTo(normal.bowlsPerSec * 3, 2);
    expect(viral.cashPerSec).toBeGreaterThan(normal.cashPerSec * 3);
  });

  it('advances Midnight Van arrival after scheduled wait window', () => {
    const start = 1_700_000_000_000;
    const base = createInitialState({ now: start });
    expect(base.midnightVan.isParked).toBe(false);
    const res = advanceSimulation(base, base.midnightVan.nextArrivalAt + 5000);
    expect(res.nextState.midnightVan.isParked).toBe(true);
    expect(res.vanArrived).toBe(true);
  });
});
