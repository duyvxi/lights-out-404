export type CharacterArchetype = 'warden' | 'mimic' | 'wraith' | 'blind' | 'survivor' | 'minion';
export type CharacterPose = 'idle' | 'walk' | 'chase' | 'skill';
export type ShowcaseFidelityMode = 'crisp_ps1' | 'legacy_blur';
export type ShowcaseLightMode = 'dusk_flashlight' | 'studio_bright';
export type MimicMorphOverride = 'auto' | 'reveal' | 'disguise';

export interface CharacterCatalogEntry {
  id: CharacterArchetype;
  name: string;
  englishName: string;
  roleBadge: string;
  heightMeters: number;
  accentColor: string;
  summary: string;
  signatureFeatures: string[];
  skillAnimLabel: string;
  defaultCameraDist: number;
  focusY: number;
}

export const CHARACTER_ARCHETYPES: CharacterArchetype[] = [
  'warden',
  'mimic',
  'wraith',
  'blind',
  'survivor',
  'minion',
];

export const CHARACTER_POSES: Array<{ id: CharacterPose; label: string }> = [
  { id: 'idle', label: '待机' },
  { id: 'walk', label: '巡逻行走' },
  { id: 'chase', label: '追击冲锋' },
  { id: 'skill', label: '专属技能' },
];

export const CHARACTER_CATALOG: Record<CharacterArchetype, CharacterCatalogEntry> = {
  warden: {
    id: 'warden',
    name: '断电宿管',
    englishName: 'THE WARDEN',
    roleBadge: '主鬼 · 尸僵老宿管',
    heightMeters: 2.08,
    accentColor: '#ff3b30',
    summary: '2.08m 高瘦僵直的旧宿舍老宿管，浮肿惨白老人脸上挂着咧到耳根的僵硬微笑与死盯不眨的血丝针尖瞳，步伐如尸僵般一顿一顿。',
    signatureFeatures: [
      '零奇幻红眼：浮肿惨白老人脸 + 血丝惨白眼白/针尖死瞳 + 咧到耳根的僵硬笑齿',
      '褪色发霉旧深蓝宿管夹克、破旧微歪大盖帽与僵直微歪脖颈',
      '左手枯瘦苍白长指垂挂真实锈铁大钥匙串与铁链',
      '右手握老式写实微弱惨白手电与沉重生锈断电铁棍，走路如尸僵顿步',
    ],
    skillAnimLabel: '尸僵举棍 / 拉闸断电',
    defaultCameraDist: 3.55,
    focusY: 1.08,
  },
  mimic: {
    id: 'mimic',
    name: '404 伪人',
    englishName: 'ROOM 404 MIMIC',
    roleBadge: '主鬼 · 画皮欺诈',
    heightMeters: 2.05,
    accentColor: '#f59e0b',
    summary: '伪装时与普通舍友一模一样；撕皮现形后躯干与四肢反常拉长至 2.05m，脖颈歪折 45°，双臂过膝如蛛爪。',
    signatureFeatures: [
      '支持实时「画皮舍友 ↔ 撕皮真身」形态变形对比',
      '反常瘦长沾灰校服躯干 + 45° 歪折拉长脖颈',
      '过膝细长双臂 + 分叉扭动蛛爪长指',
      '面部裂开黑腔密排惨白獠牙 + 大小不对称歪斜假眼',
    ],
    skillAnimLabel: '画皮撕皮变形',
    defaultCameraDist: 3.3,
    focusY: 1.08,
  },
  wraith: {
    id: 'wraith',
    name: '水房怨灵',
    englishName: 'WASHROOM WRAITH',
    roleBadge: '主鬼 · 湿发僵笑水鬼',
    heightMeters: 1.74,
    accentColor: '#38bdf8',
    summary: '取消浮空与一切蓝光水晶特效，回归中式水房真实恐怖：光脚贴地缓行，厚重湿黑长发彻底遮死上半张脸，只从发帘下露出泡白浮肿、嘴角撕裂上扬到极致的下半张脸。',
    signatureFeatures: [
      '零浮空零水晶零发光眼：光脚贴地前行，周身无任何奇幻光效',
      '10 层打绺湿黑长发彻底遮死上半张脸，极具窒息压迫感',
      '发帘下方stark露出泡白浮肿、嘴角撕裂上扬到耳根的极度僵笑齿列',
      '浸透贴身的旧灰白宿舍长睡裙 + 泡肿反弯苍白手指与颈肩突发神经抽搐',
    ],
    skillAnimLabel: '颈肩抽搐 / 悄声贴脸',
    defaultCameraDist: 2.95,
    focusY: 0.94,
  },
  blind: {
    id: 'blind',
    name: '听声盲魔',
    englishName: 'SOUND STALKER',
    roleBadge: '主鬼 · 无眼畸变人形',
    heightMeters: 1.94,
    accentColor: '#ef4444',
    summary: '抛弃外星大耳与骨刺，重塑为穿残破脏污旧校服的极度瘦削畸变人形：苍白人皮平整紧绷长死覆盖深陷无眼眼眶，极细长颈反常侧耳倾听，听见声响时撕裂至耳下的嘴猛然大张。',
    signatureFeatures: [
      '零外星骨刺零声呐环：穿残破脏污旧校服的瘦骨嶙峋畸变人类体型',
      '苍白人皮平整长死覆盖深陷无眼眶（无眼、仅留凹陷骨廓与融合褶皱）',
      '极度细长脖颈 + 人类侧耳倾听反常扭角 + 肘膝微反折木偶关节',
      '嘴角撕裂至耳下（平时紧闭成深黑血缝，冲锋尖啸时猛裂露出密集人牙）',
    ],
    skillAnimLabel: '侧耳定音 / 裂口尖啸',
    defaultCameraDist: 3.25,
    focusY: 1.02,
  },
  survivor: {
    id: 'survivor',
    name: '新版幸存者',
    englishName: 'CAMPUS SURVIVOR',
    roleBadge: '人类 · 身高基准',
    heightMeters: 1.72,
    accentColor: '#4ade80',
    summary: '1.72m 标准大学生比例，用于对照 4 大怪物的身高压迫感；身穿复古连帽冲锋卫衣、背双肩包，右手实握金属手电筒。',
    signatureFeatures: [
      '2000 年代复古拼色校园连帽卫衣 + 立体兜帽与牛仔裤',
      '双肩校园背包（主袋、副袋与拉链细节）',
      '立体层次发型 + PS1 清晰像素五官面部',
      '右手真实握持金属手电筒并发射定向光束',
    ],
    skillAnimLabel: '强光脉冲戒备',
    defaultCameraDist: 2.9,
    focusY: 0.92,
  },
  minion: {
    id: 'minion',
    name: '伥鬼（黑化舍友）',
    englishName: 'CORRUPTED MINION',
    roleBadge: '副鬼 · 熟人替身',
    heightMeters: 1.72,
    accentColor: '#fb7185',
    summary: '彻底删掉发光红眼与黑雾碎片，保留与正常幸存者几乎一致的卫衣与双肩包——但手电一照，却看见蜡黄尸斑脸、不眨眼针尖死瞳、咧到耳根的恐怖僵笑与僵直歪折 30° 的脖颈。',
    signatureFeatures: [
      '零发光眼零黑雾碎片：保留与幸存者几乎相同的复古校园卫衣与双肩包',
      '蜡黄尸斑死白面容 + 睁大不眨眼的惨白眼白/针尖死瞳 + 极度僵硬笑脸',
      '脖颈僵直歪折 30° 并伴随偶发神经抽搐回正',
      '走路时上半身静止、双臂死沉垂落几乎不摆动，熟人恐怖谷拉满',
    ],
    skillAnimLabel: '僵直逼近 / 扑抓阻截',
    defaultCameraDist: 2.9,
    focusY: 0.92,
  },
};

