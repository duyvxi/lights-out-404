import type { GhostType } from './constants.js';
import type { PlayerRole, PlayerStatus } from './protocol.js';

export type IndoorFaultLightMode = 'faulty_tube' | 'emergency_exit';

export type NightVisionMode = 'normal' | 'ghost_nv_full' | 'ghost_nv_blind' | 'minion_nv_medium';

export interface ViewerVisionProfile {
  nvMode: NightVisionMode;
  nvBadgeLabel: string;
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  sunIntensity: number;
  flashlightColorHex: number;
  flashlightAngle: number;
  flashlightPenumbra: number;
  flashlightDistance: number;
  flashlightIntensity: number;
  ambientColorHex: number;
  ambientIntensity: number;
  ambientDistance: number;
  radarScaleMultiplier: number;
  exposureBoost: number;
}

export interface PositionedIndoorLight {
  x: number;
  y: number;
  z: number;
}

/**
 * AC-70 / WL-16: Deterministic erratic fluorescent fault flicker & always-on emergency exit floor.
 * Guarantees > 0 readable silhouette light indoors even during unpowered Phase 1 or BLACKOUT events.
 */
export function evalFaultyLightFactor(
  timeSec: number,
  phaseSeed: number,
  mode: IndoorFaultLightMode,
  isBlackout: boolean,
  lightsOn: boolean,
  isFinalRed: boolean,
): number {
  const t = timeSec + phaseSeed * 7.13;

  if (isFinalRed) {
    // Urgent pulsing emergency red alarm during final escape
    const alarmWave = 0.5 + 0.5 * Math.sin(timeSec * 8.5 + phaseSeed * 1.7);
    return mode === 'emergency_exit' ? 0.55 + alarmWave * 0.65 : 0.35 + alarmWave * 0.95;
  }

  if (mode === 'emergency_exit') {
    // Safety exit boxes stay steadily readable with a gentle power-hum tremble even in BLACKOUT
    const hum = 0.93 + 0.07 * Math.sin(t * 17.0);
    if (isBlackout) return 0.62 * hum;
    return (lightsOn ? 1.05 : 0.86) * hum;
  }

  // 'faulty_tube': aging campus fluorescent tube with irregular sputter bursts, NEVER drops to 0!
  const slowCycle = Math.sin(t * 1.37) * Math.sin(t * 0.61 + phaseSeed);
  const fastJitter = Math.sin(t * 31.0 + Math.sin(t * 7.3) * 2.4);
  const isSputterWindow = slowCycle > 0.42;

  if (isBlackout) {
    // WL-16: Faint afterglow & occasional dim flicker keeps room outlines navigable without blindness
    const dimSpark = fastJitter > 0.72 ? 0.44 : 0.24;
    return dimSpark;
  }

  const baseLevel = lightsOn ? 1.0 : 0.76;
  if (isSputterWindow) {
    const dip = fastJitter > 0.25 ? 1.08 : fastJitter < -0.55 ? 0.32 : 0.58;
    return baseLevel * dip;
  }

  // Subtle aging ballast hum during steady segments
  const subtleHum = 0.92 + 0.08 * Math.sin(t * 23.0);
  return baseLevel * subtleHum;
}

/**
 * AC-70: Selects up to `maxCount` closest indoor fault/emergency fixtures for the WebGL PointLight pool.
 * Heavily weights floor-height separation (Y delta * 3.2) so fixtures on the player's current floor win priority.
 * Supports optional reusable `outIndices` + `scratchScores` buffers to avoid 60Hz GC allocations.
 */
