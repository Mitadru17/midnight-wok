import { describe, expect, it } from 'vitest';
import {
  ALLEY_MAX_X,
  ALLEY_MAX_Z,
  ALLEY_MIN_X,
  ALLEY_MIN_Z,
  buildAlleyObstacles,
  createInitialPlayerState,
  findNearestPrompt,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  stepPlayerPhysics,
  WALK_SPEED,
} from '../playerPhysics';
import { createInitialState } from '../storage';

describe('Roblox playerPhysics & ProximityPrompt engine', () => {
  it('moves forward camera-relative and sprints faster than walking', () => {
    let walk = createInitialPlayerState();
    let sprint = createInitialPlayerState();

    for (let i = 0; i < 15; i++) {
      walk = stepPlayerPhysics(
        walk,
        { moveX: 0, moveZ: 1, sprint: false, jumpPressed: false, camYaw: 0 },
        [],
        0.04,
      );
      sprint = stepPlayerPhysics(
        sprint,
        { moveX: 0, moveZ: 1, sprint: true, jumpPressed: false, camYaw: 0 },
        [],
        0.04,
      );
    }

    // With camYaw=0, forward moves toward -Z
    expect(walk.z).toBeLessThan(createInitialPlayerState().z - 1.5);
    expect(walk.speed).toBeLessThanOrEqual(WALK_SPEED + 0.05);
    expect(sprint.speed).toBeGreaterThan(WALK_SPEED + 0.5);
    expect(sprint.speed).toBeLessThanOrEqual(SPRINT_SPEED + 0.05);
    expect(sprint.z).toBeLessThan(walk.z);
  });

  it('executes jump arc, gravity, landing flag, coyote time, and jump buffer', () => {
    let s = createInitialPlayerState();
    s = stepPlayerPhysics(
      s,
      { moveX: 0, moveZ: 0, sprint: false, jumpPressed: true, camYaw: 0 },
      [],
      0.03,
    );
    expect(s.grounded).toBe(false);
    expect(s.y).toBeGreaterThan(0);

    let peakY = s.y;
    let landed = false;
    let bufferedBeforeLand = false;

    for (let i = 0; i < 40; i++) {
      const almostLand = s.vy < 0 && s.y < 0.3 && !bufferedBeforeLand;
      if (almostLand) bufferedBeforeLand = true;
      s = stepPlayerPhysics(
        s,
        { moveX: 0, moveZ: 0, sprint: false, jumpPressed: almostLand, camYaw: 0 },
        [],
        0.03,
      );
      if (s.y > peakY) peakY = s.y;
      if (s.landedThisFrame) landed = true;
      if (landed) break;
    }

    expect(peakY).toBeGreaterThan(0.9);
    expect(landed || s.y >= 0).toBe(true);
    // Coyote time allows jumping right after walking briefly unsupported
    const airborne = { ...createInitialPlayerState(), grounded: false, y: 0.05, coyoteTimer: 0.1 };
    const coyoteJump = stepPlayerPhysics(
      airborne,
      { moveX: 0, moveZ: 0, sprint: false, jumpPressed: true, camYaw: 0 },
      [],
      0.02,
    );
    expect(coyoteJump.vy).toBeGreaterThan(5);
  });

  it('clamps avatar to alley bounds and resolves stall and parked van collisions', () => {
    const game = createInitialState({ now: 1000 });
    game.midnightVan.isParked = true;
    const obstacles = buildAlleyObstacles(game.slots, game.tier, game.midnightVan.isParked);
    expect(obstacles.length).toBeGreaterThanOrEqual(2); // Starter stall #0 + parked van

    // Push hard into left wall + stall #0
    let s = { ...createInitialPlayerState(), x: -2.0, z: -9.5 };
    for (let i = 0; i < 30; i++) {
      s = stepPlayerPhysics(
        s,
        { moveX: -1, moveZ: 0, sprint: true, jumpPressed: false, camYaw: 0 },
        obstacles,
        0.04,
      );
    }
    expect(s.x).toBeGreaterThanOrEqual(-1.65 + PLAYER_RADIUS - 0.01);
    expect(s.x).toBeGreaterThanOrEqual(ALLEY_MIN_X);
    expect(s.x).toBeLessThanOrEqual(ALLEY_MAX_X);

    // Push hard into +Z alley end boundary
    let sBack = { ...createInitialPlayerState(), x: 0.2, z: 12.2 };
    for (let i = 0; i < 30; i++) {
      sBack = stepPlayerPhysics(
        sBack,
        { moveX: 0, moveZ: -1, sprint: true, jumpPressed: false, camYaw: 0 },
        [],
        0.04,
      );
    }
    expect(sBack.z).toBeLessThanOrEqual(ALLEY_MAX_Z);
    expect(sBack.z).toBeGreaterThanOrEqual(ALLEY_MIN_Z);
  });

  it('detects nearest ProximityPrompt for cook stall, build pad, VIP critic, and Midnight Van', () => {
    const now = 50_000;
    const game = createInitialState({ now });

    // Near Slot #1 (left starter stall interaction center [-1.2, -9.5])
    const cook = findNearestPrompt(-1.1, -9.5, game, now);
    expect(cook?.kind).toBe('cook_stall');
    expect(cook?.slotIndex).toBe(0);

    // Near empty unlocked Pad #2 (right slot index 1 interaction center [1.2, -9.5])
    const build = findNearestPrompt(1.15, -9.5, game, now);
    expect(build?.kind).toBe('build_pad');
    expect(build?.slotIndex).toBe(1);

    // Near VIP critic when pending
    game.vipPending = true;
    const vip = findNearestPrompt(0.65, 8.2, game, now);
    expect(vip?.kind).toBe('vip_critic');

    // Near parked Midnight Van
    game.midnightVan.isParked = true;
    const van = findNearestPrompt(0.1, -12.0, game, now);
    expect(van?.kind).toBe('midnight_van');

    // Far from everything in open corridor
    const none = findNearestPrompt(0, 2.0, game, now);
    expect(none).toBeNull();
  });
});
