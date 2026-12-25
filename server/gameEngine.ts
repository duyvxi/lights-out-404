import {
  BATTERY_DRAIN_PER_SEC,
  BATTERY_MAX,
  BATTERY_RESTORE_AMOUNT,
  CATCH_RANGE,
  CROUCH_EYE_HEIGHT,
  DOOR_BOLT_HP,
  DRINK_BOOST_DURATION,
  DRINK_BOOST_MULT,
  DURATION_PRESETS,
  FINAL_GATE_DURATION,
  FLASH_BLIND_GHOST_DURATION,
  FLASH_RANGE,
  FLASH_STUN_MINION_DURATION,
  FLOOR_HEIGHT,
  FUSE_REPAIR_DURATION,
  GHOST_BASE_SPEED,
  GHOST_DEFS,
  GHOST_FINAL_RAGE_MULT,
  INTERACT_RANGE,
  ITEM_DEFS,
  MAP_BOARD_VIEW_DURATION,
  MAX_INVENTORY_SLOTS,
  MINION_ATTACK_COOLDOWN,
  MINION_ATTACK_RANGE,
  MINION_BASE_SPEED,
  MINION_MARK_DURATION,
  MINION_SLOW_DURATION,
  MINION_SLOW_MULT,
  OBJECTIVE_PICKUP_HINTS,
  PISTOL_AIM_TOLERANCE_DEG,
  PISTOL_CLOSE_RANGE,
  PISTOL_CLOSE_TOLERANCE_DEG,
  PISTOL_RANGE,
  PISTOL_SOUND_RADIUS,
  PISTOL_STUN_DURATION,
  PLAYER_EYE_HEIGHT,
  RESCUE_DURATION,
  SPECTRAL_NODE_COOLDOWN,
  SPECTRAL_NODE_RANGE,
  STAMINA_DRAIN_PER_SEC,
  STAMINA_EXHAUST_RECOVER_THRESHOLD,
  STAMINA_MAX,
  STAMINA_REGEN_DELAY_SEC,
  STAMINA_REGEN_PER_SEC,
  SURVIVOR_CROUCH_SPEED,
  SURVIVOR_SPRINT_SPEED,
  SURVIVOR_WALK_SPEED,
  TALISMAN_ESCAPE_DURATION,
  TALISMAN_ESCAPE_MULT,
  TALISMAN_GHOST_STUN,
  type DurationPreset,
  type GhostType,
  type ItemType,
  type MapId,
} from '../shared/constants.js';
import {
  getFloorLabel,
  getFloorLevel,
  getMapData,
  getRoomAt,
  type DoorDef,
  type DormMapData,
  type ExitGateDef,
} from '../shared/mapData.js';
import { distance3D, hasLineOfSight, moveWithCollision, type DoorStateLookup } from '../shared/physics.js';
import type {
  ActiveHorrorEvent,
  DoorSnapshot,
  DoorState,
  FusePanelSnapshot,
  GameStateSnapshot,
  HorrorEventType,
  JumpscarePayload,
  MatchPhase,
  MatchSummaryPayload,
  PlayerRole,
  PlayerStatus,
  PublicPlayerSnapshot,
  SoundPulseSnapshot,
  WorldPickupSnapshot,
} from '../shared/protocol.js';
import { AiGhostController } from './aiGhost.js';
import { executeGhostSkill } from './ghostSkills.js';
import { SeededRng } from './rng.js';

export interface PlayerInputState {
  moveForward: number;
  moveRight: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  crouch: boolean;
  interactHeld: boolean;
}

export interface InternalPlayer {
  id: string;
  nickname: string;
  role: PlayerRole;
  status: PlayerStatus;
  isAi: boolean;
  connected: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  stamina: number;
  staminaExhausted: boolean;
  staminaRegenDelay: number;
  battery: number;
  inventory: ItemType[];
  hasFuse: boolean;
  hidingSpotId: string | null;
  trappedTimer: number;
  trappedCellId: string | null;
  hasBeenTrapped: boolean;
  mapBoardTimer: number;
  // Ghost & status timers
  ghostType: GhostType;
  invisible: boolean;
  invisibleTimer: number;
  postRevealDelay: number;
  disguiseAsPlayerId: string | null;
  disguiseTimer: number;
  blindChargeTimer: number;
  echoScanTimer: number;
  wraithAnchorIndex: number;
  skill1Cd: number;
  skill2Cd: number;
  attackCd: number;
  spectralWarpCd: number;
  stunnedTimer: number;
  slowedTimer: number;
  speedBoostTimer: number;
  speedBoostMult: number;
  markedForGhostTimer: number;
  // Channeling interaction (fuse repair or rescue)
  channelKind: 'fuse' | 'rescue' | null;
  channelTargetId: string | null;
  channelProgress: number;
  footstepAccum: number;
  input: PlayerInputState;
}

export interface DecoyEmitter {
  x: number;
  y: number;
  z: number;
  remainingSec: number;
  nextPulseIn: number;
}

export interface EngineCallbacks {
  onToast(playerId: string | null, message: string, level: 'info' | 'warn' | 'danger'): void;
  onJumpscare(playerId: string, payload: JumpscarePayload): void;
  onGameOver(summary: MatchSummaryPayload): void;
  onPickupHint?(playerId: string, itemName: string, description: string): void;
  onPistolFeedback?(playerId: string, hit: boolean): void;
}

export interface MatchParticipantInit {
  id: string;
  nickname: string;
  role: PlayerRole;
  isAi?: boolean;
  connected?: boolean;
}

const BASE_ITEM_POOL: ItemType[] = [
  'flash_bulb',
  'flash_bulb',
  'pistol',
  'pistol',
  'energy_drink',
  'energy_drink',
  'energy_drink',
  'door_bolt',
  'door_bolt',
  'talisman',
  'talisman',
  'battery',
  'battery',
  'battery',
];

const ZONE_GROUP_LABELS: Record<string, string> = {
  dorm: '西区老宿舍楼',
  teaching: '北区废弃教学楼',
  canteen: '东区旧食堂',
  bathhouse: '东区迷雾大澡堂',
  courtyard: '中央雾夜中庭',
  basement: 'B1 地下锅炉管廊',
  skybridge: '2F 玻璃空中连廊',
  backhill: '东北后山小道',
};

export class GameEngine implements DoorStateLookup {
  readonly seed: number;
  readonly rng: SeededRng;
  readonly preset: DurationPreset;
  readonly ghostType: GhostType;
  readonly mapId: MapId;
  readonly map: DormMapData;
  readonly callbacks: EngineCallbacks;

  tickCount = 0;
  phase: MatchPhase = 'POWER_OUT';
  elapsedSec = 0;
  remainingSec: number;
  finalGateTimer = 0;
  finalGateOpen = false;
  powerPanelsRequired: number;
  powerPanelsRepaired = 0;
  hasGateKey = false;
  hasGatePassword = false;
  clueHint: string | null = null;
  lightsOn = false;
  hostId = '';
  wardenBlackoutSec = 0;
  activeHorrorEvent: ActiveHorrorEvent | null = null;
  nextHorrorEventIn: number;

  players = new Map<string, InternalPlayer>();
  doors = new Map<string, DoorSnapshot>();
  fusePanels = new Map<string, FusePanelSnapshot>();
  pickups = new Map<string, WorldPickupSnapshot>();
  soundPulses: SoundPulseSnapshot[] = [];
  decoyEmitters: DecoyEmitter[] = [];
  lastLoudSound: { x: number; y: number; z: number; atSec: number } | null = null;

  private pulseIdCounter = 0;
  private aiController = new AiGhostController();
  private ended = false;

  constructor(
    participants: MatchParticipantInit[],
    ghostType: GhostType,
    preset: DurationPreset,
    seed: number,
    callbacks: EngineCallbacks,
    mapId: MapId = 'classic_dorm',
  ) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
    this.preset = preset;
    this.ghostType = ghostType;
    this.mapId = mapId;
    this.map = getMapData(mapId);
    this.callbacks = callbacks;

    const presetCfg = DURATION_PRESETS[preset];
    this.remainingSec = presetCfg.matchLimitSec;
    this.nextHorrorEventIn = this.rng.range(presetCfg.eventMinIntervalSec * 0.7, presetCfg.eventMaxIntervalSec * 0.85);
    this.powerPanelsRequired = this.map.fusePanelsRequiredOverride ?? (participants.length >= 4 ? 3 : 2);

