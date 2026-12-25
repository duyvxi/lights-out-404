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
    roleBadge: '主鬼 · 强攻断电',
    heightMeters: 2.15,
    accentColor: '#ff3b30',
    summary: '2.15m 佝偻宽大的旧式宿管身躯，身穿发霉深蓝棉大衣、歪戴破旧大盖帽，巡夜时拖曳沉重铁链与火花闸刀。',
    signatureFeatures: [
      '歪斜破旧大盖帽 + 脸上斜贴发黄考勤封条与深陷红眼眶',
      '旧深蓝双排铜扣棉大衣 + 褪色红袖章与锈渍衣摆',
      '左手悬垂生锈铁链与大串铁钥匙（随脚步摆动）',
      '右手拎红光巡夜手电 + 冒电火花的断电闸刀',
    ],
    skillAnimLabel: '拉闸断电 / 暴力踹门',
    defaultCameraDist: 3.65,
    focusY: 1.12,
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
    roleBadge: '主鬼 · 隐匿瞬移',
    heightMeters: 1.88,
    accentColor: '#38bdf8',
    summary: '双脚离地悬空飘浮的湿冷幽魂，多层黑长发遮脸仅从发缝透出冰冷鬼眼，周身环绕缓慢旋转的碎镜片。',
    signatureFeatures: [
      '双脚离地悬空漂浮 + 底部撕裂滴水衣摆',
      '8 层垂地湿透黑长发片层，发缝透出惨白冷青鬼眼',
      '浸透水渍的灰白宽袖宿舍长裙与青白枯手',
      '周身环绕 5 枚半透明水雾碎镜片与灵体闪烁',
    ],
    skillAnimLabel: '隐匿灵体 / 镜面瞬移',
    defaultCameraDist: 3.1,
    focusY: 1.05,
  },
  blind: {
    id: 'blind',
    name: '听声盲魔',
    englishName: 'SOUND STALKER',
    roleBadge: '主鬼 · 声呐冲锋',
    heightMeters: 1.92,
    accentColor: '#ef4444',
    summary: '前倾弓背的畸形听声猎手，整脸被无眼缝合皮膜覆盖并裂开血红纵向巨口，双侧巨型骨刺耳廓高频抽动侦听。',
    signatureFeatures: [
      '无眼眶苍白缝合脸皮 + 可张合的血红纵向獠牙巨口',
      '头颅两侧巨型骨刺听觉耳廓（随声音抽动扫描）',
      '弓背外露 7 节灰白脊椎骨节与血污肌理',
      '细长前倾猎手四肢 + 沾血尖利骨爪与声呐脉冲环',
    ],
    skillAnimLabel: '回声感知 / 声波尖啸',
    defaultCameraDist: 3.2,
    focusY: 1.0,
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
    roleBadge: '副鬼 · 侵蚀阻截',
    heightMeters: 1.72,
    accentColor: '#fb7185',
    summary: '被鬼魂侵蚀转化后的舍友，保持人形但头部僵硬歪斜、肤色灰白爬满黑纹，眼眶透出暗红微光并萦绕黑雾。',
    signatureFeatures: [
      '僵硬歪头抽搐姿态 + 灰白裂纹血管像素面容',
      '深陷空洞暗红发光鬼眼 + 黑化侵蚀指爪',
      '褪色破损宿舍卫衣 + 肩部飘散黑红怨气残片',
      '与正常幸存者同高但气质阴森辨识度极强',
    ],
    skillAnimLabel: '黑雾扑抓减速',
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
