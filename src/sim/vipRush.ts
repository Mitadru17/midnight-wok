import { VIRAL_QUEUE_DURATION_SEC } from './data';
import { computeAlleyRates, getGlobalViralDurationMult } from './economy';
import type {
  BaseDishId,
  GameState,
  IngredientId,
  TraitId,
  VipCriticType,
  VipRushResult,
  VipRushState,
} from './types';

export const VIP_RUSH_DURATION_SEC = 40;
export const VIP_RESUME_COUNTDOWN_SEC = 1.5;
export const VIP_HEAT_COST = 2;

const CRITIC_POOL: VipCriticType[] = ['food_vlogger', 'syndicate_boss', 'ghost_michelin'];

export const VIP_CRITIC_LABELS: Record<VipCriticType, { title: string; badge: string; accent: string }> = {
  food_vlogger: { title: 'Neon Food Vlogger', badge: 'LIVE STREAM', accent: '#38bdf8' },
  syndicate_boss: { title: 'Midnight Syndicate Boss', badge: 'HIGH TIP', accent: '#ff9f43' },
  ghost_michelin: { title: 'Ghost Michelin Critic', badge: 'APEX REP', accent: '#c084fc' },
};

export function createIdleVipRush(): VipRushState {
  return {
    active: false,
    paused: false,
    resumeCountdownSec: 0,
    criticType: 'food_vlogger',
    targetDishId: 'street_ramen',
    targetTraits: ['dragon_breath', 'mala_trance'],
    timeRemainingSec: VIP_RUSH_DURATION_SEC,
    totalDurationSec: VIP_RUSH_DURATION_SEC,
    heat: 50,
    sweetZoneCenter: 55,
    sweetZoneWidth: 24,
    multiplier: 1.0,
    maxMultiplierReached: 1.0,
    score: 0,
    elapsedSec: 0,
    nextTossAtSec: 4.5,
    tossPromptActive: false,
    tossPromptTimeLeft: 0,
    tossHits: 0,
    tossAttempts: 0,
    lastTossFlareAt: 0,
    scorchPenaltyActive: false,
    garnishTargets: ['crispy_shallot', 'yuzu_zest', 'ghost_chili_oil'],
    garnishHitFlags: [false, false, false],
    garnishCompleted: 0,
    lastResult: null,
  };
}

export function startVipRush(
  state: GameState,
  now: number,
  options?: { forceFree?: boolean; criticType?: VipCriticType },
): { ok: boolean; nextState: GameState; reason?: string } {
  if (state.vipRush.active) {
    return { ok: false, nextState: state, reason: 'VIP Rush already active.' };
  }

  const isFree = options?.forceFree || state.vipPending;
  if (!isFree && state.wokHeat < VIP_HEAT_COST) {
    return { ok: false, nextState: state, reason: `Requires ${VIP_HEAT_COST} Wok Heat charges.` };
  }

  const pickIdx = Math.floor(now / 1000) % CRITIC_POOL.length;
  const criticType = options?.criticType ?? CRITIC_POOL[pickIdx];

  const dishes: BaseDishId[] = ['street_ramen', 'charcoal_skewers'];
  if (state.tier >= 2) dishes.push('soup_dumplings', 'crispy_bao');
  if (state.tier >= 3) dishes.push('imperial_fried_rice');
  const targetDishId = dishes[Math.floor(state.bowlsServed + now) % dishes.length];

  const traitPool: TraitId[] = ['dragon_breath', 'mala_trance', 'electric_citrus', 'hypnotic_broth', 'frost_shatter'];
  const t1 = traitPool[Math.floor(now / 3000) % traitPool.length];
  const t2 = traitPool[(Math.floor(now / 3000) + 2) % traitPool.length];

  const garnishPool: IngredientId[] = ['crispy_shallot', 'yuzu_zest', 'ghost_chili_oil', 'sichuan_peppercorn', 'aged_soy_glaze', 'star_anise'];
  const g0 = garnishPool[Math.floor(now / 1700) % garnishPool.length];
  const g1 = garnishPool[(Math.floor(now / 1700) + 2) % garnishPool.length];
  const g2 = garnishPool[(Math.floor(now / 1700) + 4) % garnishPool.length];

  const rush: VipRushState = {
    ...createIdleVipRush(),
    active: true,
    paused: false,
    resumeCountdownSec: 0,
    criticType,
    targetDishId,
    targetTraits: [t1, t2],
    timeRemainingSec: VIP_RUSH_DURATION_SEC,
    totalDurationSec: VIP_RUSH_DURATION_SEC,
    heat: 48,
    sweetZoneCenter: 54,
    sweetZoneWidth: 26,
    nextTossAtSec: 4.5,
    garnishTargets: [g0, g1, g2],
    garnishHitFlags: [false, false, false],
    lastResult: state.vipRush.lastResult,
  };

  return {
    ok: true,
    nextState: {
      ...state,
      wokHeat: isFree ? state.wokHeat : Math.max(0, state.wokHeat - VIP_HEAT_COST),
      vipPending: false,
      vipRush: rush,
      cameraPreset: 'wok',
    },
  };
}