    this.initDoors();
    this.initPanelsAndPickups();
    this.initPlayers(participants);
  }

  private initDoors(): void {
    const blockableDoors: DoorDef[] = [];
    for (const d of this.map.doors) {
      // B1 blast shutters start OPEN so survivors can slam them down during a chase!
      const initialState: DoorState = d.isBlastShutter ? 'open' : 'closed';
      this.doors.set(d.id, { id: d.id, state: initialState, boltHp: 0 });
      if (d.canInitialBlock && !d.isCellDoor && !d.isBlastShutter) {
        blockableDoors.push(d);
      }
    }
    const chosenBlocked = this.rng.shuffle(blockableDoors).slice(0, Math.min(2, blockableDoors.length));
    for (const d of chosenBlocked) {
      this.doors.set(d.id, { id: d.id, state: 'bolted', boltHp: DOOR_BOLT_HP });
    }
  }

  private initPanelsAndPickups(): void {
    // 1. Activate N random fuse panels, preferring distinct zoneGroups when available (spread across campus!)
    const shuffledPanels = this.rng.shuffle(this.map.fusePanelSpots);
    const chosenPanels: typeof shuffledPanels = [];
    const seenZones = new Set<string>();
    for (const p of shuffledPanels) {
      if (chosenPanels.length >= this.powerPanelsRequired) break;
      if (!seenZones.has(p.zoneGroup)) {
        seenZones.add(p.zoneGroup);
        chosenPanels.push(p);
      }
    }
    for (const p of shuffledPanels) {
      if (chosenPanels.length >= this.powerPanelsRequired) break;
      if (!chosenPanels.includes(p)) chosenPanels.push(p);
    }

    const activeIds = new Set(chosenPanels.map((p) => p.id));
    for (const p of this.map.fusePanelSpots) {
      this.fusePanels.set(p.id, {
        id: p.id,
        roomId: p.roomId,
        x: p.x,
        y: p.y,
        z: p.z,
        active: activeIds.has(p.id),
        repaired: false,
      });
    }

    // 2. Spawn N + 1 fuses
    const fuseSpots = this.rng.shuffle(this.map.lootSpots.filter((s) => s.tier === 'fuse'));
    for (let i = 0; i < Math.min(this.powerPanelsRequired + 1, fuseSpots.length); i++) {
      const spot = fuseSpots[i];
      this.pickups.set(`pickup_fuse_${i}`, {
        id: `pickup_fuse_${i}`,
        kind: 'fuse',
        x: spot.x,
        y: spot.y,
        z: spot.z,
        roomId: spot.roomId,
        taken: false,
      });
    }

    // 3. Spawn 1 Gate Key + 1 Gate Password on distinct rooms (and different floors whenever possible)
    const keySpots = this.rng.shuffle(this.map.lootSpots.filter((s) => s.tier === 'key'));
    const keySpot = keySpots[0];
    const passSpot =
      keySpots.find((s) => s.floor !== keySpot.floor && s.roomId !== keySpot.roomId) ??
      keySpots.find((s) => s.roomId !== keySpot.roomId) ??
      keySpots[1] ??
      keySpot;

    this.pickups.set('pickup_key', {
      id: 'pickup_key',
      kind: 'key',
      x: keySpot.x,
      y: keySpot.y,
      z: keySpot.z,
      roomId: keySpot.roomId,
      taken: false,
    });
    this.pickups.set('pickup_password', {
      id: 'pickup_password',
      kind: 'password',
      x: passSpot.x,
      y: passSpot.y,
      z: passSpot.z,
      roomId: passSpot.roomId,
      taken: false,
    });

    // 4. Spawn map.itemSpawnCount items (14 classic / 28 campus)
    const itemSpots = this.rng.shuffle(this.map.lootSpots.filter((s) => s.tier === 'item'));
    const targetCount = Math.min(this.map.itemSpawnCount, itemSpots.length);
    const expandedPool: ItemType[] = [];
    while (expandedPool.length < targetCount) {
      expandedPool.push(...BASE_ITEM_POOL);
    }
    const items = this.rng.shuffle(expandedPool.slice(0, targetCount));
    for (let i = 0; i < targetCount; i++) {
      const spot = itemSpots[i];
      this.pickups.set(`pickup_item_${i}`, {
        id: `pickup_item_${i}`,
        kind: 'item',
        itemType: items[i],
        x: spot.x,
        y: spot.y,
        z: spot.z,
        roomId: spot.roomId,
        taken: false,
      });
    }
  }

  private initPlayers(participants: MatchParticipantInit[]): void {
    const survSpawns = this.rng.shuffle(this.map.survivorSpawns);
    const ghostSpawn = this.rng.pick(this.map.ghostSpawns);
    let survIdx = 0;

    for (const part of participants) {
      const isGhost = part.role === 'ghost';
      // Spawn AI ghost at open patrol-start spawn index 1
      const sp = isGhost
        ? part.isAi
          ? this.map.ghostSpawns[1] ?? this.map.ghostSpawns[0]
          : ghostSpawn
        : survSpawns[survIdx++ % survSpawns.length];
      this.players.set(part.id, {
        id: part.id,
        nickname: part.nickname,
        role: part.role,
        status: 'alive',
        isAi: Boolean(part.isAi),
        connected: part.connected ?? true,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: isGhost ? 0 : Math.PI,
        pitch: 0,
        crouching: false,
        sprinting: false,
        flashlightOn: !isGhost,
        stamina: STAMINA_MAX,
        staminaExhausted: false,
        staminaRegenDelay: 0,
        battery: BATTERY_MAX,
        inventory: [],
        hasFuse: false,
        hidingSpotId: null,
        trappedTimer: 0,
        trappedCellId: null,
        hasBeenTrapped: false,
        mapBoardTimer: 0,
        ghostType: this.ghostType,
        invisible: false,
        invisibleTimer: 0,
        postRevealDelay: 0,
        disguiseAsPlayerId: null,
        disguiseTimer: 0,
        blindChargeTimer: 0,
        echoScanTimer: 0,
        wraithAnchorIndex: 0,
        skill1Cd: 5,
        skill2Cd: 5,
        attackCd: 1,
        spectralWarpCd: 0,
        stunnedTimer: 0,
        slowedTimer: 0,
        speedBoostTimer: 0,
        speedBoostMult: 1,
        markedForGhostTimer: 0,
        channelKind: null,
        channelTargetId: null,
        channelProgress: 0,
        footstepAccum: 0,
        input: {
          moveForward: 0,
          moveRight: 0,
          yaw: isGhost ? 0 : Math.PI,
          pitch: 0,
          sprint: false,
          crouch: false,
          interactHeld: false,
        },
      });
    }
  }

  getDoorState(doorId: string): DoorState {
    return this.doors.get(doorId)?.state ?? 'closed';
  }

  broadcastToast(message: string, level: 'info' | 'warn' | 'danger'): void {
    this.callbacks.onToast(null, message, level);
  }

  sendToastTo(playerId: string, message: string, level: 'info' | 'warn' | 'danger'): void {
    this.callbacks.onToast(playerId, message, level);
  }

  emitSoundPulse(
    x: number,
    y: number,
    z: number,
    kind: SoundPulseSnapshot['kind'],
    radius: number,
    visibleToGhost: boolean,
  ): void {
    const scaledRadius = Math.round(radius * this.map.soundRadiusScale);
    this.soundPulses.push({
      id: `sp_${++this.pulseIdCounter}`,
      x,
      y,
      z,
      kind,
      radius: scaledRadius,
      ttl: kind === 'gunshot' || kind === 'fuse' || kind === 'gate' || kind === 'spectral_warp' ? 4.2 : 2.2,
      visibleToGhost,
    });
    if (visibleToGhost) {
      this.lastLoudSound = { x, y, z, atSec: this.elapsedSec };
    }
  }

  setHostId(hostId: string): void {
    this.hostId = hostId;
  }

  setPlayerConnected(playerId: string, connected: boolean): void {
    const p = this.players.get(playerId);
    if (p) p.connected = connected;
  }

  applyInput(playerId: string, input: PlayerInputState): void {
    const p = this.players.get(playerId);
    if (!p || p.isAi) return;
    p.input = {
      moveForward: Math.max(-1, Math.min(1, Number.isFinite(input.moveForward) ? input.moveForward : 0)),
      moveRight: Math.max(-1, Math.min(1, Number.isFinite(input.moveRight) ? input.moveRight : 0)),
      yaw: Number.isFinite(input.yaw) ? input.yaw : p.yaw,
      pitch: Math.max(-1.45, Math.min(1.45, Number.isFinite(input.pitch) ? input.pitch : p.pitch)),
      sprint: Boolean(input.sprint),
      crouch: Boolean(input.crouch),
      interactHeld: Boolean(input.interactHeld),
    };
    p.yaw = p.input.yaw;
    p.pitch = p.input.pitch;
  }

  toggleFlashlight(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) return;
    if (!p.flashlightOn && p.battery <= 0) {
      this.sendToastTo(p.id, '手电筒电量耗尽，请寻找备用电池！', 'warn');
      return;
    }
    p.flashlightOn = !p.flashlightOn;
  }

  findNearestDoor(
    x: number,
    y: number,
    z: number,
    maxDist: number,
    predicate?: (state: DoorState, def: DoorDef) => boolean,
  ): DoorDef | null {
    const floor = getFloorLevel(y);
    let best: DoorDef | null = null;
    let bestD = maxDist;
    for (const d of this.map.doors) {
      if (d.floor !== floor) continue;
      const st = this.getDoorState(d.id);
      if (predicate && !predicate(st, d)) continue;
      const dist = Math.hypot(d.x - x, d.z - z);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  handleInteractPress(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || this.ended) return;

    // Main Ghost: check 6 Spectral Nodes cross-zone warp first on big campus, then open closed door
    if (p.role === 'ghost' || p.status === 'minion') {
      if (p.stunnedTimer > 0) return;
      if (p.role === 'ghost' && this.map.spectralNodes.length > 1) {
        let nearIdx = -1;
        let bestD = SPECTRAL_NODE_RANGE;
        for (let i = 0; i < this.map.spectralNodes.length; i++) {
          const n = this.map.spectralNodes[i];
          const d = distance3D(p.x, p.y, p.z, n.x, n.y, n.z);
          if (d <= bestD) {
            bestD = d;
            nearIdx = i;
          }
        }
        if (nearIdx >= 0) {
          if (p.spectralWarpCd > 0) {
            this.sendToastTo(p.id, `灵异节点穿行冷却中（还剩 ${Math.ceil(p.spectralWarpCd)} 秒）`, 'warn');
            return;
          }
          // Jump to next cross-zone node in the single 6-node cycle (V2-P2-02: traverses all 6 zones including B1!)
          const destIdx = (nearIdx + 1) % this.map.spectralNodes.length;
          const origin = this.map.spectralNodes[nearIdx];
          const dest = this.map.spectralNodes[destIdx];
          p.x = dest.x;
          p.y = dest.y;
          p.z = dest.z;
          p.spectralWarpCd = SPECTRAL_NODE_COOLDOWN;
          this.emitSoundPulse(origin.x, origin.y, origin.z, 'spectral_warp', 28, false);
          this.emitSoundPulse(dest.x, dest.y, dest.z, 'spectral_warp', 34, false);
          this.sendToastTo(p.id, `灵异穿行抵达【${dest.name}】（18s 冷却）`, 'info');
          this.broadcastToast('校园深处掠过一阵刺骨阴风，有什么东西瞬移跨区了……', 'warn');
          return;
        }
      }

      const door = this.findNearestDoor(
        p.x,
        p.y,
        p.z,
        INTERACT_RANGE,
        (st, def) => !def.isCellDoor && !def.isBlastShutter && st === 'closed',
      );
      if (door) {
        const ds = this.doors.get(door.id);
        if (ds) {
          ds.state = 'open';
          this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'door', 14, false);
        }
      }
      return;
    }

    if (p.status !== 'alive') return;

    // 0. If currently viewing a 5s campus map board, pressing E dismisses it immediately
    if (p.mapBoardTimer > 0) {
      p.mapBoardTimer = 0;
      return;
    }

    // 1. If currently hiding, exit hiding spot
    if (p.hidingSpotId) {
      const spot = this.map.hidingSpots.find((h) => h.id === p.hidingSpotId);
      if (spot) {
        p.x = spot.exitX;
        p.y = spot.y;
        p.z = spot.exitZ;
      }
      p.hidingSpotId = null;
      return;
    }

    // 2. Check trapped teammate rescue near ANY detention cell door
    for (const trapped of this.players.values()) {
      if (trapped.status !== 'trapped') continue;
      const cell =
        this.map.detentionCells.find((c) => c.id === trapped.trappedCellId) ?? this.map.detentionCells[0];
      const cellDoor = this.map.doors.find((d) => d.id === cell.doorId);
      if (cellDoor && distance3D(p.x, p.y, p.z, cellDoor.x, cellDoor.floor * FLOOR_HEIGHT, cellDoor.z) <= INTERACT_RANGE + 0.6) {
        p.channelKind = 'rescue';
        p.channelTargetId = trapped.id;
        p.channelProgress = 0;
        this.emitSoundPulse(cellDoor.x, cellDoor.floor * FLOOR_HEIGHT, cellDoor.z, 'rescue', 18, true);
        this.sendToastTo(p.id, `正在撬锁营救【${trapped.nickname}】...保持原地 4 秒`, 'info');
        return;
      }
    }

    // 3. Check final exit gate activation at ANY exit gate control box in KEY_HUNT phase
    if (this.phase === 'KEY_HUNT') {
      for (const gate of this.map.exitGates) {
        if (
          distance3D(p.x, p.y, p.z, gate.controlPoint.x, gate.controlPoint.y, gate.controlPoint.z) <=
          INTERACT_RANGE + 0.6
        ) {
          if (this.hasGateKey && this.hasGatePassword) {
            this.startFinalEscape(gate);
          } else {
            const missing = [
              !this.hasGateKey ? '宿管大门钥匙' : '',
              !this.hasGatePassword ? '门禁密码纸条' : '',
            ].filter(Boolean);
            this.sendToastTo(p.id, `${gate.name}未解锁，仍缺少：${missing.join('、')}`, 'warn');
          }
          return;
        }
      }
    }

    // 4. Check Fixed 5-Second Campus Map Boards (abandoned_campus) & Warden Terminal clues
    for (const board of this.map.mapBoards) {
      if (distance3D(p.x, p.y, p.z, board.x, board.y, board.z) <= INTERACT_RANGE + 0.5) {
        p.mapBoardTimer = MAP_BOARD_VIEW_DURATION;
        if (this.phase === 'KEY_HUNT') {
          this.refreshClueHint();
          if (this.clueHint) {
            this.sendToastTo(p.id, `平面图与线索终端：${this.clueHint}`, 'info');
            return;
          }
        }
        this.sendToastTo(p.id, `低头查看【${board.name}】（5秒自动收起，注意身后动静！）`, 'info');
        return;
      }
    }

    if (
      this.phase === 'KEY_HUNT' &&
      distance3D(
        p.x,
        p.y,
        p.z,
        this.map.wardenTerminalPoint.x,
        this.map.wardenTerminalPoint.y,
        this.map.wardenTerminalPoint.z,
      ) <= INTERACT_RANGE
    ) {
      this.refreshClueHint();
      if (this.clueHint) {
        this.sendToastTo(p.id, `宿管门禁终端：${this.clueHint}`, 'info');
      }
      return;
    }

    // 5. Check active fuse panel repair
    if (this.phase === 'POWER_OUT') {
      for (const panel of this.fusePanels.values()) {
        if (!panel.active || panel.repaired) continue;
        if (distance3D(p.x, p.y, p.z, panel.x, panel.y, panel.z) <= INTERACT_RANGE) {
          if (!p.hasFuse) {
            this.sendToastTo(p.id, '配电闸缺少保险丝，请先搜寻备用保险丝！', 'warn');
            return;
          }
          p.channelKind = 'fuse';
          p.channelTargetId = panel.id;
          p.channelProgress = 0;
          this.emitSoundPulse(panel.x, panel.y, panel.z, 'fuse', 26, true);
          this.sendToastTo(p.id, '正在接入保险丝并拉闸...注意电流声会引鬼！', 'warn');
          return;
        }
      }
    }

    // 6. Check world pickups (key / password / fuse / item)
    let bestPickup: WorldPickupSnapshot | null = null;
    let bestPickupDist = INTERACT_RANGE;
    for (const pk of this.pickups.values()) {
      if (pk.taken) continue;
      const d = distance3D(p.x, p.y, p.z, pk.x, pk.y, pk.z);
      if (d < bestPickupDist) {
        bestPickupDist = d;
        bestPickup = pk;
      }
    }
    if (bestPickup) {
      if (bestPickup.kind === 'fuse') {
        if (p.hasFuse) {
          this.sendToastTo(p.id, '你已经携带了一根保险丝，请先去配电闸安装', 'warn');
          return;
        }
        bestPickup.taken = true;
        p.hasFuse = true;
        this.sendToastTo(p.id, '拾取【备用保险丝】，请前往发红光的配电闸拉闸通电！', 'info');
        this.callbacks.onPickupHint?.(p.id, OBJECTIVE_PICKUP_HINTS.fuse.name, OBJECTIVE_PICKUP_HINTS.fuse.description);
        return;
      }
      if (bestPickup.kind === 'key') {
        bestPickup.taken = true;
        this.hasGateKey = true;
        this.refreshClueHint();
        this.broadcastToast(`【${p.nickname}】找到了宿管大门钥匙（团队共享）！`, 'info');
        this.callbacks.onPickupHint?.(p.id, OBJECTIVE_PICKUP_HINTS.key.name, OBJECTIVE_PICKUP_HINTS.key.description);
        return;
      }
      if (bestPickup.kind === 'password') {
        bestPickup.taken = true;
        this.hasGatePassword = true;
        this.refreshClueHint();
        this.broadcastToast(`【${p.nickname}】破译了门禁密码纸条（团队共享）！`, 'info');
        this.callbacks.onPickupHint?.(
          p.id,
          OBJECTIVE_PICKUP_HINTS.password.name,
          OBJECTIVE_PICKUP_HINTS.password.description,
        );
        return;
      }
      if (bestPickup.kind === 'item' && bestPickup.itemType) {
        if (p.inventory.length >= MAX_INVENTORY_SLOTS) {
          this.sendToastTo(p.id, `道具栏已满（最多 ${MAX_INVENTORY_SLOTS} 件），请先使用现有道具`, 'warn');
          return;
        }
        bestPickup.taken = true;
        p.inventory.push(bestPickup.itemType);
        const def = ITEM_DEFS[bestPickup.itemType];
        this.sendToastTo(p.id, `获得道具【${def.name}】`, 'info');
        this.callbacks.onPickupHint?.(p.id, def.name, def.description);
        return;
      }
    }

    // 7. Check hiding spot entry (wardrobe / under_bed / locker / shower_stall)
    for (const spot of this.map.hidingSpots) {
      if (distance3D(p.x, p.y, p.z, spot.x, spot.y, spot.z) <= INTERACT_RANGE) {
        const occupied = [...this.players.values()].some((other) => other.hidingSpotId === spot.id);
        if (occupied) {
          this.sendToastTo(p.id, '里面已经藏着其他舍友了！', 'warn');
          return;
        }
        p.hidingSpotId = spot.id;
        p.x = spot.x;
        p.y = spot.y;
        p.z = spot.z;
        p.yaw = spot.facingYaw;
        p.flashlightOn = false;
        p.channelKind = null;
        p.mapBoardTimer = 0;
        return;
      }
    }

    // 8. Toggle nearby door or B1 Blast Shutter
    const door = this.findNearestDoor(p.x, p.y, p.z, INTERACT_RANGE + 0.3, (st, def) => !def.isCellDoor && st !== 'broken');
    if (door) {
      const ds = this.doors.get(door.id);
      if (ds) {
        if (door.isBlastShutter) {
          if (ds.state === 'open') {
            ds.state = 'bolted';
            ds.boltHp = DOOR_BOLT_HP;
            this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'blast_shutter', 26, true);
            this.broadcastToast('轰隆！B1 地下管廊一道防爆卷帘铁闸已紧急落下阻断通道！', 'warn');
          } else {
            ds.state = 'open';
            ds.boltHp = 0;
            this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'blast_shutter', 20, true);
            this.sendToastTo(p.id, '已重新拉起 B1 防爆铁闸', 'info');
          }
          return;
        }
        if (ds.state === 'open') {
          ds.state = 'closed';
        } else {
          ds.state = 'open';
          ds.boltHp = 0;
        }
        this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'door', 15, true);
      }
    }
  }

  handleUseItem(playerId: string, slotIndex: number): boolean {
    const p = this.players.get(playerId);
    if (!p || p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) return false;
    if (slotIndex < 0 || slotIndex >= p.inventory.length) return false;

    const item = p.inventory[slotIndex];
    if (item === 'talisman') {
      this.sendToastTo(p.id, '镇魂护身符为被动道具：被主鬼抓捕时自动生效抵挡！', 'info');
      return false;
    }

    switch (item) {
      case 'flash_bulb': {
        p.inventory.splice(slotIndex, 1);
        const dirX = -Math.sin(p.yaw);
        const dirZ = -Math.cos(p.yaw);
        let hitAny = false;
        for (const target of this.players.values()) {
          if (target.role !== 'ghost' && target.status !== 'minion') continue;
          const d = distance3D(p.x, p.y, p.z, target.x, target.y, target.z);
          if (d > FLASH_RANGE) continue;
          const toX = target.x - p.x;
          const toZ = target.z - p.z;
          const norm = Math.hypot(toX, toZ) || 1;
          const dot = (toX / norm) * dirX + (toZ / norm) * dirZ;
          if (dot < 0.35 && d > 2.2) continue;
          if (
            !hasLineOfSight(
              p.x,
              p.y,
              p.z,
              target.x,
              target.y,
              target.z,
              this,
              this.map,
              p.crouching ? CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT,
              PLAYER_EYE_HEIGHT,
            )
          ) {
            continue;
          }

          hitAny = true;
          if (target.role === 'ghost') {
            target.stunnedTimer = Math.max(target.stunnedTimer, FLASH_BLIND_GHOST_DURATION);
            this.sendToastTo(target.id, '被强光手电脉冲致盲 3 秒！', 'danger');
          } else {
            target.stunnedTimer = Math.max(target.stunnedTimer, FLASH_STUN_MINION_DURATION);
            const pushed = moveWithCollision(
              target.x,
              target.y,
              target.z,
              (toX / norm) * 3.0,
              (toZ / norm) * 3.0,
              this,
              this.finalGateOpen,
              undefined,
              this.map,
            );
            target.x = pushed.x;
            target.y = pushed.y;
            target.z = pushed.z;
            this.sendToastTo(target.id, '被强光击退并僵直 4 秒！', 'danger');
          }
        }
        this.sendToastTo(p.id, hitAny ? '强光命中！趁现在快跑！' : '释放了强光脉冲，但未照中目标', hitAny ? 'info' : 'warn');
        return true;
      }

      case 'pistol': {
        return this.handleFirePistol(playerId, slotIndex, p.yaw, p.pitch);
      }

      case 'energy_drink': {
        p.inventory.splice(slotIndex, 1);
        p.stamina = STAMINA_MAX;
        p.staminaExhausted = false;
        p.staminaRegenDelay = 0;
        p.speedBoostTimer = Math.max(p.speedBoostTimer, DRINK_BOOST_DURATION);
        p.speedBoostMult = Math.max(p.speedBoostMult, DRINK_BOOST_MULT);
        this.sendToastTo(p.id, '饮用功能饮料：体力全满，6 秒疾跑加速！', 'info');
        return true;
      }

      case 'door_bolt': {
        const door = this.findNearestDoor(
          p.x,
          p.y,
          p.z,
          INTERACT_RANGE,
          (st, def) => st === 'closed' && !def.isCellDoor && !def.isBlastShutter,
        );
        if (!door) {
          this.sendToastTo(p.id, '请靠近一扇已关闭的普通房门再使用门栓加固', 'warn');
          return false;
        }
        p.inventory.splice(slotIndex, 1);
        const ds = this.doors.get(door.id);
        if (ds) {
          ds.state = 'bolted';
          ds.boltHp = DOOR_BOLT_HP;
        }
        this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'door', 12, true);
        this.sendToastTo(p.id, '已用宿管门栓加固房门！', 'info');
        return true;
      }

      case 'battery': {
        p.inventory.splice(slotIndex, 1);
        p.battery = Math.min(BATTERY_MAX, p.battery + BATTERY_RESTORE_AMOUNT);
        this.sendToastTo(p.id, `更换备用电池，当前电量 ${Math.round(p.battery)}%`, 'info');
        return true;
      }
    }
  }

  /**
   * AC-78 / AC-79 / WL-19:
   * One-time consumable pistol shot along the shooter's 3D sight ray (22m range, wall/closed-door LOS checked).
   * Always consumes the pistol and emits a loud gunshot pulse; hitting the Main Ghost or a Minion stuns & blinds
   * them for 10 seconds and strips Mimic disguise / Wraith invisibility.
   */
  handleFirePistol(playerId: string, slotIndex: number, aimYaw?: number, aimPitch?: number): boolean {
    const p = this.players.get(playerId);
    if (!p || this.ended || p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) return false;
    if (slotIndex < 0 || slotIndex >= p.inventory.length) return false;
    if (p.inventory[slotIndex] !== 'pistol') return false;

    const yaw = typeof aimYaw === 'number' && Number.isFinite(aimYaw) ? aimYaw : p.yaw;
    const pitch =
      typeof aimPitch === 'number' && Number.isFinite(aimPitch)
        ? Math.max(-1.45, Math.min(1.45, aimPitch))
        : p.pitch;

    // One-time consumable: always consumed upon pulling the trigger
    p.inventory.splice(slotIndex, 1);
    this.emitSoundPulse(p.x, p.y, p.z, 'gunshot', PISTOL_SOUND_RADIUS, true);

    const cosP = Math.cos(pitch);
    const rayX = -Math.sin(yaw) * cosP;
    const rayY = Math.sin(pitch);
    const rayZ = -Math.cos(yaw) * cosP;
    const shooterEye = p.crouching ? CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
    const eyeY = p.y + shooterEye;

    let bestTarget: InternalPlayer | null = null;
    let bestDist = PISTOL_RANGE + 0.01;

    for (const target of this.players.values()) {
      if (target.role !== 'ghost' && target.status !== 'minion') continue;
      // Check torso (1.15m) and head (1.6m) reference points and use the tighter alignment
      let bestDot = -1;
      let targetDist = Infinity;
      for (const hOff of [1.15, 1.55]) {
        const dx = target.x - p.x;
        const dy = target.y + hOff - eyeY;
        const dz = target.z - p.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > PISTOL_RANGE) continue;
        const dot = dist < 1e-4 ? 1 : (dx * rayX + dy * rayY + dz * rayZ) / dist;
        if (dot > bestDot) {
          bestDot = dot;
          targetDist = dist;
        }
      }
      if (targetDist > PISTOL_RANGE || targetDist >= bestDist) continue;

      const tolDeg = targetDist <= PISTOL_CLOSE_RANGE ? PISTOL_CLOSE_TOLERANCE_DEG : PISTOL_AIM_TOLERANCE_DEG;
      const minCos = Math.cos((tolDeg * Math.PI) / 180);
      if (bestDot < minCos) continue;

      if (
        !hasLineOfSight(
          p.x,
          p.y,
          p.z,
          target.x,
          target.y,
          target.z,
          this,
          this.map,
          shooterEye,
          1.35,
        )
      ) {
        continue;
      }

      bestDist = targetDist;
      bestTarget = target;
    }

    if (bestTarget) {
      bestTarget.stunnedTimer = Math.max(bestTarget.stunnedTimer, PISTOL_STUN_DURATION);
      bestTarget.blindChargeTimer = 0;
      if (bestTarget.role === 'ghost') {
        if (bestTarget.disguiseAsPlayerId) {
          this.revealMimic(bestTarget, false);
        }
        if (bestTarget.invisible) {
          bestTarget.invisible = false;
          bestTarget.invisibleTimer = 0;
          bestTarget.postRevealDelay = 1.0;
        }
        this.sendToastTo(bestTarget.id, `你被一次性手枪击中，僵直致盲 ${PISTOL_STUN_DURATION} 秒！`, 'danger');
        this.sendToastTo(p.id, `枪击命中主鬼！已令其僵直 ${PISTOL_STUN_DURATION} 秒，快跑！`, 'info');
      } else {
        this.sendToastTo(bestTarget.id, `你被一次性手枪击中，僵直致盲 ${PISTOL_STUN_DURATION} 秒！`, 'danger');
        this.sendToastTo(p.id, `枪击命中伥鬼！已令其僵直 ${PISTOL_STUN_DURATION} 秒！`, 'info');
      }
      this.callbacks.onPistolFeedback?.(p.id, true);
    } else {
      this.sendToastTo(p.id, '手枪开火未命中！枪声已惊动厉鬼，快转移！', 'warn');
      this.callbacks.onPistolFeedback?.(p.id, false);
    }

    return true;
  }

  handleGhostSkill(playerId: string, skillIndex: 1 | 2): boolean {
    const p = this.players.get(playerId);
    if (!p || this.ended) return false;
    return executeGhostSkill(this, p, skillIndex);
  }

  revealMimic(ghost: InternalPlayer, triggerNearbyScare: boolean): void {
    if (!ghost.disguiseAsPlayerId) return;
    ghost.disguiseAsPlayerId = null;
    ghost.disguiseTimer = 0;
    if (triggerNearbyScare) {
      for (const s of this.players.values()) {
        if (s.role === 'survivor' && s.status === 'alive') {
          if (distance3D(ghost.x, ghost.y, ghost.z, s.x, s.y, s.z) <= 6.5) {
            this.callbacks.onJumpscare(s.id, {
              style: 'mimic_reveal',
              reason: 'mimic_reveal',
              durationMs: 900,
            });
          }
        }
      }
    }
  }

  handleGhostAttack(playerId: string): boolean {
    const attacker = this.players.get(playerId);
    if (!attacker || this.ended) return false;
    if (attacker.stunnedTimer > 0 || attacker.attackCd > 0) return false;

    const isMainGhost = attacker.role === 'ghost';
    const isMinion = attacker.status === 'minion';
    if (!isMainGhost && !isMinion) return false;

    if (isMainGhost) {
      if (attacker.invisible || attacker.postRevealDelay > 0) {
        this.sendToastTo(attacker.id, '隐匿灵体或现形硬直期间无法抓人！', 'warn');
        return false;
      }
      if (attacker.disguiseAsPlayerId) {
        this.revealMimic(attacker, true);
      }
    }

    // 1. Check nearby closed/bolted non-cell door (including B1 blast shutters!) to open or bash
    const door = this.findNearestDoor(
      attacker.x,
      attacker.y,
      attacker.z,
      2.2,
      (st, def) => !def.isCellDoor && (st === 'closed' || st === 'bolted'),
    );
    if (door) {
      const ds = this.doors.get(door.id);
      if (ds) {
        attacker.attackCd = 1.1;
        if (ds.state === 'closed') {
          ds.state = 'open';
          this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'door', 16, false);
        } else if (ds.state === 'bolted') {
          ds.boltHp = Math.max(0, ds.boltHp - 1);
          this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'break_door', 24, false);
          if (ds.boltHp <= 0) {
            ds.state = 'broken';
            this.broadcastToast(
              door.isBlastShutter ? 'B1 防爆卷帘铁闸被厉鬼暴力撕碎了！' : '一扇加固房门被厉鬼砸碎了！',
              'warn',
            );
          }
        }
        return true;
      }
    }

    // 2. Check hiding spot search (main ghost can yank hiding survivors out)
    if (isMainGhost) {
      for (const spot of this.map.hidingSpots) {
        if (distance3D(attacker.x, attacker.y, attacker.z, spot.x, spot.y, spot.z) <= 2.1) {
          const hider = [...this.players.values()].find((p) => p.hidingSpotId === spot.id && p.status === 'alive');
          if (hider) {
            hider.hidingSpotId = null;
            hider.x = spot.exitX;
            hider.z = spot.exitZ;
            attacker.attackCd = 1.6;
            this.catchSurvivor(attacker, hider);
            return true;
          }
        }
      }
    }

    // 3. Find nearest alive non-hiding survivor in range
    const range = isMainGhost ? CATCH_RANGE : MINION_ATTACK_RANGE;
    let target: InternalPlayer | null = null;
    let bestD = range;
    for (const p of this.players.values()) {
      if (p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) continue;
      const d = distance3D(attacker.x, attacker.y, attacker.z, p.x, p.y, p.z);
      if (d <= bestD) {
        bestD = d;
        target = p;
      }
    }

    if (!target) {
      attacker.attackCd = 0.6;
      return false;
    }

    if (isMainGhost) {
      attacker.attackCd = 1.6;
      this.catchSurvivor(attacker, target);
      return true;
    } else {
      attacker.attackCd = MINION_ATTACK_COOLDOWN;
      target.slowedTimer = Math.max(target.slowedTimer, MINION_SLOW_DURATION);
      target.markedForGhostTimer = Math.max(target.markedForGhostTimer, MINION_MARK_DURATION);
      this.callbacks.onJumpscare(target.id, {
        style: 'minion',
        reason: 'minion_hit',
        durationMs: 650,
      });
      this.sendToastTo(target.id, `你被伥鬼【${attacker.nickname}】纠缠减速，位置已暴露给主鬼 5 秒！`, 'danger');
      this.sendToastTo(attacker.id, `成功纠缠【${target.nickname}】，已向主鬼报点 5 秒！`, 'info');
      return true;
    }
  }

  private catchSurvivor(ghost: InternalPlayer, victim: InternalPlayer): void {
    const talismanIdx = victim.inventory.indexOf('talisman');
    if (talismanIdx !== -1) {
      victim.inventory.splice(talismanIdx, 1);
      victim.speedBoostTimer = Math.max(victim.speedBoostTimer, TALISMAN_ESCAPE_DURATION);
      victim.speedBoostMult = Math.max(victim.speedBoostMult, TALISMAN_ESCAPE_MULT);
      ghost.stunnedTimer = Math.max(ghost.stunnedTimer, TALISMAN_GHOST_STUN);
      this.sendToastTo(victim.id, '镇魂护身符碎裂，替你挡下一劫！趁加速快逃！', 'info');
      this.sendToastTo(ghost.id, '目标的镇魂护身符抵挡了你的抓捕！', 'warn');
      return;
    }

    const scareReason = ghost.ghostType === 'blind' && ghost.blindChargeTimer > 0 ? 'blind_charge' : 'caught';
    this.callbacks.onJumpscare(victim.id, {
      style: 'entity',
      reason: scareReason,
      durationMs: 900,
    });

    victim.channelKind = null;
    victim.channelTargetId = null;
    victim.channelProgress = 0;
    victim.mapBoardTimer = 0;
    victim.sprinting = false;

    if (!victim.hasBeenTrapped) {
      // Pick the NEAREST detention cell to the victim (1 cell on classic, 3 distributed cells on campus!)
      let chosenCell = this.map.detentionCells[0];
      let bestDist = Infinity;
      for (const cell of this.map.detentionCells) {
        const d = distance3D(victim.x, victim.y, victim.z, cell.trapPoint.x, cell.trapPoint.y, cell.trapPoint.z);
        if (d < bestDist) {
          bestDist = d;
          chosenCell = cell;
        }
      }

      victim.status = 'trapped';
      victim.trappedCellId = chosenCell.id;
      victim.trappedTimer = this.map.trappedBleedSec;
      victim.x = chosenCell.trapPoint.x;
      victim.y = chosenCell.trapPoint.y;
      victim.z = chosenCell.trapPoint.z;
      victim.flashlightOn = false;
      const cellDoor = this.doors.get(chosenCell.doorId);
      if (cellDoor) {
        cellDoor.state = 'closed';
        cellDoor.boltHp = 0;
      }
      this.broadcastToast(
        `【${victim.nickname}】被厉鬼拖入【${chosenCell.name}】！快去营救（${this.map.trappedBleedSec}秒）！`,
        'danger',
      );
    } else {
      this.convertToMinion(victim);
    }

    this.checkMatchEnd();
  }

  private convertToMinion(player: InternalPlayer): void {
    player.status = 'minion';
    player.trappedTimer = 0;
    player.trappedCellId = null;
    player.hasFuse = false;
    player.inventory = [];
    player.flashlightOn = false;
    player.hidingSpotId = null;
    player.mapBoardTimer = 0;
    player.attackCd = 2.0;

    let bestSpawn = this.map.minionSpawns[0];
    let bestMinDist = -1;
    const aliveSurvivors = [...this.players.values()].filter((p) => p.role === 'survivor' && p.status === 'alive');
    for (const sp of this.map.minionSpawns) {
      let minD = 999;
      for (const s of aliveSurvivors) {
        minD = Math.min(minD, distance3D(sp.x, sp.y, sp.z, s.x, s.y, s.z));
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        bestSpawn = sp;
      }
    }
    player.x = bestSpawn.x;
    player.y = bestSpawn.y;
    player.z = bestSpawn.z;

    this.broadcastToast(`【${player.nickname}】已彻底阵亡，倒戈化作“伥鬼”反杀舍友！`, 'danger');
    this.sendToastTo(player.id, '你已化作伥鬼！快去纠缠减速幸存舍友并为主鬼报点（注意躲避强光手电）！', 'danger');
  }

  private describeLocation(pk: WorldPickupSnapshot): string {
    const room = getRoomAt(pk.x, pk.y, pk.z, this.map);
    const floorText = getFloorLabel(pk.y);
    if (this.map.isOutdoorCampus && room) {
      const zoneLabel = ZONE_GROUP_LABELS[room.zoneGroup] ?? room.name;
      return `${floorText}·${zoneLabel}`;
    }
    const sideText = pk.x >= 0 ? '东侧' : '西侧';
    return `${floorText}${sideText}`;
  }

  private refreshClueHint(): void {
    const hints: string[] = [];
    const keyPk = this.pickups.get('pickup_key');
    const passPk = this.pickups.get('pickup_password');
    if (keyPk && !keyPk.taken) {
      hints.push(`大门钥匙位于 ${this.describeLocation(keyPk)}`);
    }
    if (passPk && !passPk.taken) {
      hints.push(`门禁密码位于 ${this.describeLocation(passPk)}`);
    }
    const exitHint =
      this.map.exitGates.length > 1
        ? '钥匙与密码已集齐，快前往【正南主校门】或【东北后山铁栅门】开启双门撤离！'
        : '钥匙与密码已集齐，快前往 1F 大铁门开启撤离！';
    this.clueHint = hints.length > 0 ? hints.join('；') : exitHint;
  }

  private startFinalEscape(triggerGate?: ExitGateDef): void {
    if (this.phase === 'FINAL_ESCAPE') return;
    this.phase = 'FINAL_ESCAPE';
    this.finalGateTimer = FINAL_GATE_DURATION;
    this.finalGateOpen = false;
    const cp = triggerGate?.controlPoint ?? this.map.exitGates[0].controlPoint;
    this.emitSoundPulse(cp.x, cp.y, cp.z, 'gate', 48, true);
    if (this.map.exitGates.length > 1) {
      this.broadcastToast(
        '终局警报拉响！正南主校门与东北后山铁栅门 30 秒后同步开启，厉鬼进入狂暴状态！',
        'danger',
      );
    } else {
      this.broadcastToast('终局警报拉响！1F 卷帘铁门 30 秒后升起，厉鬼进入狂暴状态！', 'danger');
    }
  }

  step(dt: number): void {
    if (this.ended) return;
    this.tickCount++;
    this.elapsedSec += dt;
    this.remainingSec = Math.max(0, this.remainingSec - dt);

    if (this.wardenBlackoutSec > 0) {
      this.wardenBlackoutSec = Math.max(0, this.wardenBlackoutSec - dt);
    }
    this.updateHorrorEvents(dt);
    this.updateDecoys(dt);

    for (let i = this.soundPulses.length - 1; i >= 0; i--) {
      this.soundPulses[i].ttl -= dt;
      if (this.soundPulses[i].ttl <= 0) {
        this.soundPulses.splice(i, 1);
      }
    }

    if (this.phase === 'FINAL_ESCAPE' && !this.finalGateOpen) {
      this.finalGateTimer = Math.max(0, this.finalGateTimer - dt);
      if (this.finalGateTimer <= 0) {
        this.finalGateOpen = true;
        this.broadcastToast(
          this.map.exitGates.length > 1
            ? '正南主校门与东北后山铁栅门已双双开启！立刻冲出任意大门撤离！'
            : '1F 大铁门已完全升起！立刻冲出宿舍楼撤离！',
          'info',
        );
      }
    }

    for (const p of this.players.values()) {
      this.updatePlayer(p, dt);
    }

    this.checkMatchEnd();
  }

  private updateHorrorEvents(dt: number): void {
    if (this.activeHorrorEvent) {
      this.activeHorrorEvent.remainingSec -= dt;
      if (this.activeHorrorEvent.remainingSec <= 0) {
        this.activeHorrorEvent = null;
      }
      return;
    }

    this.nextHorrorEventIn -= dt;
    if (this.nextHorrorEventIn <= 0) {
      const cfg = DURATION_PRESETS[this.preset];
      this.nextHorrorEventIn = this.rng.range(cfg.eventMinIntervalSec, cfg.eventMaxIntervalSec);
      const eventTypes: HorrorEventType[] = ['BLACKOUT', 'BROADCAST', 'FLICKER'];
      const chosen = this.rng.pick(eventTypes);
      if (chosen === 'BLACKOUT') {
        this.activeHorrorEvent = { type: 'BLACKOUT', remainingSec: 15, message: '突发灵异：午夜全校跳闸熄灯（15秒）！' };
      } else if (chosen === 'BROADCAST') {
        this.activeHorrorEvent = {
          type: 'BROADCAST',
          remainingSec: 12,
          message: '深夜校园广播：“所有未归寝同学……请立刻回到 404……”',
        };
      } else {
        this.activeHorrorEvent = { type: 'FLICKER', remainingSec: 10, message: '突发灵异：旧路灯与走廊荧光灯剧烈闪烁！' };
      }
      this.broadcastToast(this.activeHorrorEvent.message, 'warn');
    }
  }

  private updateDecoys(dt: number): void {
    for (let i = this.decoyEmitters.length - 1; i >= 0; i--) {
      const d = this.decoyEmitters[i];
      d.remainingSec -= dt;
      d.nextPulseIn -= dt;
      if (d.nextPulseIn <= 0) {
        d.nextPulseIn = 1.2;
        this.emitSoundPulse(d.x, d.y, d.z, 'decoy', 20, false);
      }
      if (d.remainingSec <= 0) this.decoyEmitters.splice(i, 1);
    }
  }

  private updatePlayer(p: InternalPlayer, dt: number): void {
    p.skill1Cd = Math.max(0, p.skill1Cd - dt);
    p.skill2Cd = Math.max(0, p.skill2Cd - dt);
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.spectralWarpCd = Math.max(0, p.spectralWarpCd - dt);
    p.mapBoardTimer = Math.max(0, p.mapBoardTimer - dt);
    p.stunnedTimer = Math.max(0, p.stunnedTimer - dt);
    p.slowedTimer = Math.max(0, p.slowedTimer - dt);
    p.markedForGhostTimer = Math.max(0, p.markedForGhostTimer - dt);
    p.postRevealDelay = Math.max(0, p.postRevealDelay - dt);
    p.echoScanTimer = Math.max(0, p.echoScanTimer - dt);
    p.blindChargeTimer = Math.max(0, p.blindChargeTimer - dt);

    if (p.speedBoostTimer > 0) {
      p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
      if (p.speedBoostTimer <= 0) p.speedBoostMult = 1;
    }
    if (p.invisible && p.invisibleTimer > 0) {
      p.invisibleTimer -= dt;
      if (p.invisibleTimer <= 0) {
        p.invisible = false;
        p.postRevealDelay = 1.0;
      }
    }
    if (p.disguiseAsPlayerId && p.disguiseTimer > 0) {
      p.disguiseTimer -= dt;
      if (p.disguiseTimer <= 0) {
        this.revealMimic(p, false);
      }
    }

    if (p.isAi && p.role === 'ghost') {
      this.aiController.update(this, p, dt);
      return;
    }

    if (p.status === 'trapped') {
      p.trappedTimer = Math.max(0, p.trappedTimer - dt);
      if (p.trappedTimer <= 0) {
        this.convertToMinion(p);
      }
      return;
    }

    if (p.status === 'escaped' || p.hidingSpotId) {
      p.sprinting = false;
      if (p.staminaRegenDelay > 0) {
        p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);
      } else {
        p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN_PER_SEC * dt);
        if (p.staminaExhausted && p.stamina >= STAMINA_EXHAUST_RECOVER_THRESHOLD) {
          p.staminaExhausted = false;
        }
      }
      return;
    }

    if (p.role === 'survivor' && p.status === 'alive' && p.flashlightOn) {
      p.battery = Math.max(0, p.battery - BATTERY_DRAIN_PER_SEC * dt);
      if (p.battery <= 0) {
        p.flashlightOn = false;
        this.sendToastTo(p.id, '手电筒电量耗尽！', 'warn');
      }
    }

    if (p.stunnedTimer > 0) {
      p.sprinting = false;
      return;
    }

    const forward = p.input.moveForward;
    const right = p.input.moveRight;
    const mag = Math.hypot(forward, right);
    const moving = mag > 0.05;

    // AC-40 / AC-41: Strict unified speeds (walk 4.0 m/s, sprint 6.0 m/s, crouch 2.2 m/s, ghost 4.75 m/s)
    // and exhaustion hysteresis (0 -> locked until 25% after 0.8s delay) eliminating stamina twitching.
    let baseSpeed: number;
    if (p.role === 'ghost') {
      const def = GHOST_DEFS[p.ghostType];
      baseSpeed = GHOST_BASE_SPEED * def.baseSpeedMult;
      if (this.phase === 'FINAL_ESCAPE') baseSpeed *= GHOST_FINAL_RAGE_MULT;
      p.crouching = false;
      p.sprinting = false;
    } else if (p.status === 'minion') {
      baseSpeed = MINION_BASE_SPEED;
      p.crouching = false;
      p.sprinting = false;
    } else {
      p.crouching = p.input.crouch;
      const canSprint = !p.staminaExhausted && p.input.sprint && moving && !p.crouching && p.stamina > 0;
      p.sprinting = canSprint;
      if (canSprint) {
        baseSpeed = SURVIVOR_SPRINT_SPEED;
        p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN_PER_SEC * dt);
        p.staminaRegenDelay = STAMINA_REGEN_DELAY_SEC;
        if (p.stamina <= 1e-4) {
          p.stamina = 0;
          p.staminaExhausted = true;
        }
      } else {
        baseSpeed = p.crouching ? SURVIVOR_CROUCH_SPEED : SURVIVOR_WALK_SPEED;
        if (p.staminaRegenDelay > 1e-6) {
          p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);
          if (p.staminaRegenDelay <= 1e-6) p.staminaRegenDelay = 0;
        } else {
          p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN_PER_SEC * dt);
          if (p.staminaExhausted && p.stamina >= STAMINA_EXHAUST_RECOVER_THRESHOLD - 1e-4) {
            p.staminaExhausted = false;
          }
        }
      }
    }

    if (p.speedBoostTimer > 0) baseSpeed *= p.speedBoostMult;
    if (p.slowedTimer > 0) baseSpeed *= MINION_SLOW_MULT;

    if (moving) {
      // Walking away from a map board dismisses the 5s blueprint overlay naturally
      if (p.mapBoardTimer > 0) {
        p.mapBoardTimer = 0;
      }
      const nf = forward / mag;
      const nr = right / mag;
      const worldX = -Math.sin(p.yaw) * nf + Math.cos(p.yaw) * nr;
      const worldZ = -Math.cos(p.yaw) * nf - Math.sin(p.yaw) * nr;
      const moved = moveWithCollision(
        p.x,
        p.y,
        p.z,
        worldX * baseSpeed * dt,
        worldZ * baseSpeed * dt,
        this,
        this.finalGateOpen,
        undefined,
        this.map,
      );
      const stepDist = Math.hypot(moved.x - p.x, moved.z - p.z);
      p.x = moved.x;
      p.y = moved.y;
      p.z = moved.z;

      if (!p.crouching) {
        p.footstepAccum += stepDist;
        const stepThreshold = p.sprinting ? 1.7 : 2.5;
        if (p.footstepAccum >= stepThreshold) {
          p.footstepAccum = 0;
          const isSurvivorNoise = p.role === 'survivor' && p.status === 'alive';
          this.emitSoundPulse(
            p.x,
            p.y,
            p.z,
            'footstep',
            p.sprinting ? 16 : 9,
            isSurvivorNoise && (p.sprinting || this.ghostType === 'blind'),
          );
        }
      }
    }

    this.updateChanneling(p, dt);

    // Check ALL escape zones (1 gate on classic, 2 linked gates on abandoned_campus!)
    if (p.role === 'survivor' && p.status === 'alive' && this.finalGateOpen) {
      for (const gate of this.map.exitGates) {
        const ez = gate.escapeZone;
        if (
          p.y >= ez.yMin &&
          p.y <= ez.yMax &&
          p.x >= ez.minX &&
          p.x <= ez.maxX &&
          p.z >= ez.minZ &&
          p.z <= ez.maxZ
        ) {
          p.status = 'escaped';
          this.broadcastToast(`【${p.nickname}】成功冲出【${gate.name}】，安全逃生！`, 'info');
          break;
        }
      }
    }
  }

  private updateChanneling(p: InternalPlayer, dt: number): void {
    if (!p.channelKind || !p.channelTargetId) return;

    if (p.channelKind === 'fuse') {
      const panel = this.fusePanels.get(p.channelTargetId);
      if (
        !panel ||
        panel.repaired ||
        !p.hasFuse ||
        distance3D(p.x, p.y, p.z, panel.x, panel.y, panel.z) > INTERACT_RANGE + 0.6
      ) {
        p.channelKind = null;
        p.channelTargetId = null;
        p.channelProgress = 0;
        return;
      }
      p.channelProgress += dt / FUSE_REPAIR_DURATION;
      if (this.tickCount % 40 === 0) {
        this.emitSoundPulse(panel.x, panel.y, panel.z, 'fuse', 26, true);
      }
      if (p.channelProgress >= 1) {
        panel.repaired = true;
        p.hasFuse = false;
        p.channelKind = null;
        p.channelTargetId = null;
        p.channelProgress = 0;
        this.powerPanelsRepaired++;
        this.emitSoundPulse(panel.x, panel.y, panel.z, 'fuse', 32, true);
        const roomName = getRoomAt(panel.x, panel.y, panel.z, this.map)?.name ?? '走廊';
        this.broadcastToast(
          `配电闸修复成功（${this.powerPanelsRepaired}/${this.powerPanelsRequired}）— ${roomName}`,
          'info',
        );
        if (this.powerPanelsRepaired >= this.powerPanelsRequired && this.phase === 'POWER_OUT') {
          this.phase = 'KEY_HUNT';
          this.lightsOn = true;
          this.refreshClueHint();
          this.broadcastToast(
            this.map.isOutdoorCampus
              ? '全校恢复微弱应急供电！中庭公告栏与宿管室终端已更新线索，快搜寻大门钥匙与门禁密码！'
              : '全楼恢复微弱应急供电！宿管室终端已激活，快搜寻大门钥匙与门禁密码！',
            'info',
          );
        }
      }
    } else if (p.channelKind === 'rescue') {
      const trapped = this.players.get(p.channelTargetId);
      const cell =
        this.map.detentionCells.find((c) => c.id === trapped?.trappedCellId) ?? this.map.detentionCells[0];
      const cellDoor = this.map.doors.find((d) => d.id === cell.doorId);
      if (
        !trapped ||
        trapped.status !== 'trapped' ||
        !cellDoor ||
        distance3D(p.x, p.y, p.z, cellDoor.x, cellDoor.floor * FLOOR_HEIGHT, cellDoor.z) > INTERACT_RANGE + 0.8
      ) {
        p.channelKind = null;
        p.channelTargetId = null;
        p.channelProgress = 0;
        return;
      }
      p.channelProgress += dt / RESCUE_DURATION;
      if (p.channelProgress >= 1) {
        trapped.status = 'alive';
        trapped.hasBeenTrapped = true;
        trapped.trappedTimer = 0;
        trapped.trappedCellId = null;
        trapped.x = cell.rescueExit.x;
        trapped.y = cell.rescueExit.y;
        trapped.z = cell.rescueExit.z;
        trapped.speedBoostTimer = 3.0;
        trapped.speedBoostMult = 1.25;
        const ds = this.doors.get(cellDoor.id);
        if (ds) ds.state = 'open';
        p.channelKind = null;
        p.channelTargetId = null;
        p.channelProgress = 0;
        this.emitSoundPulse(cellDoor.x, cellDoor.floor * FLOOR_HEIGHT, cellDoor.z, 'rescue', 24, true);
        this.broadcastToast(`【${p.nickname}】成功救出【${trapped.nickname}】！（注意：再次被抓将直接化作伥鬼）`, 'info');
      }
    }
  }

  private checkMatchEnd(): void {
    if (this.ended) return;
    const survivors = [...this.players.values()].filter((p) => p.role === 'survivor');
    const escapedCount = survivors.filter((p) => p.status === 'escaped').length;
    const activeSurvivors = survivors.filter((p) => p.status === 'alive' || p.status === 'trapped').length;

    let winner: 'survivors' | 'ghost' | null = null;
    let reason = '';

    if (activeSurvivors === 0) {
      if (escapedCount > 0) {
        winner = 'survivors';
        reason = `${escapedCount}/${survivors.length} 名舍友冲出大铁门成功逃生！`;
      } else {
        winner = 'ghost';
        reason = '所有舍友均已阵亡并化作伥鬼，校园归于死寂……';
      }
    } else if (this.remainingSec <= 0) {
      if (escapedCount > 0) {
        winner = 'survivors';
        reason = `黎明已至，${escapedCount}/${survivors.length} 名舍友成功逃出封锁！`;
      } else {
        winner = 'ghost';
        reason = '对局超时，无人生还逃离封锁！';
      }
    }

    if (winner) {
      this.ended = true;
      this.phase = 'ENDED';
      const summary: MatchSummaryPayload = {
        winner,
        reason,
        revealedGhostType: this.ghostType,
        revealedGhostName: GHOST_DEFS[this.ghostType].name,
        durationSec: Math.round(this.elapsedSec),
        escapedCount,
        totalSurvivors: survivors.length,
        players: [...this.players.values()].map((p) => ({
          id: p.id,
          nickname: p.nickname,
          role: p.role,
          finalStatus: p.status,
          isAi: p.isAi,
        })),
      };
      this.callbacks.onGameOver(summary);
    }
  }

  buildSnapshotForPlayer(receiverId: string): GameStateSnapshot {
    const receiver = this.players.get(receiverId);
    const mainGhost = [...this.players.values()].find((p) => p.role === 'ghost') ?? null;

    let myVhsInterference = 0;
    let myHeartbeatIntensity = 0;
    const myRadarMarks: GameStateSnapshot['myRadarMarks'] = [];

    if (receiver && receiver.role === 'survivor' && receiver.status === 'alive') {
      if (mainGhost) {
        const d = distance3D(receiver.x, receiver.y, receiver.z, mainGhost.x, mainGhost.y, mainGhost.z);
        const disguised = Boolean(mainGhost.disguiseAsPlayerId);
        if (!disguised) {
          const hbRange = this.map.isOutdoorCampus ? 20 : 16;
          myHeartbeatIntensity = Math.max(0, Math.min(1, 1 - d / hbRange));
          if (mainGhost.ghostType === 'wraith' && d < 14) {
            myVhsInterference = Math.max(0, Math.min(1, (1 - d / 14) * 1.15));
          } else if (d < 11) {
            myVhsInterference = Math.max(0, Math.min(0.65, (1 - d / 11) * 0.65));
          }
        }
      }
      for (const p of this.players.values()) {
        if (p.status === 'trapped') {
          myRadarMarks.push({ id: p.id, x: p.x, y: p.y, z: p.z, kind: 'trapped' });
        }
      }
      if (receiver.slowedTimer > 0) {
        myVhsInterference = Math.max(myVhsInterference, 0.72);
      }
    } else if (receiver && (receiver.role === 'ghost' || receiver.status === 'minion')) {
      const echoRange = this.map.isOutdoorCampus ? 26 : 18;
      for (const p of this.players.values()) {
        if (p.role === 'survivor' && p.status === 'alive') {
          if (p.markedForGhostTimer > 0) {
            myRadarMarks.push({ id: p.id, x: p.x, y: p.y, z: p.z, kind: 'marked' });
          } else if (
            receiver.role === 'ghost' &&
            receiver.ghostType === 'blind' &&
            receiver.echoScanTimer > 0 &&
            !p.crouching &&
            !p.hidingSpotId &&
            distance3D(receiver.x, receiver.y, receiver.z, p.x, p.y, p.z) <= echoRange
          ) {
            myRadarMarks.push({ id: `echo_${p.id}`, x: p.x, y: p.y, z: p.z, kind: 'sound' });
          }
        }
      }
      for (const sp of this.soundPulses) {
        if (!sp.visibleToGhost) continue;
        if (receiver.role === 'ghost' && receiver.ghostType === 'blind') {
          myRadarMarks.push({ id: sp.id, x: sp.x, y: sp.y, z: sp.z, kind: 'sound' });
        } else if (sp.kind !== 'footstep' || this.map.isOutdoorCampus) {
          myRadarMarks.push({ id: sp.id, x: sp.x, y: sp.y, z: sp.z, kind: 'sound' });
        }
      }
    }

    const blackoutActive = this.wardenBlackoutSec > 0 || this.activeHorrorEvent?.type === 'BLACKOUT';
    const effectiveLightsOn = this.lightsOn && !blackoutActive;

    const VISUAL_SIGHT_RANGE = 34;

    const playersSnapshot: PublicPlayerSnapshot[] = [...this.players.values()].map((p) => {
      const isSelf = p.id === receiverId;
      let visualArchetype: PublicPlayerSnapshot['visualArchetype'];
      if (p.role === 'survivor') {
        visualArchetype = p.status === 'minion' ? 'minion' : 'survivor';
      } else if (isSelf || receiver?.role === 'ghost' || receiver?.status === 'minion') {
        visualArchetype = p.disguiseAsPlayerId ? 'survivor' : p.ghostType;
      } else if (p.disguiseAsPlayerId) {
        // Disguised Mimic looks 100% like a survivor even in protocol payload!
        visualArchetype = 'survivor';
      } else if (p.invisible) {
        // Invisible Wraith leaks zero visual archetype
        visualArchetype = undefined;
      } else if (receiver && distance3D(receiver.x, receiver.y, receiver.z, p.x, p.y, p.z) <= VISUAL_SIGHT_RANGE) {
        // AC-61: Only reveal the 3D visual model once the undisguised ghost enters sight range!
        visualArchetype = p.ghostType;
      } else {
        visualArchetype = undefined;
      }

      const snap: PublicPlayerSnapshot = {
        id: p.id,
        nickname: p.nickname,
        role: p.role,
        status: p.status,
        connected: p.connected,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        yaw: Number(p.yaw.toFixed(3)),
        pitch: Number(p.pitch.toFixed(3)),
        crouching: p.crouching,
        sprinting: p.sprinting,
        flashlightOn: p.flashlightOn,
        hidingSpotId: p.hidingSpotId,
        hasFuse: p.hasFuse,
        trappedTimer: Number(p.trappedTimer.toFixed(1)),
        hasBeenTrapped: p.hasBeenTrapped,
        invisible: p.invisible,
        disguiseAsPlayerId: p.disguiseAsPlayerId,
        visualArchetype,
        stunnedTimer: Number(p.stunnedTimer.toFixed(2)),
        slowedTimer: Number(p.slowedTimer.toFixed(2)),
        markedForGhostTimer: Number(p.markedForGhostTimer.toFixed(2)),
      };
      if (isSelf) {
        snap.stamina = Number(p.stamina.toFixed(1));
        snap.staminaExhausted = p.staminaExhausted;
        snap.battery = Number(p.battery.toFixed(1));
        snap.inventory = [...p.inventory];
        snap.interactProgress = Number(p.channelProgress.toFixed(2));
        snap.interactLabel =
          p.channelKind === 'fuse' ? '正在拉闸通电...' : p.channelKind === 'rescue' ? '正在撬锁救人...' : undefined;
        snap.attackCd = Number(p.attackCd.toFixed(2));
        snap.mapBoardTimer = Number(p.mapBoardTimer.toFixed(2));
        // STRICT AC-08 / WL-03: ghostType is ONLY sent to the ghost player themselves!
        if (p.role === 'ghost') {
          snap.ghostType = p.ghostType;
          snap.skill1Cd = Number(p.skill1Cd.toFixed(2));
          snap.skill2Cd = Number(p.skill2Cd.toFixed(2));
          snap.spectralWarpCd = Number(p.spectralWarpCd.toFixed(2));
          snap.wraithAnchorIndex = p.wraithAnchorIndex;
        }
      }
      return snap;
    });

    return {
      tick: this.tickCount,
      mapId: this.mapId,
      phase: this.phase,
      elapsedSec: Number(this.elapsedSec.toFixed(1)),
      remainingSec: Number(this.remainingSec.toFixed(1)),
      finalGateTimer: Number(this.finalGateTimer.toFixed(1)),
      finalGateOpen: this.finalGateOpen,
      powerPanelsRepaired: this.powerPanelsRepaired,
      powerPanelsRequired: this.powerPanelsRequired,
      hasGateKey: this.hasGateKey,
      hasGatePassword: this.hasGatePassword,
      clueHint: this.clueHint,
      lightsOn: effectiveLightsOn,
      blackoutActive,
      hostId: this.hostId,
      activeHorrorEvent: this.activeHorrorEvent ? { ...this.activeHorrorEvent } : null,
      players: playersSnapshot,
      doors: [...this.doors.values()],
      fusePanels: [...this.fusePanels.values()],
      pickups: [...this.pickups.values()].filter((pk) => !pk.taken),
      soundPulses: this.soundPulses.map((sp) => ({ ...sp })),
      myVhsInterference: Number(myVhsInterference.toFixed(2)),
      myHeartbeatIntensity: Number(myHeartbeatIntensity.toFixed(2)),
      myBlindTimer: Number((receiver?.stunnedTimer ?? 0).toFixed(2)),
      myRadarMarks,
    };
  }
}
