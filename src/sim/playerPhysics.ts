import { getUnlockedSlotCount, SLOT_ITEMS, SLOT_POSITIONS } from './data';
import type { AlleySlotState, GameState, ProximityPromptTarget } from './types';

export const PLAYER_SPAWN = {
  x: 0.35,
  y: 0,
  z: -5.8,
  yaw: Math.PI, // Facing -Z toward starter Stall #1 and back torii sign
} as const;

export const WALK_SPEED = 4.2;
export const SPRINT_SPEED = 6.6;
export const JUMP_VELOCITY = 7.4;
export const GRAVITY = 22.0;
export const COYOTE_TIME = 0.12;
export const JUMP_BUFFER = 0.1;
export const ALLEY_MIN_X = -3.45;
export const ALLEY_MAX_X = 3.45;
export const ALLEY_MIN_Z = -13.6;
export const ALLEY_MAX_Z = 13.0;
export const PLAYER_RADIUS = 0.36;

export interface PlayerSimState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  landedThisFrame: boolean;
}

export interface SolidBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlayerMoveInput {
  moveX: number; // -1 left .. +1 right (camera-relative)
  moveZ: number; // -1 back .. +1 forward (camera-relative)
  sprint: boolean;
  jumpPressed: boolean;
  camYaw: number;
}

export function createInitialPlayerState(): PlayerSimState {
  return {
    x: PLAYER_SPAWN.x,
    y: PLAYER_SPAWN.y,
    z: PLAYER_SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: PLAYER_SPAWN.yaw,
    speed: 0,
    grounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    landedThisFrame: false,
  };
}

export function buildAlleyObstacles(
  slots: AlleySlotState[],
  tier: number,
  vanParked: boolean,
): SolidBox[] {
  const obstacles: SolidBox[] = [];
  const unlockedCount = getUnlockedSlotCount(tier);

  for (const slot of slots) {
    if (slot.index >= unlockedCount || !slot.itemType) continue;
    const pos = SLOT_POSITIONS[slot.index];
    if (!pos) continue;
    obstacles.push({
      minX: pos.side === 'left' ? -4.2 : 1.65,
      maxX: pos.side === 'left' ? -1.65 : 4.2,
      minZ: pos.z - 1.25,
      maxZ: pos.z + 1.25,
    });
  }

  if (vanParked) {
    obstacles.push({
      minX: -1.75,
      maxX: 1.95,
      minZ: -13.4,
      maxZ: -11.0,
    });
  }

  return obstacles;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  box: SolidBox,
): { x: number; z: number } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z };
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
    };
  }

  // Center is inside box — push out along shallowest axis
  const penLeft = Math.abs(x - box.minX);
  const penRight = Math.abs(box.maxX - x);
  const penTop = Math.abs(z - box.minZ);
  const penBot = Math.abs(box.maxZ - z);
  const minPen = Math.min(penLeft, penRight, penTop, penBot);

  if (minPen === penLeft) return { x: box.minX - radius, z };
  if (minPen === penRight) return { x: box.maxX + radius, z };
  if (minPen === penTop) return { x, z: box.minZ - radius };
  return { x, z: box.maxZ + radius };
}

export function stepPlayerPhysics(
  state: PlayerSimState,
  input: PlayerMoveInput,
  obstacles: SolidBox[],
  dtRaw: number,
): PlayerSimState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.08);
  if (dt === 0) {
    return { ...state, landedThisFrame: false };
  }

  // Camera sits behind player at (+sin(camYaw), +cos(camYaw)) * dist
  const fwdX = -Math.sin(input.camYaw);
  const fwdZ = -Math.cos(input.camYaw);
  const rightX = Math.cos(input.camYaw);
  const rightZ = -Math.sin(input.camYaw);

  let wishX = fwdX * input.moveZ + rightX * input.moveX;
  let wishZ = fwdZ * input.moveZ + rightZ * input.moveX;
  const wishMag = Math.hypot(wishX, wishZ);
  if (wishMag > 1.0) {
    wishX /= wishMag;
    wishZ /= wishMag;
  }

  const maxSpeed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const targetVx = wishX * maxSpeed;
  const targetVz = wishZ * maxSpeed;

  const accel = state.grounded ? 16.0 : 8.5;
  const blend = 1 - Math.exp(-accel * dt);
  let vx = state.vx + (targetVx - state.vx) * blend;
  let vz = state.vz + (targetVz - state.vz) * blend;

  // Snap tiny residual drift to clean zero
  if (wishMag < 0.02 && Math.hypot(vx, vz) < 0.04) {
    vx = 0;
    vz = 0;
  }

  let x = state.x + vx * dt;
  let z = state.z + vz * dt;

  for (const box of obstacles) {
    const resolved = resolveCircleAABB(x, z, PLAYER_RADIUS, box);
    x = resolved.x;
    z = resolved.z;
  }

  x = Math.max(ALLEY_MIN_X, Math.min(ALLEY_MAX_X, x));
  z = Math.max(ALLEY_MIN_Z, Math.min(ALLEY_MAX_Z, z));

  const speed = Math.hypot(vx, vz);

  // Smooth Roblox-style character turn toward movement direction
  let yaw = state.yaw;
  if (speed > 0.2 && wishMag > 0.05) {
    const targetYaw = Math.atan2(wishX, wishZ);
    const turnBlend = 1 - Math.exp(-14.0 * dt);
    yaw = yaw + normalizeAngleDiff(targetYaw, yaw) * turnBlend;
  }

  // Coyote time + Jump buffer
  const prevGrounded = state.grounded;
  let coyoteTimer = prevGrounded ? COYOTE_TIME : Math.max(0, state.coyoteTimer - dt);
  let jumpBufferTimer = input.jumpPressed
    ? JUMP_BUFFER
    : Math.max(0, state.jumpBufferTimer - dt);

  let vy = state.vy;
  let y = state.y;
  let grounded = prevGrounded;

  if (jumpBufferTimer > 0 && coyoteTimer > 0) {
    vy = JUMP_VELOCITY;
    grounded = false;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
  }

  if (!grounded || vy > 0) {
    vy -= GRAVITY * dt;
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      vy = 0;
      grounded = true;
      coyoteTimer = COYOTE_TIME;
    } else {
      grounded = false;
    }
  } else {
    y = 0;
    vy = 0;
  }

  const landedThisFrame = !prevGrounded && grounded;

  return {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    yaw,
    speed,
    grounded,
    coyoteTimer,
    jumpBufferTimer,
    landedThisFrame,
  };
}