export function pauseVipRush(rush: VipRushState): VipRushState {
  if (!rush.active) return rush;
  return {
    ...rush,
    paused: true,
    resumeCountdownSec: 0,
  };
}

export function beginResumeVipRush(rush: VipRushState): VipRushState {
  if (!rush.active || !rush.paused) return rush;
  return {
    ...rush,
    paused: true,
    resumeCountdownSec: VIP_RESUME_COUNTDOWN_SEC,
  };
}

export function tickVipRush(rush: VipRushState, dtSec: number, isHeating: boolean): {
  rush: VipRushState;
  finished: boolean;
} {
  if (!rush.active) return { rush, finished: false };

  const rawDt = Math.max(0, dtSec);
  const dt = Math.min(0.25, rawDt);

  // Resume countdown after returning from background tab tracks real elapsed time
  if (rush.paused) {
    if (rush.resumeCountdownSec > 0) {
      const nextCountdown = Math.max(0, rush.resumeCountdownSec - Math.min(2.0, rawDt));
      if (nextCountdown <= 0) {
        return {
          rush: { ...rush, paused: false, resumeCountdownSec: 0 },
          finished: false,
        };
      }
      return {
        rush: { ...rush, resumeCountdownSec: +nextCountdown.toFixed(2) },
        finished: false,
      };
    }
    return { rush, finished: false };
  }

  const elapsedSec = rush.elapsedSec + dt;
  const timeRemainingSec = Math.max(0, rush.timeRemainingSec - dt);

  // Move sweet zone gently between ~30 and ~74
  const sweetZoneCenter = 52 + Math.sin(elapsedSec * 0.65) * 16 + Math.sin(elapsedSec * 1.35) * 5;
  const heatRate = isHeating ? 38 : -24;
  const heat = Math.min(100, Math.max(0, rush.heat + heatRate * dt));

  const halfZone = rush.sweetZoneWidth / 2;
  const inSweetZone = Math.abs(heat - sweetZoneCenter) <= halfZone;
  const scorched = heat >= 92;

  let multiplier = rush.multiplier;
  if (scorched) {
    multiplier = Math.max(1.0, multiplier - dt * 0.85);
  } else if (inSweetZone) {
    multiplier = Math.min(4.0, multiplier + dt * 0.42);
  } else {
    multiplier = Math.max(1.0, multiplier - dt * 0.14);
  }

  const scoreGain = (inSweetZone ? 35 : scorched ? 2 : 10) * multiplier * dt;
  const score = rush.score + scoreGain;

  let nextTossAtSec = rush.nextTossAtSec;
  let tossPromptActive = rush.tossPromptActive;
  let tossPromptTimeLeft = rush.tossPromptTimeLeft;

  if (tossPromptActive) {
    tossPromptTimeLeft = Math.max(0, tossPromptTimeLeft - dt);
    if (tossPromptTimeLeft <= 0) {
      tossPromptActive = false;
      nextTossAtSec = elapsedSec + 4.4;
    }
  } else if (elapsedSec >= nextTossAtSec && timeRemainingSec > 2.5) {
    tossPromptActive = true;
    tossPromptTimeLeft = 2.6;
  }

  const updated: VipRushState = {
    ...rush,
    elapsedSec: +elapsedSec.toFixed(3),
    timeRemainingSec: +timeRemainingSec.toFixed(2),
    sweetZoneCenter: +sweetZoneCenter.toFixed(2),
    heat: +heat.toFixed(2),
    multiplier: +multiplier.toFixed(2),
    maxMultiplierReached: Math.max(rush.maxMultiplierReached, +multiplier.toFixed(2)),
    score: +score.toFixed(1),
    nextTossAtSec,
    tossPromptActive,
    tossPromptTimeLeft: +tossPromptTimeLeft.toFixed(2),
    scorchPenaltyActive: scorched,
  };

  return { rush: updated, finished: timeRemainingSec <= 0 };
}

