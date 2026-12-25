import type { CharacterArchetype } from './characterCatalog.js';
import type { DurationPreset, GhostType, ItemType, MapId } from './constants.js';

export type PlayerRole = 'survivor' | 'ghost';
export type PlayerStatus = 'alive' | 'trapped' | 'minion' | 'escaped';
export type MatchPhase = 'POWER_OUT' | 'KEY_HUNT' | 'FINAL_ESCAPE' | 'ENDED';
export type HorrorEventType = 'BLACKOUT' | 'BROADCAST' | 'FLICKER';
export type DoorState = 'closed' | 'open' | 'bolted' | 'broken';

export interface LobbyPlayerInfo {
  id: string;
  nickname: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
}

export interface RoomSettings {
  durationPreset: DurationPreset;
  ghostPlayerId: string | null; // null = random
  useAiGhost: boolean;
  mapId: MapId;
}

export interface RoomLobbySnapshot {
  roomCode: string;
  inMatch: boolean;
  players: LobbyPlayerInfo[];
  settings: RoomSettings;
  myPlayerId: string;
  myReconnectToken: string;
  selectedGhostType?: GhostType; // Only sent to the chosen ghost player in lobby
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PublicPlayerSnapshot {
  id: string;
  nickname: string;
  role: PlayerRole;
  status: PlayerStatus;
  connected: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  hidingSpotId: string | null;
  hasFuse: boolean;
  trappedTimer: number;
  hasBeenTrapped: boolean;
  // Ghost/Minion visual flags (NEVER leaks ghostType to survivors!)
  invisible: boolean;
  disguiseAsPlayerId: string | null;
  // AC-61 Visual Semi-Blindbox: 3D model archetype rendered when visible in sight range;
  // disguised mimic sends 'survivor', invisible wraith or distant ghost sends undefined!
  visualArchetype?: CharacterArchetype;
  stunnedTimer: number;
  slowedTimer: number;
  markedForGhostTimer: number;
  // Private self fields populated only for the receiving player
  stamina?: number;
  staminaExhausted?: boolean;
  battery?: number;
  inventory?: ItemType[];
  interactProgress?: number;
  interactLabel?: string;
  ghostType?: GhostType; // ONLY populated for the ghost player themselves
  skill1Cd?: number;
  skill2Cd?: number;
  attackCd?: number;
  spectralWarpCd?: number;
  wraithAnchorIndex?: number;
  mapBoardTimer?: number;
}

export interface DoorSnapshot {
  id: string;
  state: DoorState;
  boltHp: number;
}

export interface FusePanelSnapshot {
  id: string;
  roomId: string;
  x: number;
  y: number;
  z: number;
  active: boolean; // Selected for this match
  repaired: boolean;
}

export interface WorldPickupSnapshot {
  id: string;
  kind: 'fuse' | 'key' | 'password' | 'item';
  itemType?: ItemType;
  x: number;
  y: number;
  z: number;
  roomId: string;
  taken: boolean;
}

export interface SoundPulseSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'footstep' | 'door' | 'fuse' | 'gunshot' | 'decoy' | 'shriek' | 'rescue' | 'gate' | 'break_door' | 'spectral_warp' | 'blast_shutter';
  radius: number;
  ttl: number;
  visibleToGhost: boolean;
}

export interface ActiveHorrorEvent {
  type: HorrorEventType;
  remainingSec: number;
  message: string;
}

export interface GameStateSnapshot {
  tick: number;
  mapId: MapId;
  phase: MatchPhase;
  elapsedSec: number;
  remainingSec: number;
  finalGateTimer: number;
  finalGateOpen: boolean;
  powerPanelsRepaired: number;
  powerPanelsRequired: number;
  hasGateKey: boolean;
  hasGatePassword: boolean;
  clueHint: string | null;
  lightsOn: boolean;
  blackoutActive: boolean;
  hostId: string;
  activeHorrorEvent: ActiveHorrorEvent | null;
  players: PublicPlayerSnapshot[];
  doors: DoorSnapshot[];
  fusePanels: FusePanelSnapshot[];
  pickups: WorldPickupSnapshot[];
  soundPulses: SoundPulseSnapshot[];
  myVhsInterference: number; // 0..1 proximity/wraith fear static
  myHeartbeatIntensity: number; // 0..1
  myBlindTimer: number;
  myRadarMarks?: Array<{ id: string; x: number; y: number; z: number; kind: 'sound' | 'marked' | 'trapped' }>;
}

export interface JumpscarePayload {
  style: 'entity' | 'minion' | 'mimic_reveal';
  reason: 'caught' | 'mimic_reveal' | 'blind_charge' | 'minion_hit';
  durationMs: number;
}

export interface MatchSummaryPayload {
  winner: 'survivors' | 'ghost';
  reason: string;
  revealedGhostType: GhostType;
  revealedGhostName: string;
  durationSec: number;
  escapedCount: number;
  totalSurvivors: number;
  players: Array<{
    id: string;
    nickname: string;
    role: PlayerRole;
    finalStatus: PlayerStatus;
    isAi: boolean;
  }>;
}

export type C2SMessage =
  | { type: 'CREATE_ROOM'; nickname: string }
  | { type: 'JOIN_ROOM'; roomCode: string; nickname: string; reconnectToken?: string }
  | { type: 'LEAVE_ROOM' }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<RoomSettings> }
  | { type: 'SELECT_GHOST'; ghostType: GhostType }
  | { type: 'START_GAME' }
  | { type: 'RETURN_TO_LOBBY' }
  | {
      type: 'PLAYER_INPUT';
      moveForward: number; // -1..1
      moveRight: number; // -1..1
      yaw: number;
      pitch: number;
      sprint: boolean;
      crouch: boolean;
      interactHeld: boolean;
    }
  | { type: 'TOGGLE_FLASHLIGHT' }
  | { type: 'INTERACT_PRESS' }
  | { type: 'USE_ITEM'; slotIndex: number }
  | { type: 'FIRE_PISTOL'; slotIndex: number; yaw: number; pitch: number }
  | { type: 'GHOST_ATTACK' }
  | { type: 'GHOST_SKILL'; skillIndex: 1 | 2 }
  | { type: 'PING'; clientTime: number };

export type S2CMessage =
  | { type: 'LOBBY_STATE'; lobby: RoomLobbySnapshot }
  | { type: 'GAME_START'; seed: number; mapId: MapId; mapVersion: string; myPlayerId: string; hostId: string }
  | { type: 'GAME_STATE'; state: GameStateSnapshot }
  | { type: 'JUMPSCARE'; payload: JumpscarePayload }
  | { type: 'TOAST'; message: string; level: 'info' | 'warn' | 'danger' }
  | { type: 'ITEM_PICKUP_HINT'; itemName: string; description: string }
  | { type: 'PISTOL_FEEDBACK'; hit: boolean }
  | { type: 'GAME_OVER'; summary: MatchSummaryPayload; hostId: string }
  | { type: 'ERROR'; code: string; message: string }
  | { type: 'PONG'; clientTime: number; serverTime: number };
