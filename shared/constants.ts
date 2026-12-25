export type GhostType = 'warden' | 'mimic' | 'wraith' | 'blind';
export type MapId = 'abandoned_campus' | 'classic_dorm';
export const DEFAULT_MAP_ID: MapId = 'abandoned_campus';
export const MAP_LIST: MapId[] = ['abandoned_campus', 'classic_dorm'];

export const MAP_META: Record<
  MapId,
  { id: MapId; name: string; badge: string; description: string }
> = {
  abandoned_campus: {
    id: 'abandoned_campus',
    name: '傍晚封校 · 废弃老校区',
    badge: '6.9× 三层立体大图',
    description: '暮色中庭 + 老宿舍楼(含404) + 教学楼阶梯教室/标本室 + 旧食堂/迷雾大澡堂 + B1锅炉管廊，双逃生门',
  },
  classic_dorm: {
    id: 'classic_dorm',
    name: '经典 404 老宿舍楼',
    badge: '紧凑双层小图',
    description: '44m×26m 紧凑双层宿舍楼，适合 2 人快速热身与贴脸短局',
  },
};

export type ItemType =
  | 'flash_bulb'
  | 'pistol'
  | 'energy_drink'
  | 'door_bolt'
  | 'talisman'
  | 'battery';

export type DurationPreset = 'standard' | 'quick';

export const ROOM_MIN_PLAYERS = 2;
export const ROOM_MAX_PLAYERS = 6;
export const RECONNECT_GRACE_MS = 90_000;
export const EMPTY_ROOM_TTL_MS = 300_000;
export const SERVER_TICK_RATE = 20;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_RATE;

export const DURATION_PRESETS: Record<
  DurationPreset,
  {
    label: string;
    matchLimitSec: number;
    eventMinIntervalSec: number;
    eventMaxIntervalSec: number;
  }
> = {
  standard: {
    label: '标准局（15分钟）',
    matchLimitSec: 900,
    eventMinIntervalSec: 150,
    eventMaxIntervalSec: 210,
  },
  quick: {
    label: '快速局（8分钟）',
    matchLimitSec: 480,
    eventMinIntervalSec: 90,
    eventMaxIntervalSec: 120,
  },
};

export const FLOOR_HEIGHT = 3.6;
export const CEILING_HEIGHT = 3.2;
export const PLAYER_RADIUS = 0.36;
export const PLAYER_EYE_HEIGHT = 1.55;
export const CROUCH_EYE_HEIGHT = 0.95;

export const SURVIVOR_WALK_SPEED = 4.0;
export const SURVIVOR_SPRINT_SPEED = 6.0;
export const SURVIVOR_CROUCH_SPEED = 2.2;

export const GHOST_BASE_SPEED = 4.75;
export const GHOST_FINAL_RAGE_MULT = 1.18;
export const MINION_BASE_SPEED = GHOST_BASE_SPEED * 0.92;

export const STAMINA_MAX = 100;
export const STAMINA_DRAIN_PER_SEC = 16;
export const STAMINA_REGEN_PER_SEC = 18;
export const STAMINA_REGEN_DELAY_SEC = 0.8;
export const STAMINA_EXHAUST_RECOVER_THRESHOLD = 25;
export const JOYSTICK_SPRINT_RADIUS_RATIO = 1.2;

export const BATTERY_MAX = 100;
export const BATTERY_DRAIN_PER_SEC = 0.8;
export const MAX_INVENTORY_SLOTS = 2;

export const INTERACT_RANGE = 2.5;
export const CATCH_RANGE = 1.75;
export const MINION_ATTACK_RANGE = 1.7;
export const MINION_ATTACK_COOLDOWN = 6.0;
export const MINION_SLOW_DURATION = 3.5;
export const MINION_SLOW_MULT = 0.65;
export const MINION_MARK_DURATION = 5.0;

export const FUSE_REPAIR_DURATION = 6.0;
export const RESCUE_DURATION = 4.0;
export const TRAPPED_BLEED_DURATION = 60.0;
export const CAMPUS_TRAPPED_BLEED_DURATION = 75.0;
export const FINAL_GATE_DURATION = 30.0;
export const SPECTRAL_NODE_COOLDOWN = 18.0;
export const SPECTRAL_NODE_RANGE = 2.8;
export const MAP_BOARD_VIEW_DURATION = 5.0;

export const FLASH_BLIND_GHOST_DURATION = 3.0;
export const FLASH_STUN_MINION_DURATION = 4.0;
export const FLASH_RANGE = 10.0;
export const PISTOL_RANGE = 22.0;
export const PISTOL_STUN_DURATION = 10.0;
export const PISTOL_SOUND_RADIUS = 42;
export const PISTOL_AIM_TOLERANCE_DEG = 7.5;
export const PISTOL_CLOSE_RANGE = 3.2;
export const PISTOL_CLOSE_TOLERANCE_DEG = 13.0;
export const DRINK_BOOST_DURATION = 6.0;
export const DRINK_BOOST_MULT = 1.25;
export const TALISMAN_ESCAPE_DURATION = 2.5;
export const TALISMAN_ESCAPE_MULT = 1.35;
export const TALISMAN_GHOST_STUN = 2.0;
export const BATTERY_RESTORE_AMOUNT = 60;
export const DOOR_BOLT_HP = 3;

export interface GhostSkillMeta {
  name: string;
  cooldownSec: number;
  durationSec: number;
  description: string;
}

