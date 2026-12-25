import type { MapId } from './constants.js';
import type { Vec3 } from './protocol.js';

export type FloorLevel = -1 | 0 | 1;

export type WallMaterial =
  | 'concrete'
  | 'tile'
  | 'dark_wood'
  | 'iron'
  | 'blood_404'
  | 'stair_wall'
  | 'campus_wall'
  | 'teaching_wall'
  | 'blackboard'
  | 'canteen_tile'
  | 'boiler_rust'
  | 'glass_bridge'
  | 'wood_desk'
  | 'hedge';

export type SlabMaterial =
  | 'dorm_floor'
  | 'asphalt'
  | 'ceiling'
  | 'tile_floor'
  | 'boiler_floor'
  | 'glass_floor'
  | 'teaching_floor';

export interface WallBox {
  id: string;
  floor: FloorLevel | 99; // 99 = multi-floor / custom height range
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yMin: number;
  yMax: number;
  material: WallMaterial;
  /** Optional: low obstacles block movement but standing eye height sees over them */
  blocksStandingSight?: boolean;
}

export interface SlabDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number; // Top surface elevation for floors, or bottom surface for ceilings
  thickness: number;
  material: SlabMaterial;
}

export interface RoomZone {
  id: string;
  name: string;
  zoneGroup: 'dorm' | 'teaching' | 'canteen' | 'bathhouse' | 'courtyard' | 'basement' | 'skybridge' | 'backhill';
  floor: FloorLevel;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  tag:
    | 'hall'
    | 'dorm'
    | 'washroom'
    | 'power'
    | 'warden'
    | 'cell'
    | 'lobby'
    | 'room404'
    | 'laundry'
    | 'storage'
    | 'study'
    | 'rooftop'
    | 'stair'
    | 'courtyard'
    | 'lecture'
    | 'specimen'
    | 'canteen'
    | 'freezer'
    | 'bathhouse'
    | 'boiler'
    | 'tunnel'
    | 'skybridge'
    | 'backhill';
}

export interface DoorDef {
  id: string;
  floor: FloorLevel;
  x: number;
  z: number;
  orientation: 'EW' | 'NS';
  width: number;
  roomId: string;
  isCellDoor?: boolean;
  isBlastShutter?: boolean;
  canInitialBlock?: boolean;
}

export interface HidingSpotDef {
  id: string;
  kind: 'wardrobe' | 'under_bed' | 'locker' | 'shower_stall';
  floor: FloorLevel;
  roomId: string;
  x: number;
  y: number;
  z: number;
  exitX: number;
  exitZ: number;
  facingYaw: number;
}

export interface StairRampDef {
  id: string;
  side: string;
  axis: 'Z' | 'X';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Coordinate along `axis` where elevation equals `yStart` */
  startCoord: number;
  /** Coordinate along `axis` where elevation equals `yEnd` */
  endCoord: number;
  yStart: number;
  yEnd: number;
  // Backward-compatible aliases for classic tests
  zBottom: number;
  zTop: number;
}

export interface LandingZoneDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  /** Optional: only snap if player current Y is within this tolerance of `y` */
  snapTolerance?: number;
}

export interface AnchorPointDef {
  id: string;
  name: string;
  floor: FloorLevel;
  roomId: string;
  x: number;
  y: number;
  z: number;
}

export interface FusePanelSpotDef {
  id: string;
  roomId: string;
  zoneGroup: RoomZone['zoneGroup'];
  floor: FloorLevel;
  x: number;
  y: number;
  z: number;
}

export interface LootSpotDef {
  id: string;
  roomId: string;
  floor: FloorLevel;
  x: number;
  y: number;
  z: number;
  tier: 'key' | 'fuse' | 'item';
}

export interface DetentionCellDef {
  id: string;
  name: string;
  roomId: string;
  doorId: string;
  trapPoint: Vec3;
  rescueExit: Vec3;
}

export interface ExitGateDef {
  id: string;
  name: string;
  controlPoint: Vec3;
  wallBox: WallBox;
  escapeZone: { minX: number; maxX: number; minZ: number; maxZ: number; yMin: number; yMax: number; floor: FloorLevel };
}

export interface MapBoardDef {
  id: string;
  name: string;
  floor: FloorLevel;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface SignpostDef {
  id: string;
  text: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
}

export interface LightDef {
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  distance: number;
  mode: 'corridor' | 'street' | 'static' | 'beacon' | 'faulty_tube' | 'emergency_exit';
  phase?: number;
}

export interface PropDef {
  kind: 'tree' | 'tower' | 'hoop' | 'monument' | 'boiler' | 'specimen_tank' | 'freezer_mist' | 'steam_pipe';
  x: number;
  y: number;
  z: number;
  rotY?: number;
  scale?: number;
}

export interface DormMapData {
  id: MapId;
  name: string;
  version: string;
  playableAreaM2: number;
  isOutdoorCampus: boolean;
  floors: FloorLevel[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  rooms: RoomZone[];
  walls: WallBox[];
  floorSlabs: SlabDef[];
  ceilingSlabs: SlabDef[];
  doors: DoorDef[];
  hidingSpots: HidingSpotDef[];
  stairs: StairRampDef[];
  landings: LandingZoneDef[];
  wraithAnchors: AnchorPointDef[];
  spectralNodes: AnchorPointDef[];
  fusePanelSpots: FusePanelSpotDef[];
  lootSpots: LootSpotDef[];
  detentionCells: DetentionCellDef[];
  exitGates: ExitGateDef[];
  mapBoards: MapBoardDef[];
  signposts: SignpostDef[];
  lights: LightDef[];
  props: PropDef[];
  survivorSpawns: Vec3[];
  ghostSpawns: Vec3[];
  minionSpawns: Vec3[];
  // Backward-compatible primary shortcuts
  cellTrapPoint: Vec3;
  wardenTerminalPoint: Vec3;
  exitGateControlPoint: Vec3;
  exitGateWallBox: WallBox;
  escapeZone: { minX: number; maxX: number; minZ: number; maxZ: number; floor: FloorLevel };
  aiPatrolWaypoints: Vec3[];
  // Map-specific gameplay scaling
  soundRadiusScale: number;
  trappedBleedSec: number;
  fusePanelsRequiredOverride?: number;
  itemSpawnCount: number;
}
