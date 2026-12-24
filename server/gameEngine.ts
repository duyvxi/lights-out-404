import {
  ALARM_ACTIVE_SEC,
  ALARM_DELAY_SEC,
  ALARM_THROW_DIST,
  BATTERY_DRAIN_PER_SEC,
  BATTERY_MAX,
  BATTERY_RESTORE_AMOUNT,
  CATCH_RANGE,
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
  MAX_INVENTORY_SLOTS,
  MINION_ATTACK_COOLDOWN,
  MINION_ATTACK_RANGE,
  MINION_BASE_SPEED,
  MINION_MARK_DURATION,
  MINION_SLOW_DURATION,
  MINION_SLOW_MULT,
  RESCUE_DURATION,
  STAMINA_DRAIN_PER_SEC,
  STAMINA_MAX,
  STAMINA_REGEN_PER_SEC,
  SURVIVOR_CROUCH_SPEED,
  SURVIVOR_SPRINT_SPEED,
  SURVIVOR_WALK_SPEED,
  TALISMAN_ESCAPE_DURATION,
  TALISMAN_ESCAPE_MULT,
  TALISMAN_GHOST_STUN,
  TRAPPED_BLEED_DURATION,
  type DurationPreset,
  type GhostType,
  type ItemType,
} from '../shared/constants.js';
import { getRoomAt, MAP_DATA, type DoorDef } from '../shared/mapData.js';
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
  battery: number;
  inventory: ItemType[];
  hasFuse: boolean;
  hidingSpotId: string | null;
  trappedTimer: number;
  hasBeenTrapped: boolean;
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

export interface ThrownAlarm {
  x: number;
  y: number;
  z: number;
  armTimer: number;
  activeTimer: number;
  nextPulseIn: number;
}

export interface EngineCallbacks {
  onToast(playerId: string | null, message: string, level: 'info' | 'warn' | 'danger'): void;
  onJumpscare(playerId: string, payload: JumpscarePayload): void;
  onGameOver(summary: MatchSummaryPayload): void;
}

export interface MatchParticipantInit {
  id: string;
  nickname: string;
  role: PlayerRole;
  isAi?: boolean;
  connected?: boolean;
}