export function findNearestPrompt(
  px: number,
  pz: number,
  state: Pick<
    GameState,
    'slots' | 'tier' | 'recipes' | 'vipPending' | 'vipRush' | 'viralQueueEndsAt' | 'midnightVan'
  >,
  now: number,
): ProximityPromptTarget | null {
  const unlockedCount = getUnlockedSlotCount(state.tier);
  let best: { dist: number; target: ProximityPromptTarget } | null = null;

  const consider = (dist: number, radius: number, target: ProximityPromptTarget) => {
    if (dist > radius) return;
    if (!best || dist < best.dist) {
      best = { dist, target };
    }
  };

  for (const slot of state.slots) {
    if (slot.index >= unlockedCount) continue;
    const pos = SLOT_POSITIONS[slot.index];
    if (!pos) continue;
    const sideDir = pos.side === 'left' ? 1 : -1;
    const ix = pos.x + sideDir * 1.65;
    const iz = pos.z;
    const dist = Math.hypot(px - ix, pz - iz);

    if (slot.itemType) {
      const def = SLOT_ITEMS[slot.itemType];
      if (def.kind === 'cooking') {
        const rec = slot.assignedRecipeId
          ? state.recipes.find((r) => r.id === slot.assignedRecipeId)
          : state.recipes[0];
        const price = Math.max(1, Math.round((rec?.unitPrice ?? 12) * (1 + (slot.level - 1) * 0.25)));
        consider(dist, 2.65, {
          id: `cook_stall_${slot.index}`,
          kind: 'cook_stall',
          title: `Cook & Serve · ${def.name}`,
          subtitle: `+¥${price} instant · [F] Manage`,
          shortAction: 'COOK',
          slotIndex: slot.index,
          x: ix,
          z: iz,
          accentColor: def.color,
        });
      } else {
        consider(dist, 2.65, {
          id: `manage_slot_${slot.index}`,
          kind: 'manage_slot',
          title: `Manage · ${def.name}`,
          subtitle: 'Upgrade or inspect synergies',
          shortAction: 'EDIT',
          slotIndex: slot.index,
          x: ix,
          z: iz,
          accentColor: def.color,
        });
      }
    } else {
      consider(dist, 2.55, {
        id: `build_pad_${slot.index}`,
        kind: 'build_pad',
        title: `Build Stall · Pad #${slot.index + 1}`,
        subtitle: 'Open Alley Build to construct',
        shortAction: 'BUILD',
        slotIndex: slot.index,
        x: ix,
        z: iz,
        accentColor: '#38bdf8',
      });
    }
  }

  // VIP Critic near alley entrance
  if ((state.vipPending || now < state.viralQueueEndsAt) && !state.vipRush.active) {
    const vx = 0.65;
    const vz = 8.2;
    consider(Math.hypot(px - vx, pz - vz), 3.0, {
      id: 'vip_critic',
      kind: 'vip_critic',
      title: 'VIP Critic Rush',
      subtitle: '40s Wok Challenge · 3x Viral Queue',
      shortAction: 'VIP',
      x: vx,
      z: vz,
      accentColor: '#c084fc',
    });
  }

  // Midnight Supplier Van parked at alley mouth
  if (state.midnightVan.isParked) {
    const mx = 0.1;
    const mz = -12.2;
    consider(Math.hypot(px - mx, pz - mz), 3.4, {
      id: 'midnight_van',
      kind: 'midnight_van',
      title: 'Midnight Supplier Van',
      subtitle: 'Rare black-market spices & relics',
      shortAction: 'VAN',
      x: mx,
      z: mz,
      accentColor: '#ff9f43',
    });
  }

  return best ? (best as { dist: number; target: ProximityPromptTarget }).target : null;
}
