import { JOYSTICK_SPRINT_RADIUS_RATIO } from './constants.js';

export type TouchControlId =
  | 'joystick'
  | 'minimap'
  | 'tc-interact'
  | 'tc-turn180'
  | 'tc-flashlight'
  | 'tc-crouch'
  | 'tc-slot-0'
  | 'tc-slot-1'
  | 'tc-fire'
  | 'tc-attack'
  | 'tc-skill1'
  | 'tc-skill2';

export interface TouchControlMeta {
  id: TouchControlId;
  label: string;
  roleScope: 'both' | 'survivor' | 'ghost';
  baseWidth: number;
  baseHeight: number;
}

export interface TouchControlLayoutItem {
  xPct: number; // Center X percentage in logical landscape viewport [6..94]
  yPct: number; // Center Y percentage in logical landscape viewport [14..92]
  scale: number; // Uniform scale [0.6..1.6]
  opacity: number; // Opacity [0.35..1.0]
}

export type GraphicsQuality = 'crisp_ps1' | 'classic_retro';

export interface TouchSettingsConfig {
  version: number;
  lookSensitivity: number; // [0.5..2.0]
  brightnessOffset: number; // [-0.25..+0.40] (AC-66)
  graphicsQuality: GraphicsQuality; // 'crisp_ps1' (default) | 'classic_retro' (AC-63/AC-66)
  controls: Record<TouchControlId, TouchControlLayoutItem>;
}

export const TOUCH_SETTINGS_VERSION = 4;
export const TOUCH_CONTROL_SCALE_MIN = 0.6;
export const TOUCH_CONTROL_SCALE_MAX = 1.6;
export const TOUCH_CONTROL_OPACITY_MIN = 0.35;
export const TOUCH_CONTROL_OPACITY_MAX = 1.0;
export const LOOK_SENSITIVITY_MIN = 0.5;
export const LOOK_SENSITIVITY_MAX = 2.0;
export const BRIGHTNESS_OFFSET_MIN = -0.25;
export const BRIGHTNESS_OFFSET_MAX = 0.4;

export const TOUCH_CONTROL_METAS: TouchControlMeta[] = [
  { id: 'joystick', label: '移动摇杆', roleScope: 'both', baseWidth: 92, baseHeight: 92 },
  { id: 'minimap', label: '楼层小地图', roleScope: 'survivor', baseWidth: 140, baseHeight: 128 },
  { id: 'tc-interact', label: '交互/躲藏', roleScope: 'both', baseWidth: 74, baseHeight: 38 },
  { id: 'tc-turn180', label: '180°回头', roleScope: 'both', baseWidth: 74, baseHeight: 38 },
  { id: 'tc-flashlight', label: '手电筒', roleScope: 'survivor', baseWidth: 74, baseHeight: 38 },
  { id: 'tc-crouch', label: '蹲伏', roleScope: 'survivor', baseWidth: 74, baseHeight: 38 },
  { id: 'tc-slot-0', label: '道具栏 1', roleScope: 'survivor', baseWidth: 74, baseHeight: 36 },
  { id: 'tc-slot-1', label: '道具栏 2', roleScope: 'survivor', baseWidth: 74, baseHeight: 36 },
  { id: 'tc-fire', label: '手枪开火', roleScope: 'survivor', baseWidth: 78, baseHeight: 42 },
  { id: 'tc-attack', label: '抓捕/破门', roleScope: 'ghost', baseWidth: 132, baseHeight: 40 },
  { id: 'tc-skill1', label: '厉鬼技能 1', roleScope: 'ghost', baseWidth: 74, baseHeight: 38 },
  { id: 'tc-skill2', label: '厉鬼技能 2', roleScope: 'ghost', baseWidth: 74, baseHeight: 38 },
];

export const TOUCH_CONTROL_IDS: TouchControlId[] = TOUCH_CONTROL_METAS.map((m) => m.id);