const ITEM_POOL: ItemType[] = [
  'flash_bulb',
  'flash_bulb',
  'alarm_clock',
  'alarm_clock',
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

export class GameEngine implements DoorStateLookup {
  readonly seed: number;
  readonly rng: SeededRng;
  readonly preset: DurationPreset;
  readonly ghostType: GhostType;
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
  thrownAlarms: ThrownAlarm[] = [];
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
  ) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
    this.preset = preset;
    this.ghostType = ghostType;
    this.callbacks = callbacks;

    const presetCfg = DURATION_PRESETS[preset];
    this.remainingSec = presetCfg.matchLimitSec;
    this.nextHorrorEventIn = this.rng.range(presetCfg.eventMinIntervalSec * 0.7, presetCfg.eventMaxIntervalSec * 0.85);
    this.powerPanelsRequired = participants.length >= 4 ? 3 : 2;

    this.initDoors();
    this.initPanelsAndPickups();
    this.initPlayers(participants);
  }

  private initDoors(): void {
    const blockableDoors: DoorDef[] = [];
    for (const d of MAP_DATA.doors) {
      this.doors.set(d.id, { id: d.id, state: 'closed', boltHp: 0 });
      if (d.canInitialBlock && !d.isCellDoor) {
        blockableDoors.push(d);
      }
    }
    // Randomly bolt 2 non-critical dorm doors per match
    const chosenBlocked = this.rng.shuffle(blockableDoors).slice(0, 2);
    for (const d of chosenBlocked) {
      this.doors.set(d.id, { id: d.id, state: 'bolted', boltHp: DOOR_BOLT_HP });
    }
  }

  private initPanelsAndPickups(): void {
    // 1. Activate N random fuse panels out of 5 candidates
    const shuffledPanels = this.rng.shuffle(MAP_DATA.fusePanelSpots);
    const activeIds = new Set(shuffledPanels.slice(0, this.powerPanelsRequired).map((p) => p.id));
    for (const p of MAP_DATA.fusePanelSpots) {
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
    const fuseSpots = this.rng.shuffle(MAP_DATA.lootSpots.filter((s) => s.tier === 'fuse'));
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

    // 3. Spawn 1 Gate Key + 1 Gate Password on distinct rooms (prefer different floors)
    const keyFloor0 = this.rng.shuffle(MAP_DATA.lootSpots.filter((s) => s.tier === 'key' && s.floor === 0));
    const keyFloor1 = this.rng.shuffle(MAP_DATA.lootSpots.filter((s) => s.tier === 'key' && s.floor === 1));
    const swapFloors = this.rng.next() > 0.5;
    const keySpot = swapFloors ? keyFloor0[0] : keyFloor1[0];
    const passSpot = swapFloors ? keyFloor1[0] : keyFloor0[0];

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

    // 4. Spawn 14 dorm items across item candidate spots
    const itemSpots = this.rng.shuffle(MAP_DATA.lootSpots.filter((s) => s.tier === 'item'));
    const items = this.rng.shuffle(ITEM_POOL);
    for (let i = 0; i < Math.min(items.length, itemSpots.length); i++) {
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
    const survSpawns = this.rng.shuffle(MAP_DATA.survivorSpawns);
    const ghostSpawn = this.rng.pick(MAP_DATA.ghostSpawns);
    let survIdx = 0;

    for (const part of participants) {
      const isGhost = part.role === 'ghost';
      // F-05: Spawn AI ghost in open 2F central hallway so patrol never starts behind a closed door
      const sp = isGhost
        ? part.isAi
          ? MAP_DATA.ghostSpawns[1]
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
        battery: BATTERY_MAX,
        inventory: [],
        hasFuse: false,
        hidingSpotId: null,
        trappedTimer: 0,
        hasBeenTrapped: false,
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
    this.soundPulses.push({
      id: `sp_${++this.pulseIdCounter}`,
      x,
      y,
      z,
      kind,
      radius,
      ttl: kind === 'alarm' || kind === 'fuse' || kind === 'gate' ? 4.0 : 2.2,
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
    const floor: 0 | 1 = y >= FLOOR_HEIGHT * 0.5 ? 1 : 0;
    let best: DoorDef | null = null;
    let bestD = maxDist;
    for (const d of MAP_DATA.doors) {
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

    // Ghosts & Minions can open unlocked non-cell closed doors via interact (P2-02)
    if (p.role === 'ghost' || p.status === 'minion') {
      const door = this.findNearestDoor(p.x, p.y, p.z, INTERACT_RANGE, (st, def) => !def.isCellDoor && st === 'closed');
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

    // 1. If currently hiding, exit hiding spot
    if (p.hidingSpotId) {
      const spot = MAP_DATA.hidingSpots.find((h) => h.id === p.hidingSpotId);
      if (spot) {
        p.x = spot.exitX;
        p.y = spot.y;
        p.z = spot.exitZ;
      }
      p.hidingSpotId = null;
      return;
    }

    // 2. Check trapped teammate rescue near cell door (start channel)
    const trapped = [...this.players.values()].find((t) => t.status === 'trapped');
    if (trapped) {
      const cellDoor = MAP_DATA.doors.find((d) => d.isCellDoor);
      if (cellDoor && distance3D(p.x, p.y, p.z, cellDoor.x, 0, cellDoor.z) <= INTERACT_RANGE + 0.5) {
        p.channelKind = 'rescue';
        p.channelTargetId = trapped.id;
        p.channelProgress = 0;
        this.emitSoundPulse(cellDoor.x, 0, cellDoor.z, 'rescue', 18, true);
        this.sendToastTo(p.id, `正在撬锁营救【${trapped.nickname}】...保持原地 4 秒`, 'info');
        return;
      }
    }

    // 3. Check final exit gate activation in KEY_HUNT phase
    if (
      this.phase === 'KEY_HUNT' &&
      distance3D(p.x, p.y, p.z, MAP_DATA.exitGateControlPoint.x, 0, MAP_DATA.exitGateControlPoint.z) <= INTERACT_RANGE
    ) {
      if (this.hasGateKey && this.hasGatePassword) {
        this.startFinalEscape();
      } else {
        const missing = [
          !this.hasGateKey ? '宿管大门钥匙' : '',
          !this.hasGatePassword ? '门禁密码纸条' : '',
        ].filter(Boolean);
        this.sendToastTo(p.id, `大铁门未解锁，仍缺少：${missing.join('、')}`, 'warn');
      }
      return;
    }

    // 4. Check Warden Terminal clue inspection
    if (
      this.phase === 'KEY_HUNT' &&
      distance3D(p.x, p.y, p.z, MAP_DATA.wardenTerminalPoint.x, 0, MAP_DATA.wardenTerminalPoint.z) <= INTERACT_RANGE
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
            this.sendToastTo(p.id, '配电闸缺少保险丝，请先在寝室搜寻保险丝！', 'warn');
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
        return;
      }
      if (bestPickup.kind === 'key') {
        bestPickup.taken = true;
        this.hasGateKey = true;
        this.refreshClueHint();
        this.broadcastToast(`【${p.nickname}】找到了宿管大门钥匙（团队共享）！`, 'info');
        return;
      }
      if (bestPickup.kind === 'password') {
        bestPickup.taken = true;
        this.hasGatePassword = true;
        this.refreshClueHint();
        this.broadcastToast(`【${p.nickname}】破译了门禁密码纸条（团队共享）！`, 'info');
        return;
      }
      if (bestPickup.kind === 'item' && bestPickup.itemType) {
        if (p.inventory.length >= MAX_INVENTORY_SLOTS) {
          this.sendToastTo(p.id, `道具栏已满（最多 ${MAX_INVENTORY_SLOTS} 件），请先使用现有道具`, 'warn');
          return;
        }
        bestPickup.taken = true;
        p.inventory.push(bestPickup.itemType);
        this.sendToastTo(p.id, `获得道具【${ITEM_DEFS[bestPickup.itemType].name}】`, 'info');
        return;
      }
    }

    // 7. Check hiding spot entry (wardrobe / under_bed)
    for (const spot of MAP_DATA.hidingSpots) {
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
        return;
      }
    }

    // 8. Toggle nearby door (open / close; bolted doors can be unbolted by survivors from inside/nearby)
    const door = this.findNearestDoor(p.x, p.y, p.z, INTERACT_RANGE, (st, def) => !def.isCellDoor && st !== 'broken');
    if (door) {
      const ds = this.doors.get(door.id);
      if (ds) {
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
          if (!hasLineOfSight(p.x, p.y, p.z, target.x, target.y, target.z, this)) continue;

          hitAny = true;
          if (target.role === 'ghost') {
            target.stunnedTimer = Math.max(target.stunnedTimer, FLASH_BLIND_GHOST_DURATION);
            this.sendToastTo(target.id, '被强光手电脉冲致盲 3 秒！', 'danger');
          } else {
            target.stunnedTimer = Math.max(target.stunnedTimer, FLASH_STUN_MINION_DURATION);
            // Push minion back 3m away from survivor
            const pushed = moveWithCollision(
              target.x,
              target.y,
              target.z,
              (toX / norm) * 3.0,
              (toZ / norm) * 3.0,
              this,
              this.finalGateOpen,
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

      case 'alarm_clock': {
        p.inventory.splice(slotIndex, 1);
        const dirX = -Math.sin(p.yaw);
        const dirZ = -Math.cos(p.yaw);
        const landing = moveWithCollision(
          p.x,
          p.y,
          p.z,
          dirX * ALARM_THROW_DIST,
          dirZ * ALARM_THROW_DIST,
          this,
          this.finalGateOpen,
          0.25,
        );
        this.thrownAlarms.push({
          x: landing.x,
          y: landing.y,
          z: landing.z,
          armTimer: ALARM_DELAY_SEC,
          activeTimer: ALARM_ACTIVE_SEC,
          nextPulseIn: 0,
        });
        this.sendToastTo(p.id, '已扔出闹钟/摔炮，2 秒后响起引怪！', 'info');
        return true;
      }

      case 'energy_drink': {
        p.inventory.splice(slotIndex, 1);
        p.stamina = STAMINA_MAX;
        p.speedBoostTimer = Math.max(p.speedBoostTimer, DRINK_BOOST_DURATION);
        p.speedBoostMult = Math.max(p.speedBoostMult, DRINK_BOOST_MULT);
        this.sendToastTo(p.id, '饮用功能饮料：体力全满，6 秒疾跑加速！', 'info');
        return true;
      }

      case 'door_bolt': {
        const door = this.findNearestDoor(p.x, p.y, p.z, INTERACT_RANGE, (st, def) => st === 'closed' && !def.isCellDoor);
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

    // 1. Check nearby closed/bolted non-cell door to open or bash (P2-02)
    const door = this.findNearestDoor(
      attacker.x,
      attacker.y,
      attacker.z,
      2.0,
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
          this.emitSoundPulse(door.x, door.floor * FLOOR_HEIGHT, door.z, 'break_door', 22, false);
          if (ds.boltHp <= 0) {
            ds.state = 'broken';
            this.broadcastToast('一扇加固的寝室门被厉鬼砸碎了！', 'warn');
          }
        }
        return true;
      }
    }

    // 2. Check hiding spot search (main ghost can yank hiding survivors out)
    if (isMainGhost) {
      for (const spot of MAP_DATA.hidingSpots) {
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
      // Minion hit: NEVER kills, applies slow + terror + marks survivor for Main Ghost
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
    // Check passive Talisman protection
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

    if (!victim.hasBeenTrapped) {
      victim.status = 'trapped';
      victim.trappedTimer = TRAPPED_BLEED_DURATION;
      victim.x = MAP_DATA.cellTrapPoint.x;
      victim.y = MAP_DATA.cellTrapPoint.y;
      victim.z = MAP_DATA.cellTrapPoint.z;
      victim.flashlightOn = false;
      const cellDoor = this.doors.get('door_cell');
      if (cellDoor) {
        cellDoor.state = 'closed';
        cellDoor.boltHp = 0;
      }
      this.broadcastToast(`【${victim.nickname}】被厉鬼拖入 1F 禁闭小黑屋！快去营救（60秒）！`, 'danger');
    } else {
      this.convertToMinion(victim);
    }

    this.checkMatchEnd();
  }

  private convertToMinion(player: InternalPlayer): void {
    player.status = 'minion';
    player.trappedTimer = 0;
    player.hasFuse = false;
    player.inventory = [];
    player.flashlightOn = false;
    player.hidingSpotId = null;
    player.attackCd = 2.0;

    // Pick minion spawn farthest from alive survivors
    let bestSpawn = MAP_DATA.minionSpawns[0];
    let bestMinDist = -1;
    const aliveSurvivors = [...this.players.values()].filter((p) => p.role === 'survivor' && p.status === 'alive');
    for (const sp of MAP_DATA.minionSpawns) {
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

  private refreshClueHint(): void {
    const hints: string[] = [];
    const keyPk = this.pickups.get('pickup_key');
    const passPk = this.pickups.get('pickup_password');
    if (keyPk && !keyPk.taken) {
      const floorText = keyPk.y >= FLOOR_HEIGHT * 0.5 ? '二楼' : '一楼';
      const sideText = keyPk.x >= 0 ? '东侧' : '西侧';
      hints.push(`大门钥匙位于${floorText}${sideText}`);
    }
    if (passPk && !passPk.taken) {
      const floorText = passPk.y >= FLOOR_HEIGHT * 0.5 ? '二楼' : '一楼';
      const sideText = passPk.x >= 0 ? '东侧' : '西侧';
      hints.push(`门禁密码位于${floorText}${sideText}`);
    }
    this.clueHint = hints.length > 0 ? hints.join('；') : '钥匙与密码已集齐，快前往 1F 大铁门开启撤离！';
  }

  private startFinalEscape(): void {
    if (this.phase === 'FINAL_ESCAPE') return;
    this.phase = 'FINAL_ESCAPE';
    this.finalGateTimer = FINAL_GATE_DURATION;
    this.finalGateOpen = false;
    this.emitSoundPulse(MAP_DATA.exitGateControlPoint.x, 0, MAP_DATA.exitGateControlPoint.z, 'gate', 48, true);
    this.broadcastToast('终局警报拉响！1F 卷帘铁门 30 秒后升起，厉鬼进入狂暴状态！', 'danger');
  }

  step(dt: number): void {
    if (this.ended) return;
    this.tickCount++;
    this.elapsedSec += dt;
    this.remainingSec = Math.max(0, this.remainingSec - dt);

    // 1. Update global timers
    if (this.wardenBlackoutSec > 0) {
      this.wardenBlackoutSec = Math.max(0, this.wardenBlackoutSec - dt);
    }
    this.updateHorrorEvents(dt);
    this.updateDecoysAndAlarms(dt);

    // 2. Decay sound pulses
    for (let i = this.soundPulses.length - 1; i >= 0; i--) {
      this.soundPulses[i].ttl -= dt;
      if (this.soundPulses[i].ttl <= 0) {
        this.soundPulses.splice(i, 1);
      }
    }

    // 3. Final gate countdown
    if (this.phase === 'FINAL_ESCAPE' && !this.finalGateOpen) {
      this.finalGateTimer = Math.max(0, this.finalGateTimer - dt);
      if (this.finalGateTimer <= 0) {
        this.finalGateOpen = true;
        this.broadcastToast('1F 大铁门已完全升起！立刻冲出宿舍楼撤离！', 'info');
      }
    }

    // 4. Update all players
    for (const p of this.players.values()) {
      this.updatePlayer(p, dt);
    }

    // 5. Check match end conditions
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
        this.activeHorrorEvent = { type: 'BLACKOUT', remainingSec: 15, message: '突发灵异：午夜全楼跳闸熄灯（15秒）！' };
      } else if (chosen === 'BROADCAST') {
        this.activeHorrorEvent = {
          type: 'BROADCAST',
          remainingSec: 12,
          message: '深夜校园广播：“所有未归寝同学……请立刻回到 404……”',
        };
      } else {
        this.activeHorrorEvent = { type: 'FLICKER', remainingSec: 10, message: '突发灵异：走廊旧荧光灯剧烈闪烁！' };
      }
      this.broadcastToast(this.activeHorrorEvent.message, 'warn');
    }
  }

  private updateDecoysAndAlarms(dt: number): void {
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

    for (let i = this.thrownAlarms.length - 1; i >= 0; i--) {
      const a = this.thrownAlarms[i];
      if (a.armTimer > 0) {
        a.armTimer -= dt;
        continue;
      }
      a.activeTimer -= dt;
      a.nextPulseIn -= dt;
      if (a.nextPulseIn <= 0) {
        a.nextPulseIn = 1.1;
        this.emitSoundPulse(a.x, a.y, a.z, 'alarm', 34, true);
      }
      if (a.activeTimer <= 0) this.thrownAlarms.splice(i, 1);
    }
  }

  private updatePlayer(p: InternalPlayer, dt: number): void {
    // Decrement cooldowns & status timers
    p.skill1Cd = Math.max(0, p.skill1Cd - dt);
    p.skill2Cd = Math.max(0, p.skill2Cd - dt);
    p.attackCd = Math.max(0, p.attackCd - dt);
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

    // Handle AI ghost
    if (p.isAi && p.role === 'ghost') {
      this.aiController.update(this, p, dt);
      return;
    }

    // Handle trapped countdown
    if (p.status === 'trapped') {
      p.trappedTimer = Math.max(0, p.trappedTimer - dt);
      if (p.trappedTimer <= 0) {
        this.convertToMinion(p);
      }
      return;
    }

    if (p.status === 'escaped' || p.hidingSpotId) {
      p.sprinting = false;
      p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN_PER_SEC * dt);
      return;
    }

    // Flashlight battery drain for alive survivors
    if (p.role === 'survivor' && p.status === 'alive' && p.flashlightOn) {
      p.battery = Math.max(0, p.battery - BATTERY_DRAIN_PER_SEC * dt);
      if (p.battery <= 0) {
        p.flashlightOn = false;
        this.sendToastTo(p.id, '手电筒电量耗尽！', 'warn');
      }
    }

    // Stunned players cannot move
    if (p.stunnedTimer > 0) {
      p.sprinting = false;
      return;
    }

    // Movement vector from yaw + input
    const forward = p.input.moveForward;
    const right = p.input.moveRight;
    const mag = Math.hypot(forward, right);
    const moving = mag > 0.05;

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
      const wantsSprint = p.input.sprint && moving && !p.crouching && p.stamina > 2;
      p.sprinting = wantsSprint;
      if (wantsSprint) {
        baseSpeed = SURVIVOR_SPRINT_SPEED;
        p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN_PER_SEC * dt);
      } else {
        baseSpeed = p.crouching ? SURVIVOR_CROUCH_SPEED : SURVIVOR_WALK_SPEED;
        p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN_PER_SEC * dt);
      }
    }

    if (p.speedBoostTimer > 0) baseSpeed *= p.speedBoostMult;
    if (p.slowedTimer > 0) baseSpeed *= MINION_SLOW_MULT;

    if (moving) {
      const nf = forward / mag;
      const nr = right / mag;
      // Forward = (-sin(yaw), -cos(yaw)), Right = (cos(yaw), -sin(yaw))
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
      );
      const stepDist = Math.hypot(moved.x - p.x, moved.z - p.z);
      p.x = moved.x;
      p.y = moved.y;
      p.z = moved.z;

      // Generate footstep sound pulses (crouching survivors are silent)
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

    // Update channeling (fuse repair or cell rescue)
    this.updateChanneling(p, dt);

    // Check survivor escape zone
    if (
      p.role === 'survivor' &&
      p.status === 'alive' &&
      this.finalGateOpen &&
      p.y < 1.0 &&
      p.x >= MAP_DATA.escapeZone.minX &&
      p.x <= MAP_DATA.escapeZone.maxX &&
      p.z >= MAP_DATA.escapeZone.minZ &&
      p.z <= MAP_DATA.escapeZone.maxZ
    ) {
      p.status = 'escaped';
      this.broadcastToast(`【${p.nickname}】成功冲出宿舍楼大铁门，安全逃生！`, 'info');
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
        const roomName = getRoomAt(panel.x, panel.y, panel.z)?.name ?? '走廊';
        this.broadcastToast(
          `配电闸修复成功（${this.powerPanelsRepaired}/${this.powerPanelsRequired}）— ${roomName}`,
          'info',
        );
        if (this.powerPanelsRepaired >= this.powerPanelsRequired && this.phase === 'POWER_OUT') {
          this.phase = 'KEY_HUNT';
          this.lightsOn = true;
          this.refreshClueHint();
          this.broadcastToast('全楼恢复微弱应急供电！宿管室终端已激活，快搜寻大门钥匙与门禁密码！', 'info');
        }
      }
    } else if (p.channelKind === 'rescue') {
      const trapped = this.players.get(p.channelTargetId);
      const cellDoor = MAP_DATA.doors.find((d) => d.isCellDoor);
      if (
        !trapped ||
        trapped.status !== 'trapped' ||
        !cellDoor ||
        distance3D(p.x, p.y, p.z, cellDoor.x, 0, cellDoor.z) > INTERACT_RANGE + 0.7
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
        trapped.x = cellDoor.x;
        trapped.y = 0;
        trapped.z = cellDoor.z - 1.2;
        trapped.speedBoostTimer = 3.0;
        trapped.speedBoostMult = 1.25;
        const ds = this.doors.get(cellDoor.id);
        if (ds) ds.state = 'open';
        p.channelKind = null;
        p.channelTargetId = null;
        p.channelProgress = 0;
        this.emitSoundPulse(cellDoor.x, 0, cellDoor.z, 'rescue', 24, true);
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
        reason = '所有舍友均已阵亡并化作伥鬼，整栋宿舍楼归于死寂……';
      }
    } else if (this.remainingSec <= 0) {
      if (escapedCount > 0) {
        winner = 'survivors';
        reason = `黎明已至，${escapedCount}/${survivors.length} 名舍友成功逃出封锁！`;
      } else {
        winner = 'ghost';
        reason = '对局超时，无人生还逃离宿舍楼！';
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
          myHeartbeatIntensity = Math.max(0, Math.min(1, 1 - d / 16));
          if (mainGhost.ghostType === 'wraith' && d < 13) {
            myVhsInterference = Math.max(0, Math.min(1, (1 - d / 13) * 1.15));
          } else if (d < 10) {
            myVhsInterference = Math.max(0, Math.min(0.65, (1 - d / 10) * 0.65));
          }
        }
      }
      // Show trapped teammates as green rescue beacons
      for (const p of this.players.values()) {
        if (p.status === 'trapped') {
          myRadarMarks.push({ id: p.id, x: p.x, y: p.y, z: p.z, kind: 'trapped' });
        }
      }
      if (receiver.slowedTimer > 0) {
        myVhsInterference = Math.max(myVhsInterference, 0.72);
      }
    } else if (receiver && (receiver.role === 'ghost' || receiver.status === 'minion')) {
      // Marked survivors (from Minion hits) + Blind echo scan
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
            distance3D(receiver.x, receiver.y, receiver.z, p.x, p.y, p.z) <= 18
          ) {
            myRadarMarks.push({ id: `echo_${p.id}`, x: p.x, y: p.y, z: p.z, kind: 'sound' });
          }
        }
      }
      for (const sp of this.soundPulses) {
        if (!sp.visibleToGhost) continue;
        if (receiver.role === 'ghost' && receiver.ghostType === 'blind') {
          myRadarMarks.push({ id: sp.id, x: sp.x, y: sp.y, z: sp.z, kind: 'sound' });
        } else if (sp.kind !== 'footstep') {
          myRadarMarks.push({ id: sp.id, x: sp.x, y: sp.y, z: sp.z, kind: 'sound' });
        }
      }
    }

    const effectiveLightsOn =
      this.lightsOn && this.wardenBlackoutSec <= 0 && this.activeHorrorEvent?.type !== 'BLACKOUT';

    const playersSnapshot: PublicPlayerSnapshot[] = [...this.players.values()].map((p) => {
      const isSelf = p.id === receiverId;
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
        stunnedTimer: Number(p.stunnedTimer.toFixed(2)),
        slowedTimer: Number(p.slowedTimer.toFixed(2)),
        markedForGhostTimer: Number(p.markedForGhostTimer.toFixed(2)),
      };
      if (isSelf) {
        snap.stamina = Number(p.stamina.toFixed(1));
        snap.battery = Number(p.battery.toFixed(1));
        snap.inventory = [...p.inventory];
        snap.interactProgress = Number(p.channelProgress.toFixed(2));
        snap.interactLabel =
          p.channelKind === 'fuse' ? '正在拉闸通电...' : p.channelKind === 'rescue' ? '正在撬锁救人...' : undefined;
        snap.attackCd = Number(p.attackCd.toFixed(2));
        // STRICT AC-08 / WL-03: ghostType is ONLY sent to the ghost player themselves!
        if (p.role === 'ghost') {
          snap.ghostType = p.ghostType;
          snap.skill1Cd = Number(p.skill1Cd.toFixed(2));
          snap.skill2Cd = Number(p.skill2Cd.toFixed(2));
          snap.wraithAnchorIndex = p.wraithAnchorIndex;
        }
      }
      return snap;
    });

    return {
      tick: this.tickCount,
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
