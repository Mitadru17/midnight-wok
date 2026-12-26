import { createInitialPlayerState, PLAYER_SPAWN, type PlayerSimState } from './playerPhysics';

/**
 * Mutable zero-rerender runtime bridge shared between keyboard/touch UI,
 * PlayerAvatar physics loop, and CameraRig follow camera.
 */
export const playerInput = {
  keys: {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
  },
  joyX: 0,
  joyZ: 0,
  jumpQueued: false,

  camYaw: 0, // Camera behind player looking down -Z
  camPitch: 0.28,
  camDistance: 5.2,
  camYawDelta: 0,
  camPitchDelta: 0,
  camZoomDelta: 0,
  shiftLock: false,

  playerState: createInitialPlayerState() as PlayerSimState,
  cookAnimUntil: 0,
  cheerAnimUntil: 0,

  setKey(code: string, pressed: boolean) {
    if (code === 'KeyW' || code === 'ArrowUp') this.keys.forward = pressed;
    else if (code === 'KeyS' || code === 'ArrowDown') this.keys.backward = pressed;
    else if (code === 'KeyA' || code === 'ArrowLeft') this.keys.left = pressed;
    else if (code === 'KeyD' || code === 'ArrowRight') this.keys.right = pressed;
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.keys.sprint = pressed;
  },

  clearKeys() {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.sprint = false;
    this.joyX = 0;
    this.joyZ = 0;
    this.jumpQueued = false;
  },

  setJoystick(x: number, z: number) {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyZ = Math.max(-1, Math.min(1, z));
  },

  requestJump() {
    this.jumpQueued = true;
  },

  consumeJump(): boolean {
    const q = this.jumpQueued;
    this.jumpQueued = false;
    return q;
  },

  addCameraDelta(dYaw: number, dPitch: number) {
    this.camYawDelta += dYaw;
    this.camPitchDelta += dPitch;
  },

  addZoomDelta(dZoom: number) {
    this.camZoomDelta += dZoom;
  },

  setShiftLock(enabled: boolean) {
    this.shiftLock = enabled;
  },

  triggerCookAnim(durationMs = 520) {
    this.cookAnimUntil = Math.max(this.cookAnimUntil, Date.now() + durationMs);
  },

  triggerCheerAnim(durationMs = 700) {
    this.cheerAnimUntil = Math.max(this.cheerAnimUntil, Date.now() + durationMs);
  },

  setPlayerPos(x: number, z: number, yaw?: number) {
    this.playerState = {
      ...this.playerState,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      grounded: true,
      yaw: yaw ?? this.playerState.yaw,
      landedThisFrame: false,
    };
  },

  resetPlayerPosition() {
    this.playerState = createInitialPlayerState();
    this.camYaw = 0;
    this.camPitch = 0.28;
    this.camDistance = 5.2;
    this.cookAnimUntil = 0;
    this.cheerAnimUntil = 0;
    this.clearKeys();
    // Keep spawn yaw explicit
    this.playerState.yaw = PLAYER_SPAWN.yaw;
  },

  getCombinedInput(): {
    moveX: number;
    moveZ: number;
    sprint: boolean;
    hasMove: boolean;
  } {
    const keyX = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    const keyZ = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    let moveX = keyX + this.joyX;
    let moveZ = keyZ + this.joyZ;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }
    const joySprint = Math.hypot(this.joyX, this.joyZ) > 0.86;
    return {
      moveX,
      moveZ,
      sprint: this.keys.sprint || joySprint,
      hasMove: Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05,
    };
  },
};