export interface OrbitCameraState {
  azimuth: number;
  polar: number;
  distance: number;
}

export function clampOrbitState(
  azimuth: number,
  polar: number,
  distance: number,
  minDistance = 1.6,
  maxDistance = 8.5,
): OrbitCameraState {
  const twoPi = Math.PI * 2;
  let wrappedAz = azimuth % twoPi;
  if (wrappedAz > Math.PI) wrappedAz -= twoPi;
  if (wrappedAz < -Math.PI) wrappedAz += twoPi;
  return {
    azimuth: wrappedAz,
    polar: Math.max(0.28, Math.min(Math.PI * 0.48, polar)),
    distance: Math.max(minDistance, Math.min(maxDistance, distance)),
  };
}

export function computeShowcaseRenderSize(
  cssWidth: number,
  cssHeight: number,
  mode: ShowcaseFidelityMode,
  devicePixelRatio = 1,
): { width: number; height: number; pixelScale: number; effectiveDpr: number } {
  const safeW = Math.max(1, Math.round(cssWidth));
  const safeH = Math.max(1, Math.round(cssHeight));
  if (mode === 'legacy_blur') {
    const pixelScale = 0.62;
    return {
      width: Math.max(240, Math.floor(safeW * pixelScale)),
      height: Math.max(160, Math.floor(safeH * pixelScale)),
      pixelScale,
      effectiveDpr: 1,
    };
  }
  // PS1 Crisp Retro Pixel: high sharp logical resolution (0.95x * capped DPR up to 1.5)
  // while textures remain NearestFilter pixel-art with crisp silhouette edges
  const pixelScale = 0.95;
  const effectiveDpr = Math.min(1.5, Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1));
  return {
    width: Math.max(320, Math.floor(safeW * pixelScale * effectiveDpr)),
    height: Math.max(200, Math.floor(safeH * pixelScale * effectiveDpr)),
    pixelScale,
    effectiveDpr,
  };
}