export const DEFAULT_TOUCH_SETTINGS: TouchSettingsConfig = {
  version: TOUCH_SETTINGS_VERSION,
  lookSensitivity: 1.0,
  brightnessOffset: 0.0,
  graphicsQuality: 'crisp_ps1',
  controls: {
    joystick: { xPct: 12, yPct: 74, scale: 1.0, opacity: 0.92 },
    minimap: { xPct: 89, yPct: 29, scale: 1.0, opacity: 0.9 },
    'tc-slot-0': { xPct: 78, yPct: 55, scale: 1.0, opacity: 0.92 },
    'tc-slot-1': { xPct: 91, yPct: 55, scale: 1.0, opacity: 0.92 },
    'tc-fire': { xPct: 65, yPct: 71, scale: 1.0, opacity: 0.96 },
    'tc-turn180': { xPct: 78, yPct: 71, scale: 1.0, opacity: 0.92 },
    'tc-interact': { xPct: 91, yPct: 71, scale: 1.0, opacity: 0.95 },
    'tc-flashlight': { xPct: 78, yPct: 87, scale: 1.0, opacity: 0.92 },
    'tc-crouch': { xPct: 91, yPct: 87, scale: 1.0, opacity: 0.92 },
    'tc-skill1': { xPct: 78, yPct: 55, scale: 1.0, opacity: 0.92 },
    'tc-skill2': { xPct: 91, yPct: 55, scale: 1.0, opacity: 0.92 },
    'tc-attack': { xPct: 84.5, yPct: 87, scale: 1.0, opacity: 0.95 },
  },
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

export function cloneDefaultTouchSettings(): TouchSettingsConfig {
  const controls = {} as Record<TouchControlId, TouchControlLayoutItem>;
  for (const id of TOUCH_CONTROL_IDS) {
    controls[id] = { ...DEFAULT_TOUCH_SETTINGS.controls[id] };
  }
  return {
    version: TOUCH_SETTINGS_VERSION,
    lookSensitivity: DEFAULT_TOUCH_SETTINGS.lookSensitivity,
    brightnessOffset: DEFAULT_TOUCH_SETTINGS.brightnessOffset,
    graphicsQuality: DEFAULT_TOUCH_SETTINGS.graphicsQuality,
    controls,
  };
}

export function clampTouchSettings(raw: unknown): TouchSettingsConfig {
  const base = cloneDefaultTouchSettings();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  base.lookSensitivity = Number(
    clampNum(obj.lookSensitivity, LOOK_SENSITIVITY_MIN, LOOK_SENSITIVITY_MAX, base.lookSensitivity).toFixed(2),
  );
  base.brightnessOffset = Number(
    clampNum(obj.brightnessOffset, BRIGHTNESS_OFFSET_MIN, BRIGHTNESS_OFFSET_MAX, base.brightnessOffset).toFixed(2),
  );
  base.graphicsQuality =
    obj.graphicsQuality === 'classic_retro' || obj.graphicsQuality === 'crisp_ps1'
      ? obj.graphicsQuality
      : base.graphicsQuality;
  const rawControls = obj.controls && typeof obj.controls === 'object' ? (obj.controls as Record<string, unknown>) : {};
  for (const id of TOUCH_CONTROL_IDS) {
    const def = DEFAULT_TOUCH_SETTINGS.controls[id];
    const item = rawControls[id];
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      base.controls[id] = {
        xPct: Number(clampNum(rec.xPct, 6, 94, def.xPct).toFixed(2)),
        yPct: Number(clampNum(rec.yPct, 14, 92, def.yPct).toFixed(2)),
        scale: Number(clampNum(rec.scale, TOUCH_CONTROL_SCALE_MIN, TOUCH_CONTROL_SCALE_MAX, def.scale).toFixed(2)),
        opacity: Number(clampNum(rec.opacity, TOUCH_CONTROL_OPACITY_MIN, TOUCH_CONTROL_OPACITY_MAX, def.opacity).toFixed(2)),
      };
    }
  }
  return base;
}

export interface JoystickEvalResult {
  joyX: number; // Normalized [-1..1]
  joyY: number; // Normalized [-1..1]
  knobX: number; // Visual offset in px (capped at 1.35 * baseRadius)
  knobY: number;
  sprint: boolean; // True strictly when dist > sprintRatio * baseRadius (default 1.2R)
  ratioToRadius: number;
}

/**
 * Pure joystick evaluation (AC-42):
 * - Walk (no stamina drain): dist <= 1.2 * R
 * - Sprint (drains stamina): dist > 1.2 * R
 */
export function evaluateJoystickInput(
  localDx: number,
  localDy: number,
  baseRadius: number,
  sprintRatio: number = JOYSTICK_SPRINT_RADIUS_RATIO,
): JoystickEvalResult {
  const safeR = Math.max(1, baseRadius);
  const dist = Math.hypot(localDx, localDy);
  const ratio = dist / safeR;
  const nx = dist > 0.001 ? localDx / dist : 0;
  const ny = dist > 0.001 ? localDy / dist : 0;

  const moveNorm = Math.min(1, dist / safeR);
  const visualMaxR = safeR * 1.35;
  const clampedVisual = Math.min(dist, visualMaxR);

  return {
    joyX: nx * moveNorm,
    joyY: ny * moveNorm,
    knobX: nx * clampedVisual,
    knobY: ny * clampedVisual,
    sprint: dist > safeR * sprintRatio,
    ratioToRadius: ratio,
  };
}