export function triggerWokToss(rush: VipRushState, now: number): {
  rush: VipRushState;
  hit: boolean;
} {
  if (!rush.active || rush.paused) return { rush, hit: false };

  const tossAttempts = rush.tossAttempts + 1;
  if (rush.tossPromptActive) {
    const nextMult = Math.min(4.0, +(rush.multiplier + 0.45).toFixed(2));
    return {
      hit: true,
      rush: {
        ...rush,
        tossAttempts,
        tossHits: rush.tossHits + 1,
        tossPromptActive: false,
        tossPromptTimeLeft: 0,
        nextTossAtSec: rush.elapsedSec + 4.5,
        multiplier: nextMult,
        maxMultiplierReached: Math.max(rush.maxMultiplierReached, nextMult),
        score: +(rush.score + 180 * nextMult).toFixed(1),
        heat: Math.max(25, rush.heat - 6), // flipping vents excess heat
        lastTossFlareAt: now,
      },
    };
  }

  return {
    hit: false,
    rush: {
      ...rush,
      tossAttempts,
      heat: Math.max(15, rush.heat - 4),
      lastTossFlareAt: now,
    },
  };
}

export function applyVipGarnish(rush: VipRushState, ingredientId: IngredientId): {
  rush: VipRushState;
  matched: boolean;
} {
  if (!rush.active || rush.paused) return { rush, matched: false };
  const idx = rush.garnishTargets.findIndex((id, i) => id === ingredientId && !rush.garnishHitFlags[i]);
  if (idx === -1) return { rush, matched: false };

  const nextFlags = [...rush.garnishHitFlags];
  nextFlags[idx] = true;
  const completed = nextFlags.filter(Boolean).length;
  const nextMult = Math.min(4.0, +(rush.multiplier + 0.25).toFixed(2));

  return {
    matched: true,
    rush: {
      ...rush,
      garnishHitFlags: nextFlags,
      garnishCompleted: completed,
      multiplier: nextMult,
      maxMultiplierReached: Math.max(rush.maxMultiplierReached, nextMult),
      score: +(rush.score + 240 * nextMult).toFixed(1),
    },
  };
}

export function completeVipRush(state: GameState, now: number): {
  nextState: GameState;
  result: VipRushResult;
} {
  const rush = state.vipRush;
  const rates = computeAlleyRates(state, now);
  const basePayout = Math.max(180, rates.cashPerSec * 45);
  const criticMult =
    rush.criticType === 'syndicate_boss' ? 1.35 : rush.criticType === 'ghost_michelin' ? 1.25 : 1.0;
  const scoreFactor = Math.max(0.65, rush.score / 850);
  const cashPayout = Math.round(basePayout * scoreFactor * (1 + rush.garnishCompleted * 0.22) * criticMult);
  const repBonus = Math.round((45 + rush.tossHits * 12 + rush.garnishCompleted * 18) * (rush.criticType === 'ghost_michelin' ? 1.45 : 1.0));
  const grade: VipRushResult['grade'] =
    rush.score >= 2200 ? 'S' : rush.score >= 1450 ? 'A' : rush.score >= 850 ? 'B' : 'C';

  const viralDurationSec = Math.round(VIRAL_QUEUE_DURATION_SEC * getGlobalViralDurationMult(state));

  const result: VipRushResult = {
    criticType: rush.criticType,
    score: Math.round(rush.score),
    maxMultiplier: +rush.maxMultiplierReached.toFixed(2),
    tossHits: rush.tossHits,
    garnishHits: rush.garnishCompleted,
    cashPayout,
    repBonus,
    viralDurationSec,
    grade,
    completedAt: now,
  };

  return {
    result,
    nextState: {
      ...state,
      cash: +(state.cash + cashPayout).toFixed(2),
      lifetimeCash: +(state.lifetimeCash + cashPayout).toFixed(2),
      streetRep: +(state.streetRep + repBonus).toFixed(2),
      cameraPreset: 'play',
      viralQueueEndsAt: Math.max(state.viralQueueEndsAt, now + viralDurationSec * 1000),
      vipRush: {
        ...createIdleVipRush(),
        lastResult: result,
      },
    },
  };
}