/**
 * Resolves whether a Mimic character should currently render in its disguised survivor form.
 * - Non-mimic archetypes always return false.
 * - Explicit manual overrides ('disguise' / 'reveal') take precedence in every pose (including 'skill').
 * - In 'auto' mode, 'skill' pose cycles between disguised and torn-open reveal form; other poses show reveal form.
 */
export function resolveMimicDisguisedState(
  archetype: CharacterArchetype,
  pose: CharacterPose,
  timeSec: number,
  override: MimicMorphOverride = 'auto',
): boolean {
  if (archetype !== 'mimic') return false;
  if (override === 'disguise') return true;
  if (override === 'reveal') return false;
  if (pose === 'skill') {
    return Math.sin(timeSec * 1.35) < -0.15;
  }
  return false;
}

export interface RemotePoseTracker {
  initialized: boolean;
  lastSnapX: number;
  lastSnapZ: number;
  lastMoveSec: number;
  lastFrameSec: number;
  smoothedSpeed: number;
  currentPose: CharacterPose;
}

export function createRemotePoseTracker(): RemotePoseTracker {
  return {
    initialized: false,
    lastSnapX: 0,
    lastSnapZ: 0,
    lastMoveSec: 0,
    lastFrameSec: 0,
    smoothedSpeed: 0,
    currentPose: 'idle',
  };
}

/**
 * V3.2-02 / AC-62: Decouples 60-144Hz client render ticks from 20Hz network snapshots.
 * Computes true horizontal speed ONLY when snapshot coordinates actually change, dividing by
 * elapsed time since the previous coordinate update (preventing 3x 60Hz/20Hz velocity spikes!),
 * smoothly decays speed to 0 after >0.14s stationary, and applies pose hysteresis so walking (4.0 m/s)
 * and patrolling (4.37-4.75 m/s) NEVER flicker into 'chase' at 20Hz.
 */
export function stepRemoteCharacterPose(
  tracker: RemotePoseTracker,
  snapX: number,
  snapZ: number,
  sprinting: boolean,
  timeSec: number,
): { pose: CharacterPose; smoothedSpeed: number; teleported: boolean } {
  if (!tracker.initialized) {
    tracker.initialized = true;
    tracker.lastSnapX = snapX;
    tracker.lastSnapZ = snapZ;
    tracker.lastMoveSec = timeSec;
    tracker.lastFrameSec = timeSec;
    tracker.smoothedSpeed = 0;
    tracker.currentPose = sprinting ? 'chase' : 'idle';
    return { pose: tracker.currentPose, smoothedSpeed: 0, teleported: true };
  }

  const frameDt = Math.max(0.001, Math.min(0.25, timeSec - tracker.lastFrameSec));
  tracker.lastFrameSec = timeSec;

  const dx = snapX - tracker.lastSnapX;
  const dz = snapZ - tracker.lastSnapZ;
  const moveDist = Math.hypot(dx, dz);
  let teleported = false;

  if (moveDist > 4.0) {
    // Teleport / spectral warp / respawn
    tracker.lastSnapX = snapX;
    tracker.lastSnapZ = snapZ;
    tracker.lastMoveSec = timeSec;
    tracker.smoothedSpeed = 0;
    teleported = true;
  } else if (moveDist > 0.005) {
    const snapDt = Math.max(0.03, Math.min(0.3, timeSec - tracker.lastMoveSec));
    const instSpeed = moveDist / snapDt;
    tracker.smoothedSpeed =
      tracker.smoothedSpeed <= 0.05 ? instSpeed : tracker.smoothedSpeed * 0.55 + instSpeed * 0.45;
    tracker.lastSnapX = snapX;
    tracker.lastSnapZ = snapZ;
    tracker.lastMoveSec = timeSec;
  } else if (timeSec - tracker.lastMoveSec > 0.14) {
    // Smoothly decay toward 0 when no new movement arrives for >140ms (~2.8 server ticks)
    tracker.smoothedSpeed = Math.max(0, tracker.smoothedSpeed - frameDt * 18);
  }

  // Hysteresis transitions prevent boundary jitter
  const spd = tracker.smoothedSpeed;
  if (sprinting) {
    tracker.currentPose = spd >= 0.35 || tracker.currentPose === 'chase' ? 'chase' : 'walk';
  } else if (tracker.currentPose === 'chase') {
    if (spd < 4.95) {
      tracker.currentPose = spd >= 0.25 ? 'walk' : 'idle';
    }
  } else if (tracker.currentPose === 'walk') {
    if (spd >= 5.3) {
      tracker.currentPose = 'chase';
    } else if (spd < 0.2) {
      tracker.currentPose = 'idle';
    }
  } else {
    // idle
    if (spd >= 5.3) {
      tracker.currentPose = 'chase';
    } else if (spd >= 0.35) {
      tracker.currentPose = 'walk';
    }
  }

  return { pose: tracker.currentPose, smoothedSpeed: tracker.smoothedSpeed, teleported };
}