export interface GhostDefinition {
  id: GhostType;
  name: string;
  tagline: string;
  fogDistance: number;
  baseSpeedMult: number;
  accentColor: string;
  skill1: GhostSkillMeta;
  skill2: GhostSkillMeta;
}

export const GHOST_DEFS: Record<GhostType, GhostDefinition> = {
  warden: {
    id: 'warden',
    name: '断电宿管',
    tagline: '强攻破门 · 全楼熄灯压迫',
    fogDistance: 14,
    baseSpeedMult: 1.0,
    accentColor: '#ff3b30',
    skill1: {
      name: '拉闸断电',
      cooldownSec: 35,
      durationSec: 18,
      description: '强制熄灭全楼应急灯 18 秒，自身移速 +20%',
    },
    skill2: {
      name: '暴力踹门',
      cooldownSec: 12,
      durationSec: 2,
      description: '一脚踹碎前方关闭或门栓加固的房门，震慑门后 3m 内人类 2 秒',
    },
  },
  mimic: {
    id: 'mimic',
    name: '404 伪人',
    tagline: '伪装舍友 · 拟声欺诈贴脸撕皮',
    fogDistance: 14,
    baseSpeedMult: 1.0,
    accentColor: '#d97706',
    skill1: {
      name: '画皮伪装',
      cooldownSec: 32,
      durationSec: 15,
      description: '15 秒内伪装成随机一名存活舍友的外观与手电光束，攻击瞬间撕皮变形',
    },
    skill2: {
      name: '拟声诡计',
      cooldownSec: 18,
      durationSec: 6,
      description: '在前方 12m 处制造持续 6 秒的假脚步声与敲门声诱骗人类',
    },
  },
  wraith: {
    id: 'wraith',
    name: '水房怨灵',
    tagline: '隐身花屏 · 暗角镜面瞬移绕后',
    fogDistance: 14,
    baseSpeedMult: 0.98,
    accentColor: '#38bdf8',
    skill1: {
      name: '隐匿灵体',
      cooldownSec: 28,
      durationSec: 10,
      description: '隐身 10 秒并加速 +12%（靠近人类触发剧烈 VHS 雪花干扰与耳语），现形 1 秒后可抓人',
    },
    skill2: {
      name: '镜面瞬移',
      cooldownSec: 26,
      durationSec: 1,
      description: '瞬间传送至下一个水房/404/洗衣房/杂物间暗角锚点',
    },
  },
  blind: {
    id: 'blind',
    name: '听声盲魔',
    tagline: '半盲高敏 · 声波透视尖啸冲锋',
    fogDistance: 5.5,
    baseSpeedMult: 1.02,
    accentColor: '#dc2626',
    skill1: {
      name: '声波尖啸',
      cooldownSec: 22,
      durationSec: 5.5,
      description: '锁定近期声源方向并发出全楼尖啸，进入 5.5 秒 +38% 高速冲锋',
    },
    skill2: {
      name: '回声感知',
      cooldownSec: 16,
      durationSec: 4,
      description: '发射声呐脉冲，4 秒内透视 18m 内所有未蹲伏移动的人类声波轮廓',
    },
  },
};

export const GHOST_LIST: GhostType[] = ['warden', 'mimic', 'wraith', 'blind'];

export interface ItemDefinition {
  id: ItemType;
  name: string;
  shortName: string;
  passive: boolean;
  description: string;
}

export const ITEM_DEFS: Record<ItemType, ItemDefinition> = {
  flash_bulb: {
    id: 'flash_bulb',
    name: '强光手电脉冲',
    shortName: '强光',
    passive: false,
    description: '致盲主鬼 3 秒，或击退僵直伥鬼 4 秒',
  },
  pistol: {
    id: 'pistol',
    name: '一次性手枪',
    shortName: '手枪',
    passive: false,
    description: '拿起瞄准向鬼射击（一次性），击中后令鬼僵直 10 秒',
  },
  energy_drink: {
    id: 'energy_drink',
    name: '功能饮料',
    shortName: '饮料',
    passive: false,
    description: '瞬间回满体力并在 6 秒内移速 +25%',
  },
  door_bolt: {
    id: 'door_bolt',
    name: '宿管门栓',
    shortName: '门栓',
    passive: false,
    description: '加固已关闭房门，普通鬼需破门 3 次（宿管踹门 1 次）',
  },
  talisman: {
    id: 'talisman',
    name: '镇魂护身符',
    shortName: '护符',
    passive: true,
    description: '被动生效：抵挡一次主鬼抓捕并触发 2.5 秒加速脱身',
  },
  battery: {
    id: 'battery',
    name: '备用电池',
    shortName: '电池',
    passive: false,
    description: '立即恢复手电筒电量 +60%',
  },
};

export const OBJECTIVE_PICKUP_HINTS: Record<'fuse' | 'key' | 'password', { name: string; description: string }> = {
  fuse: {
    name: '备用保险丝',
    description: '前往发红光的配电闸按 E 安装通电，修复全部电闸即可开启第二阶段',
  },
  key: {
    name: '宿管大门钥匙',
    description: '团队共享逃生关键物：集齐钥匙与门禁密码即可拉响逃生门警报',
  },
  password: {
    name: '门禁密码纸条',
    description: '团队共享逃生关键物：集齐密码与大门钥匙即可拉响逃生门警报',
  },
};
