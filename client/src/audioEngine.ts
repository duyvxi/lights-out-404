import type { ActiveHorrorEvent, SoundPulseSnapshot } from '../../shared/protocol.js';

/**
 * Pure Web Audio 3D Spatial Horror Synthesizer (AC-15 & WL-02: ZERO microphone / getUserMedia calls).
 */
export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private playedPulseIds = new Set<string>();
  private heartbeatAccum = 0;
  private alarmAccum = 0;
  private lastHorrorEventKey: string | null = null;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientDrone();
      this.unlocked = true;
    } catch {
      // Headless or muted environment: degrade silently
    }
  }

  private startAmbientDrone(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    this.ambientGain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.value = 46;
    osc2.type = 'sine';
    osc2.frequency.value = 50.4; // subtle eerie beating hum

    filter.type = 'lowpass';
    filter.frequency.value = 140;
    this.ambientGain.gain.value = 0.055;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);

    osc1.start();
    osc2.start();
  }

  updateListener(x: number, y: number, z: number, yaw: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const now = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(x, now);
      listener.positionY.setValueAtTime(y + 1.5, now);
      listener.positionZ.setValueAtTime(z, now);
      listener.forwardX.setValueAtTime(fx, now);
      listener.forwardY.setValueAtTime(0, now);
      listener.forwardZ.setValueAtTime(fz, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    }
  }

  processSoundPulses(pulses: SoundPulseSnapshot[]): void {
    if (!this.ctx || !this.masterGain) return;
    for (const p of pulses) {
      if (this.playedPulseIds.has(p.id)) continue;
      this.playedPulseIds.add(p.id);
      if (this.playedPulseIds.size > 200) {
        const first = this.playedPulseIds.values().next().value;
        if (first) this.playedPulseIds.delete(first);
      }
      this.playSpatialPulse(p);
    }
  }

  private playSpatialPulse(p: SoundPulseSnapshot): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.0;
    panner.maxDistance = Math.max(20, p.radius * 1.5);
    panner.rolloffFactor = 1.4;
    panner.positionX.setValueAtTime(p.x, now);
    panner.positionY.setValueAtTime(p.y + 1.0, now);
    panner.positionZ.setValueAtTime(p.z, now);
    panner.connect(this.masterGain);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(panner);

    switch (p.kind) {
      case 'footstep':
      case 'decoy':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(105, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
        break;

      case 'door':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.linearRampToValueAtTime(120, now + 0.28);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.31);
        break;

      case 'break_door':
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.36);
        gain.gain.setValueAtTime(0.55, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.start(now);
        osc.stop(now + 0.4);
        break;

      case 'fuse':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(62, now);
        osc.frequency.linearRampToValueAtTime(125, now + 0.45);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.start(now);
        osc.stop(now + 0.5);
        break;

      case 'gunshot': {
        // Punchy low boom + crisp crack echoing through the campus
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
        gain.gain.setValueAtTime(0.68, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.36);

        const crack = this.ctx.createOscillator();
        const crackGain = this.ctx.createGain();
        crack.type = 'square';
        crack.frequency.setValueAtTime(1480, now);
        crack.frequency.exponentialRampToValueAtTime(190, now + 0.09);
        crackGain.gain.setValueAtTime(0.38, now);
        crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        crack.connect(crackGain);
        crackGain.connect(panner);
        crack.start(now);
        crack.stop(now + 0.12);
        break;
      }

      case 'shriek':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1120, now);
        osc.frequency.exponentialRampToValueAtTime(310, now + 0.65);
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
        osc.start(now);
        osc.stop(now + 0.7);
        break;

      case 'gate':
      case 'rescue':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.linearRampToValueAtTime(520, now + 0.35);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.42);
        break;

      case 'blast_shutter':
        osc.type = 'square';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(36, now + 0.42);
        gain.gain.setValueAtTime(0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
        osc.start(now);
        osc.stop(now + 0.48);
        break;

      case 'spectral_warp':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(78, now + 0.65);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        osc.start(now);
        osc.stop(now + 0.72);
        break;
    }
  }

  updateHeartbeatAndAlarm(
    dt: number,
    heartbeatIntensity: number,
    finalEscapeAlarm: boolean,
    activeHorrorEvent: ActiveHorrorEvent | null = null,
  ): void {
    if (!this.ctx || !this.masterGain) return;

    // F-06: Play distinct audio cues for BLACKOUT / BROADCAST / FLICKER horror events
    const eventKey = activeHorrorEvent ? `${activeHorrorEvent.type}:${activeHorrorEvent.message}` : null;
    if (eventKey && eventKey !== this.lastHorrorEventKey) {
      this.playHorrorEventCue(activeHorrorEvent!.type);
    }
    this.lastHorrorEventKey = eventKey;

    if (heartbeatIntensity > 0.12) {
      const interval = Math.max(0.34, 1.05 - heartbeatIntensity * 0.7);
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum = 0;
        this.triggerHeartbeatThump(heartbeatIntensity);
      }
    } else {
      this.heartbeatAccum = 0;
    }

    if (finalEscapeAlarm) {
      this.alarmAccum += dt;
      if (this.alarmAccum >= 1.25) {
        this.alarmAccum = 0;
        this.triggerFinalSirenPulse();
      }
    } else {
      this.alarmAccum = 0;
    }
  }

  private playHorrorEventCue(type: ActiveHorrorEvent['type']): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.masterGain);

    if (type === 'BLACKOUT') {
      // Heavy breaker trip + descending power-down hum
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.9);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.start(now);
      osc.stop(now + 1.0);
    } else if (type === 'BROADCAST') {
      // Eerie campus PA chime + distorted radio whine
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(523, now + 0.28);
      osc.frequency.setValueAtTime(392, now + 0.56);
      osc.frequency.linearRampToValueAtTime(290, now + 1.25);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
      osc.start(now);
      osc.stop(now + 1.35);
    } else {
      // Fluorescent ballast crackle buzz
      osc.type = 'square';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.setValueAtTime(240, now + 0.14);
      osc.frequency.setValueAtTime(118, now + 0.28);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.start(now);
      osc.stop(now + 0.58);
    }
  }

  private triggerHeartbeatThump(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const offset of [0, 0.16]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.12);
      gain.gain.setValueAtTime(0.16 + intensity * 0.32, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    }
    // Haptic heartbeat pulse on supported Android devices (WL-05: iOS degrades to visual vignette)
    if (intensity > 0.45 && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([35, 70, 30]);
      } catch {
        // ignore
      }
    }
  }

  private triggerFinalSirenPulse(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.linearRampToValueAtTime(760, now + 0.45);
    osc.frequency.linearRampToValueAtTime(480, now + 0.9);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.96);
  }

  playLocalGunshot(): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([45]);
      } catch {
        // ignore
      }
    }
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // White-noise muzzle crack
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.16);
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.24));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.value = 0.7;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);

    // Low recoil punch
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    oGain.gain.setValueAtTime(0.5, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playPistolHitConfirm(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.09);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playJumpscareScreech(): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([120, 40, 220, 40, 180]);
      } catch {
        // ignore
      }
    }
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [215, 592, 835, 1340];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.48, now + 0.85);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.9);
    }
  }
}
