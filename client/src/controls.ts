import { mapTouchDeltaToViewport } from '../../shared/viewport.js';

export interface ControlCallbacks {
  onInteractPress(): void;
  onToggleFlashlight(): void;
  onUseItem(slot: number): void;
  onGhostAttack(): void;
  onGhostSkill(skill: 1 | 2): void;
  onUserGesture(): void;
}

export interface ControlSnapshot {
  moveForward: number;
  moveRight: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  crouch: boolean;
  interactHeld: boolean;
}

export class CrossPlatformControls {
  yaw = Math.PI;
  pitch = 0;

  private keys = new Set<string>();
  private crouchToggled = false;
  private joyX = 0;
  private joyY = 0;
  private joySprint = false;
  private joyTouchId: number | null = null;
  private lookTouchId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private isTouchMode = false;
  private isGhostOrMinion = false;
  private active = false;
  private viewportRotated = false;

  private callbacks: ControlCallbacks;
  private canvas: HTMLCanvasElement;
  private touchRoot: HTMLElement;
  private joyZone: HTMLElement;
  private joyBase: HTMLElement;
  private joyKnob: HTMLElement;
  private lookZone: HTMLElement;

  constructor(canvas: HTMLCanvasElement, callbacks: ControlCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.touchRoot = document.getElementById('touch-controls')!;
    this.joyZone = document.getElementById('joystick-zone')!;
    this.joyBase = document.getElementById('joystick-base')!;
    this.joyKnob = document.getElementById('joystick-knob')!;
    this.lookZone = document.getElementById('look-zone')!;

    this.detectTouchMode();
    this.bindKeyboardAndMouse();
    this.bindTouchControls();
    window.addEventListener('resize', () => this.detectTouchMode());
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active && document.pointerLockElement === this.canvas) {
      try {
        Promise.resolve(document.exitPointerLock?.()).catch(() => {});
      } catch {
        // ignore pointer lock exit failures
      }
    }
    this.updateTouchVisibility();
  }

  setViewportRotated(rotated: boolean): void {
    this.viewportRotated = rotated;
    this.detectTouchMode();
  }

  setRoleMode(isGhost: boolean, isMinion: boolean): void {
    this.isGhostOrMinion = isGhost || isMinion;
    document.getElementById('tc-flashlight')?.classList.toggle('hidden', this.isGhostOrMinion);
    document.getElementById('tc-crouch')?.classList.toggle('hidden', this.isGhostOrMinion);
    document.getElementById('tc-attack')?.classList.toggle('hidden', !this.isGhostOrMinion);
    document.getElementById('tc-skill1')?.classList.toggle('hidden', !isGhost);
    document.getElementById('tc-skill2')?.classList.toggle('hidden', !isGhost);
  }

  syncOrientationFromServer(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  triggerQuickTurn180(): void {
    this.yaw += Math.PI;
  }

  getSnapshot(): ControlSnapshot {
    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    if (Math.hypot(this.joyX, this.joyY) > 0.08) {
      moveRight = this.joyX;
      moveForward = -this.joyY;
    }

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.joySprint;
    const crouch = this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.crouchToggled;
    const interactHeld = this.keys.has('KeyE');

    return {
      moveForward,
      moveRight,
      yaw: this.yaw,
      pitch: this.pitch,
      sprint,
      crouch,
      interactHeld,
    };
  }

  private detectTouchMode(): void {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const smallViewport = window.innerWidth <= 900 || Math.min(window.innerWidth, window.innerHeight) <= 540;
    this.isTouchMode = coarse || smallViewport || this.viewportRotated || 'ontouchstart' in window;
    this.updateTouchVisibility();
  }

  private updateTouchVisibility(): void {
    this.touchRoot.classList.toggle('hidden', !(this.active && this.isTouchMode));
  }

  private bindKeyboardAndMouse(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      this.callbacks.onUserGesture();
      if (e.repeat) return;
      this.keys.add(e.code);

      if (e.code === 'KeyE') this.callbacks.onInteractPress();
      else if (e.code === 'KeyF') this.callbacks.onToggleFlashlight();
      else if (e.code === 'Digit1') this.callbacks.onUseItem(0);
      else if (e.code === 'Digit2') this.callbacks.onUseItem(1);
      else if (e.code === 'KeyX') this.triggerQuickTurn180();
      else if (e.code === 'KeyQ') this.callbacks.onGhostSkill(1);
      else if (e.code === 'KeyR') this.callbacks.onGhostSkill(2);
      else if (e.code === 'Space' && this.isGhostOrMinion) this.callbacks.onGhostAttack();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('click', () => {
      if (!this.active) return;
      this.callbacks.onUserGesture();
      if (!this.isTouchMode && document.pointerLockElement !== this.canvas) {
        try {
          Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
        } catch {
          // ignore pointer lock errors in unfocused frames
        }
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.active || e.button !== 0) return;
      if (document.pointerLockElement === this.canvas && this.isGhostOrMinion) {
        this.callbacks.onGhostAttack();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (document.pointerLockElement === this.canvas) {
        this.yaw -= e.movementX * 0.0024;
        this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * 0.0022));
      }
    });
  }

  private bindTouchControls(): void {
    // Left virtual joystick
    this.joyZone.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active) return;
        this.callbacks.onUserGesture();
        const t = e.changedTouches[0];
        if (!t || this.joyTouchId !== null) return;
        this.joyTouchId = t.identifier;
        this.updateJoystick(t.clientX, t.clientY);
      },
      { passive: true },
    );

    this.joyZone.addEventListener(
      'touchmove',
      (e) => {
        if (this.joyTouchId === null) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.joyTouchId) {
            this.updateJoystick(t.clientX, t.clientY);
            break;
          }
        }
      },
      { passive: true },
    );

    const endJoy = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.joyX = 0;
          this.joyY = 0;
          this.joySprint = false;
          this.joyKnob.style.transform = 'translate(0px, 0px)';
          break;
        }
      }
    };
    this.joyZone.addEventListener('touchend', endJoy, { passive: true });
    this.joyZone.addEventListener('touchcancel', endJoy, { passive: true });

    // Right look swipe zone
    this.lookZone.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active) return;
        this.callbacks.onUserGesture();
        const t = e.changedTouches[0];
        if (!t || this.lookTouchId !== null) return;
        this.lookTouchId = t.identifier;
        this.lastLookX = t.clientX;
        this.lastLookY = t.clientY;
      },
      { passive: true },
    );

    this.lookZone.addEventListener(
      'touchmove',
      (e) => {
        if (this.lookTouchId === null) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.lookTouchId) {
            const rawDx = t.clientX - this.lastLookX;
            const rawDy = t.clientY - this.lastLookY;
            this.lastLookX = t.clientX;
            this.lastLookY = t.clientY;
            const mapped = mapTouchDeltaToViewport(rawDx, rawDy, this.viewportRotated);
            this.yaw -= mapped.dx * 0.0062;
            this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - mapped.dy * 0.0045));
            break;
          }
        }
      },
      { passive: true },
    );

    const endLook = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouchId) {
          this.lookTouchId = null;
          break;
        }
      }
    };
    this.lookZone.addEventListener('touchend', endLook, { passive: true });
    this.lookZone.addEventListener('touchcancel', endLook, { passive: true });

    // Ergonomic touch buttons
    const bindBtn = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUserGesture();
        fn();
      });
    };

    bindBtn('tc-turn180', () => this.triggerQuickTurn180());
    bindBtn('tc-interact', () => this.callbacks.onInteractPress());
    bindBtn('tc-flashlight', () => this.callbacks.onToggleFlashlight());
    bindBtn('tc-crouch', () => {
      this.crouchToggled = !this.crouchToggled;
      document.getElementById('tc-crouch')?.classList.toggle('primary', this.crouchToggled);
    });
    bindBtn('tc-attack', () => this.callbacks.onGhostAttack());
    bindBtn('tc-skill1', () => this.callbacks.onGhostSkill(1));
    bindBtn('tc-skill2', () => this.callbacks.onGhostSkill(2));
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const rect = this.joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.min(rect.width, rect.height) * 0.42;
    const mapped = mapTouchDeltaToViewport(clientX - cx, clientY - cy, this.viewportRotated);
    const dist = Math.hypot(mapped.dx, mapped.dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0.001 ? mapped.dx / dist : 0;
    const ny = dist > 0.001 ? mapped.dy / dist : 0;
    const px = nx * clamped;
    const py = ny * clamped;
    this.joyKnob.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    this.joyX = px / maxR;
    this.joyY = py / maxR;
    this.joySprint = clamped >= maxR * 0.82;
  }
}