export function selectNearestIndoorLightIndices<T extends PositionedIndoorLight>(
  fixtures: readonly T[],
  viewerX: number,
  viewerY: number,
  viewerZ: number,
  maxCount: number,
  outIndices?: number[],
  scratchScores?: number[],
): number[] {
  const n = fixtures.length;
  const cap = Math.max(0, Math.min(maxCount, n));
  const out = outIndices ?? [];
  out.length = 0;
  if (cap === 0) return out;

  const scores = scratchScores ?? new Array<number>(n);
  if (scores.length < n) scores.length = n;

  for (let i = 0; i < n; i++) {
    const f = fixtures[i];
    const dx = f.x - viewerX;
    const dy = (f.y - (viewerY + 1.5)) * 3.2;
    const dz = f.z - viewerZ;
    scores[i] = dx * dx + dy * dy + dz * dz;
  }

  // Partial selection (cap <= 10, n <= 40) -> zero object allocations and faster than full sort!
  for (let k = 0; k < cap; k++) {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      const s = scores[i];
      if (s < bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    out.push(bestIdx);
    scores[bestIdx] = Infinity;
  }
  return out;
}

/**
 * AC-70 / AC-74 / WL-18: Resolves complete lighting, fog, and passive night-vision profile by role & ghost type.
 * - Survivors: Moody dusk outdoors + readable indoor faulty-lamp floor + high-contrast flashlight.
 * - Regular Ghosts (warden/mimic/wraith): Passive full cold-green CCTV night vision (far sight, very low fog).
 * - Blind Ghost (blind): Preserves signature nearsighted fog while brightening close outlines + boosting sound rings.
 * - Minion (minion): Medium-range passive night vision to scout & mark survivors without overpowering main ghost.
 */
export function resolveViewerVisionProfile(params: {
  role: PlayerRole;
  status: PlayerStatus;
  ghostType?: GhostType;
  isBlackout: boolean;
  lightsOn: boolean;
  indoorBlend: number;
  brightnessOffset: number;
  flashlightOn?: boolean;
  battery?: number;
  isFlicker?: boolean;
  timeSec?: number;
}): ViewerVisionProfile {
  const ind = Math.max(0, Math.min(1, params.indoorBlend));
  const brightMult = Math.max(0.7, 1.0 + params.brightnessOffset * 1.15);
  const { role, status, ghostType, isBlackout, lightsOn } = params;

  // 1. Blind Ghost: preserve nearsighted fog identity + cold-green near clarity + boosted radar rings
  if (role === 'ghost' && ghostType === 'blind') {
    return {
      nvMode: 'ghost_nv_blind',
      nvBadgeLabel: 'NVG · 听声近视',
      bgHex: 0x13261c,
      fogHex: 0x162d21,
      fogDensity: isBlackout ? 0.115 : 0.102,
      hemiSkyHex: 0x9ef0be,
      hemiGroundHex: 0x1e3828,
      hemiIntensity: 0.96 * brightMult,
      sunIntensity: 0.16 * brightMult,
      flashlightColorHex: 0xb6f7cc,
      flashlightAngle: Math.PI / 2.6,
      flashlightPenumbra: 0.65,
      flashlightDistance: 15,
      flashlightIntensity: 8.8,
      ambientColorHex: 0xa6f2c2,
      ambientIntensity: 1.28 * brightMult,
      ambientDistance: 11.0,
      radarScaleMultiplier: 1.38,
      exposureBoost: 0.12,
    };
  }

  // 2. Main Ghosts (warden / mimic / wraith): Full passive cold-green CCTV night vision
  if (role === 'ghost') {
    return {
      nvMode: 'ghost_nv_full',
      nvBadgeLabel: 'NVG · 红外夜视',
      bgHex: 0x0c1f16,
      fogHex: 0x0d2419,
      fogDensity: isBlackout ? 0.014 : 0.0105,
      hemiSkyHex: 0xb8ffd0,
      hemiGroundHex: 0x244432,
      hemiIntensity: (isBlackout ? 1.12 : 1.28) * brightMult,
      sunIntensity: 0.24 * brightMult,
      flashlightColorHex: 0xc2ffd8,
      flashlightAngle: Math.PI / 2.15,
      flashlightPenumbra: 0.72,
      flashlightDistance: 46,
      flashlightIntensity: 16.5,
      ambientColorHex: 0xaaf5c6,
      ambientIntensity: 1.48 * brightMult,
      ambientDistance: 24.0,
      radarScaleMultiplier: 1.12,
      exposureBoost: 0.16,
    };
  }

  // 3. Turned Minion: Medium-range passive night vision
  if (status === 'minion') {
    return {
      nvMode: 'minion_nv_medium',
      nvBadgeLabel: 'NVG · 伥鬼半夜视',
      bgHex: 0x0d1b18,
      fogHex: 0x0f211c,
      fogDensity: isBlackout ? 0.026 : 0.021,
      hemiSkyHex: 0x9ce2c6,
      hemiGroundHex: 0x1c312b,
      hemiIntensity: (isBlackout ? 0.76 : 0.88) * brightMult,
      sunIntensity: 0.18 * brightMult,
      flashlightColorHex: 0xb2eed8,
      flashlightAngle: Math.PI / 2.4,
      flashlightPenumbra: 0.68,
      flashlightDistance: 27,
      flashlightIntensity: 10.5,
      ambientColorHex: 0x96e0c2,
      ambientIntensity: 1.05 * brightMult,
      ambientDistance: 16.5,
      radarScaleMultiplier: 1.08,
      exposureBoost: 0.08,
    };
  }

  // 4. Survivor: Moody dusk outdoors + readable indoor faulty-lamp silhouette floor + powerful flashlight
  const poweredBoost = lightsOn ? 0.14 : 0.0;
  const baseHemiOutdoor = 0.54;
  const baseHemiIndoor = 0.36 + poweredBoost; // AC-70: raised from 0.20 so outlines stay readable with flashlight OFF
  const rawHemi = isBlackout ? 0.22 : baseHemiOutdoor * (1 - ind) + baseHemiIndoor * ind;
  const rawSun = isBlackout ? 0.08 : 0.42 * (1 - ind) + 0.12 * ind;

  const baseFog = 0.022 * (1 - ind) + 0.03 * ind;
  const blackoutFog = 0.039;

  const timeSec = params.timeSec ?? 0;
  const lowBattFlicker = (params.battery ?? 100) < 15 && Math.sin(timeSec * 32) > 0.3 ? 0.3 : 1.0;
  const eventSputter =
    params.isFlicker && Math.sin(timeSec * 38) > 0.45
      ? 0.42
      : isBlackout && Math.sin(timeSec * 19) > 0.74
        ? 0.55
        : 1.0;

  const flOn = Boolean(params.flashlightOn);
  const baseAmb = isBlackout
    ? flOn
      ? 0.34
      : 0.27
    : flOn
      ? 0.42
      : 0.3 * (1 - ind) + 0.36 * ind;

  return {
    nvMode: 'normal',
    nvBadgeLabel: '',
    bgHex: isBlackout ? 0x0b0e16 : ind > 0.5 ? 0x101520 : 0x222536,
    fogHex: isBlackout ? 0x0b0e16 : ind > 0.5 ? 0x101520 : 0x222536,
    fogDensity: isBlackout ? blackoutFog : baseFog,
    hemiSkyHex: 0x7c8cb8,
    hemiGroundHex: 0x22202c,
    hemiIntensity: rawHemi * brightMult,
    sunIntensity: rawSun * brightMult,
    flashlightColorHex: 0xfff2d4,
    flashlightAngle: Math.PI / 4.4,
    flashlightPenumbra: 0.44,
    flashlightDistance: 35,
    flashlightIntensity: flOn ? 22.0 * lowBattFlicker * eventSputter : 0,
    ambientColorHex: 0xd8e5f6,
    ambientIntensity: baseAmb * brightMult,
    ambientDistance: flOn ? 7.0 : 8.5,
    radarScaleMultiplier: 1.0,
    exposureBoost: 0.0,
  };
}
