import {
  CEILING_HEIGHT,
  DEFAULT_MAP_ID,
  FLOOR_HEIGHT,
  TRAPPED_BLEED_DURATION,
  type MapId,
} from './constants.js';
import { buildAbandonedCampusMap } from './campusMap.js';
import type {
  AnchorPointDef,
  DoorDef,
  DormMapData,
  FloorLevel,
  FusePanelSpotDef,
  HidingSpotDef,
  LandingZoneDef,
  LightDef,
  LootSpotDef,
  RoomZone,
  SignpostDef,
  SlabDef,
  StairRampDef,
  WallBox,
} from './mapTypes.js';

export type {
  AnchorPointDef,
  DetentionCellDef,
  DoorDef,
  DormMapData,
  ExitGateDef,
  FloorLevel,
  FusePanelSpotDef,
  HidingSpotDef,
  LandingZoneDef,
  LightDef,
  LootSpotDef,
  MapBoardDef,
  PropDef,
  RoomZone,
  SignpostDef,
  SlabDef,
  StairRampDef,
  WallBox,
  WallMaterial,
} from './mapTypes.js';

const WALL_T = 0.28;
const DOOR_W = 1.65;

function buildClassicDormMap(): DormMapData {
  const walls: WallBox[] = [];
  const doors: DoorDef[] = [];
  const hidingSpots: HidingSpotDef[] = [];
  let wallIdx = 0;

  const pushWall = (
    floor: 0 | 1 | 99,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    material: WallBox['material'] = 'concrete',
  ) => {
    const isHorizontal = Math.abs(z1 - z2) < 0.001;
    const minX = isHorizontal ? Math.min(x1, x2) : x1 - WALL_T / 2;
    const maxX = isHorizontal ? Math.max(x1, x2) : x1 + WALL_T / 2;
    const minZ = isHorizontal ? z1 - WALL_T / 2 : Math.min(z1, z2);
    const maxZ = isHorizontal ? z1 + WALL_T / 2 : Math.max(z1, z2);
    const yMin = floor === 1 ? FLOOR_HEIGHT : 0;
    const yMax = floor === 99 ? FLOOR_HEIGHT + CEILING_HEIGHT : yMin + CEILING_HEIGHT;
    walls.push({
      id: `w_${wallIdx++}`,
      floor,
      minX,
      maxX,
      minZ,
      maxZ,
      yMin,
      yMax,
      material,
      blocksStandingSight: true,
    });
  };

  const pushHorizontalDoorWall = (
    floor: 0 | 1,
    xStart: number,
    xEnd: number,
    z: number,
    doorX: number,
    doorId: string,
    roomId: string,
    material: WallBox['material'] = 'concrete',
    opts?: { isCellDoor?: boolean; canInitialBlock?: boolean },
  ) => {
    const leftEnd = doorX - DOOR_W / 2;
    const rightStart = doorX + DOOR_W / 2;
    if (leftEnd - xStart > 0.15) {
      pushWall(floor, xStart, z, leftEnd, z, material);
    }
    if (xEnd - rightStart > 0.15) {
      pushWall(floor, rightStart, z, xEnd, z, material);
    }
    doors.push({
      id: doorId,
      floor,
      x: doorX,
      z,
      orientation: 'EW',
      width: DOOR_W,
      roomId,
      isCellDoor: opts?.isCellDoor,
      canInitialBlock: opts?.canInitialBlock ?? true,
    });
  };

  const makeRoom = (
    id: string,
    name: string,
    floor: 0 | 1,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    tag: RoomZone['tag'],
  ): RoomZone => ({
    id,
    name,
    zoneGroup: 'dorm',
    floor,
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    tag,
  });

  const rooms: RoomZone[] = [
    // 1F (12 spaces)
    makeRoom('f1_hall', '1F 中央长廊', 0, -16, 16, -2.4, 2.4, 'hall'),
    makeRoom('f1_101', '101 寝室', 0, -16, -9.6, -12.6, -2.4, 'dorm'),
    makeRoom('f1_102', '102 寝室', 0, -9.6, -3.2, -12.6, -2.4, 'dorm'),
    makeRoom('f1_washroom', '1F 公共水房', 0, -3.2, 3.2, -12.6, -2.4, 'washroom'),
    makeRoom('f1_103', '103 寝室', 0, 3.2, 9.6, -12.6, -2.4, 'dorm'),
    makeRoom('f1_power', '1F 配电房', 0, 9.6, 16, -12.6, -2.4, 'power'),
    makeRoom('f1_104', '104 寝室', 0, -16, -10.4, 2.4, 12.6, 'dorm'),
    makeRoom('f1_warden', '宿管值班室', 0, -10.4, -4.4, 2.4, 12.6, 'warden'),
    makeRoom('f1_lobby', '一楼大厅与大铁门', 0, -4.4, 2.4, 2.4, 12.6, 'lobby'),
    makeRoom('f1_cell', '禁闭小黑屋', 0, 2.4, 6.4, 2.4, 12.6, 'cell'),
    makeRoom('f1_105', '105 寝室', 0, 6.4, 11.2, 2.4, 12.6, 'dorm'),
    makeRoom('f1_106', '106 寝室', 0, 11.2, 16, 2.4, 12.6, 'dorm'),

    // 2F (11 spaces)
    makeRoom('f2_hall', '2F 环形走廊', 1, -16, 16, -2.4, 2.4, 'hall'),
    makeRoom('f2_201', '201 寝室', 1, -16, -9.6, -12.6, -2.4, 'dorm'),
    makeRoom('f2_202', '202 寝室', 1, -9.6, -3.2, -12.6, -2.4, 'dorm'),
    makeRoom('f2_laundry', '2F 公共洗衣房', 1, -3.2, 3.2, -12.6, -2.4, 'laundry'),
    makeRoom('f2_203', '203 寝室', 1, 3.2, 9.6, -12.6, -2.4, 'dorm'),
    makeRoom('f2_404', '404 诡异寝室', 1, 9.6, 16, -12.6, -2.4, 'room404'),
    makeRoom('f2_204', '204 寝室', 1, -16, -9.6, 2.4, 12.6, 'dorm'),
    makeRoom('f2_205', '205 寝室', 1, -9.6, -3.2, 2.4, 12.6, 'dorm'),
    makeRoom('f2_rooftop', '2F 中庭与天台封锁门', 1, -3.2, 3.2, 2.4, 12.6, 'rooftop'),
    makeRoom('f2_storage', '2F 杂物间', 1, 3.2, 9.6, 2.4, 12.6, 'storage'),
    makeRoom('f2_study', '2F 档案自习室', 1, 9.6, 16, 2.4, 12.6, 'study'),
  ];

  // Building Outer Shell (both floors)
  pushWall(99, -22, -12.6, 22, -12.6, 'concrete');
  pushWall(99, -22, -12.6, -22, 5.0, 'stair_wall');
  pushWall(99, 22, -12.6, 22, 5.0, 'stair_wall');
  pushWall(99, -22, 5.0, -16, 5.0, 'stair_wall');
  pushWall(99, 16, 5.0, 22, 5.0, 'stair_wall');
  pushWall(99, -16, 5.0, -16, 12.6, 'concrete');
  pushWall(99, 16, 5.0, 16, 12.6, 'concrete');

  pushWall(0, -16, 12.6, -2.4, 12.6, 'concrete');
  pushWall(0, 0.4, 12.6, 16, 12.6, 'concrete');
  pushWall(1, -16, 12.6, 16, 12.6, 'concrete');

  pushWall(0, -2.4, 12.6, -2.4, 16.0, 'iron');
  pushWall(0, 0.4, 12.6, 0.4, 16.0, 'iron');
  pushWall(0, -2.4, 16.0, 0.4, 16.0, 'iron');

  // West & East Stairwells
  pushWall(99, -18.8, -9.8, -18.8, 1.6, 'stair_wall');
  pushWall(99, 18.8, -9.8, 18.8, 1.6, 'stair_wall');
  pushWall(99, -16, -12.6, -16, -2.4, 'concrete');
  pushWall(99, -16, 2.4, -16, 5.0, 'concrete');
  pushWall(99, 16, -12.6, 16, -2.4, 'concrete');
  pushWall(99, 16, 2.4, 16, 5.0, 'concrete');
  pushWall(0, -18.8, -2.4, -16, -2.4, 'stair_wall');
  pushWall(1, -18.8, 2.4, -16, 2.4, 'stair_wall');
  pushWall(0, 16, -2.4, 18.8, -2.4, 'stair_wall');
  pushWall(1, 16, 2.4, 18.8, 2.4, 'stair_wall');

  const stairs: StairRampDef[] = [
    {
      id: 'stair_west',
      side: 'west',
      axis: 'Z',
      minX: -21.85,
      maxX: -18.95,
      minZ: -9.8,
      maxZ: 1.6,
      startCoord: 1.6,
      endCoord: -9.8,
      yStart: 0,
      yEnd: FLOOR_HEIGHT,
      zBottom: 1.6,
      zTop: -9.8,
    },
    {
      id: 'stair_east',
      side: 'east',
      axis: 'Z',
      minX: 18.95,
      maxX: 21.85,
      minZ: -9.8,
      maxZ: 1.6,
      startCoord: 1.6,
      endCoord: -9.8,
      yStart: 0,
      yEnd: FLOOR_HEIGHT,
      zBottom: 1.6,
      zTop: -9.8,
    },
  ];

  const landings: LandingZoneDef[] = [
    { minX: -22.0, maxX: -18.8, minZ: -12.6, maxZ: -9.8, y: FLOOR_HEIGHT },
    { minX: 18.8, maxX: 22.0, minZ: -12.6, maxZ: -9.8, y: FLOOR_HEIGHT },
    { minX: -22.0, maxX: -18.8, minZ: 1.6, maxZ: 5.0, y: 0 },
    { minX: 18.8, maxX: 22.0, minZ: 1.6, maxZ: 5.0, y: 0 },
  ];

  // 1F Partitions & Doors
  pushWall(0, -9.6, -12.6, -9.6, -2.4, 'concrete');
  pushWall(0, -3.2, -12.6, -3.2, -2.4, 'tile');
  pushWall(0, 3.2, -12.6, 3.2, -2.4, 'tile');
  pushWall(0, 9.6, -12.6, 9.6, -2.4, 'concrete');

  pushHorizontalDoorWall(0, -16, -9.6, -2.4, -12.8, 'door_101', 'f1_101');
  pushHorizontalDoorWall(0, -9.6, -3.2, -2.4, -6.4, 'door_102', 'f1_102');
  pushHorizontalDoorWall(0, -3.2, 3.2, -2.4, 0.0, 'door_1f_wash', 'f1_washroom', 'tile', { canInitialBlock: false });
  pushHorizontalDoorWall(0, 3.2, 9.6, -2.4, 6.4, 'door_103', 'f1_103');
  pushHorizontalDoorWall(0, 9.6, 16, -2.4, 12.8, 'door_1f_power', 'f1_power', 'iron', { canInitialBlock: false });

  pushWall(0, -10.4, 2.4, -10.4, 12.6, 'concrete');
  pushWall(0, -4.4, 2.4, -4.4, 12.6, 'concrete');
  pushWall(0, 2.4, 2.4, 2.4, 12.6, 'iron');
  pushWall(0, 6.4, 2.4, 6.4, 12.6, 'iron');
  pushWall(0, 11.2, 2.4, 11.2, 12.6, 'concrete');

  pushHorizontalDoorWall(0, -16, -10.4, 2.4, -13.2, 'door_104', 'f1_104');
  pushHorizontalDoorWall(0, -10.4, -4.4, 2.4, -7.4, 'door_warden', 'f1_warden', 'dark_wood', { canInitialBlock: false });
  pushHorizontalDoorWall(0, 2.4, 6.4, 2.4, 4.4, 'door_cell', 'f1_cell', 'iron', {
    isCellDoor: true,
    canInitialBlock: false,
  });
  pushHorizontalDoorWall(0, 6.4, 11.2, 2.4, 8.8, 'door_105', 'f1_105');
  pushHorizontalDoorWall(0, 11.2, 16, 2.4, 13.6, 'door_106', 'f1_106');

  // 2F Partitions & Doors
  pushWall(1, -9.6, -12.6, -9.6, -2.4, 'concrete');
  pushWall(1, -3.2, -12.6, -3.2, -2.4, 'tile');
  pushWall(1, 3.2, -12.6, 3.2, -2.4, 'tile');
  pushWall(1, 9.6, -12.6, 9.6, -2.4, 'blood_404');

  pushHorizontalDoorWall(1, -16, -9.6, -2.4, -12.8, 'door_201', 'f2_201');
  pushHorizontalDoorWall(1, -9.6, -3.2, -2.4, -6.4, 'door_202', 'f2_202');
  pushHorizontalDoorWall(1, -3.2, 3.2, -2.4, 0.0, 'door_2f_laundry', 'f2_laundry', 'tile', { canInitialBlock: false });
  pushHorizontalDoorWall(1, 3.2, 9.6, -2.4, 6.4, 'door_203', 'f2_203');
  pushHorizontalDoorWall(1, 9.6, 16, -2.4, 12.8, 'door_404', 'f2_404', 'blood_404', { canInitialBlock: false });

  pushWall(1, -9.6, 2.4, -9.6, 12.6, 'concrete');
  pushWall(1, -3.2, 2.4, -3.2, 12.6, 'concrete');
  pushWall(1, 3.2, 2.4, 3.2, 12.6, 'concrete');
  pushWall(1, 9.6, 2.4, 9.6, 12.6, 'concrete');

  pushHorizontalDoorWall(1, -16, -9.6, 2.4, -12.8, 'door_204', 'f2_204');
  pushHorizontalDoorWall(1, -9.6, -3.2, 2.4, -6.4, 'door_205', 'f2_205');
  pushHorizontalDoorWall(1, 3.2, 9.6, 2.4, 6.4, 'door_2f_storage', 'f2_storage');
  pushHorizontalDoorWall(1, 9.6, 16, 2.4, 12.8, 'door_2f_study', 'f2_study');

  const addHide = (
    id: string,
    kind: 'wardrobe' | 'under_bed',
    floor: 0 | 1,
    roomId: string,
    x: number,
    z: number,
    exitX: number,
    exitZ: number,
    facingYaw: number,
  ) => {
    hidingSpots.push({
      id,
      kind,
      floor,
      roomId,
      x,
      y: floor * FLOOR_HEIGHT,
      z,
      exitX,
      exitZ,
      facingYaw,
    });
  };

  addHide('hide_101_w', 'wardrobe', 0, 'f1_101', -14.8, -10.8, -13.6, -10.0, 0);
  addHide('hide_101_b', 'under_bed', 0, 'f1_101', -10.8, -8.5, -12.0, -8.5, Math.PI / 2);
  addHide('hide_102_w', 'wardrobe', 0, 'f1_102', -8.4, -10.8, -7.2, -10.0, 0);
  addHide('hide_103_b', 'under_bed', 0, 'f1_103', 8.2, -10.5, 7.0, -9.8, Math.PI / 2);
  addHide('hide_104_w', 'wardrobe', 0, 'f1_104', -14.8, 10.8, -13.6, 10.0, Math.PI);
  addHide('hide_105_b', 'under_bed', 0, 'f1_105', 10.0, 10.5, 8.8, 9.8, Math.PI);
  addHide('hide_106_w', 'wardrobe', 0, 'f1_106', 14.8, 10.8, 13.6, 10.0, Math.PI);

  addHide('hide_201_w', 'wardrobe', 1, 'f2_201', -14.8, -10.8, -13.6, -10.0, 0);
  addHide('hide_202_b', 'under_bed', 1, 'f2_202', -4.4, -10.2, -5.6, -9.8, Math.PI / 2);
  addHide('hide_203_w', 'wardrobe', 1, 'f2_203', 8.4, -10.8, 7.2, -10.0, 0);
  addHide('hide_404_w', 'wardrobe', 1, 'f2_404', 14.8, -10.8, 13.6, -10.0, 0);
  addHide('hide_204_b', 'under_bed', 1, 'f2_204', -14.6, 10.5, -13.4, 9.8, Math.PI);
  addHide('hide_205_w', 'wardrobe', 1, 'f2_205', -8.4, 10.8, -7.2, 10.0, Math.PI);
  addHide('hide_storage_w', 'wardrobe', 1, 'f2_storage', 8.2, 10.8, 7.0, 10.0, Math.PI);

  const wraithAnchors: AnchorPointDef[] = [
    { id: 'anchor_washroom', name: '1F 公共水房镜面', floor: 0, roomId: 'f1_washroom', x: 0.0, y: 0, z: -10.5 },
    { id: 'anchor_404', name: '2F 404 诡异寝室暗角', floor: 1, roomId: 'f2_404', x: 12.8, y: FLOOR_HEIGHT, z: -10.2 },
    { id: 'anchor_laundry', name: '2F 公共洗衣房', floor: 1, roomId: 'f2_laundry', x: 0.0, y: FLOOR_HEIGHT, z: -10.5 },
    { id: 'anchor_storage', name: '2F 杂物间暗角', floor: 1, roomId: 'f2_storage', x: 6.4, y: FLOOR_HEIGHT, z: 9.8 },
  ];

  const fusePanelSpots: FusePanelSpotDef[] = [
    { id: 'panel_power', roomId: 'f1_power', zoneGroup: 'dorm', floor: 0, x: 14.5, y: 0, z: -8.0 },
    { id: 'panel_washroom', roomId: 'f1_washroom', zoneGroup: 'dorm', floor: 0, x: -2.2, y: 0, z: -8.5 },
    { id: 'panel_f1_hall', roomId: 'f1_hall', zoneGroup: 'dorm', floor: 0, x: -15.0, y: 0, z: -1.8 },
    { id: 'panel_laundry', roomId: 'f2_laundry', zoneGroup: 'dorm', floor: 1, x: 2.2, y: FLOOR_HEIGHT, z: -8.5 },
    { id: 'panel_study', roomId: 'f2_study', zoneGroup: 'dorm', floor: 1, x: 14.5, y: FLOOR_HEIGHT, z: 8.5 },
  ];

  const lootSpots: LootSpotDef[] = [
    { id: 'key_101', roomId: 'f1_101', floor: 0, x: -12.8, y: 0, z: -7.5, tier: 'key' },
    { id: 'key_106', roomId: 'f1_106', floor: 0, x: 13.6, y: 0, z: 7.5, tier: 'key' },
    { id: 'key_warden', roomId: 'f1_warden', floor: 0, x: -7.4, y: 0, z: 9.8, tier: 'key' },
    { id: 'key_404', roomId: 'f2_404', floor: 1, x: 12.8, y: FLOOR_HEIGHT, z: -7.5, tier: 'key' },
    { id: 'key_201', roomId: 'f2_201', floor: 1, x: -12.8, y: FLOOR_HEIGHT, z: -7.5, tier: 'key' },
    { id: 'key_205', roomId: 'f2_205', floor: 1, x: -6.4, y: FLOOR_HEIGHT, z: 7.8, tier: 'key' },
    { id: 'key_study', roomId: 'f2_study', floor: 1, x: 12.5, y: FLOOR_HEIGHT, z: 7.2, tier: 'key' },

    { id: 'fuse_102', roomId: 'f1_102', floor: 0, x: -6.4, y: 0, z: -7.5, tier: 'fuse' },
    { id: 'fuse_103', roomId: 'f1_103', floor: 0, x: 6.4, y: 0, z: -7.5, tier: 'fuse' },
    { id: 'fuse_104', roomId: 'f1_104', floor: 0, x: -13.2, y: 0, z: 7.5, tier: 'fuse' },
    { id: 'fuse_202', roomId: 'f2_202', floor: 1, x: -6.4, y: FLOOR_HEIGHT, z: -7.5, tier: 'fuse' },
    { id: 'fuse_203', roomId: 'f2_203', floor: 1, x: 6.4, y: FLOOR_HEIGHT, z: -7.5, tier: 'fuse' },
    { id: 'fuse_storage', roomId: 'f2_storage', floor: 1, x: 6.4, y: FLOOR_HEIGHT, z: 6.8, tier: 'fuse' },

    { id: 'item_101', roomId: 'f1_101', floor: 0, x: -11.5, y: 0, z: -5.2, tier: 'item' },
    { id: 'item_102', roomId: 'f1_102', floor: 0, x: -5.0, y: 0, z: -5.2, tier: 'item' },
    { id: 'item_wash', roomId: 'f1_washroom', floor: 0, x: 1.5, y: 0, z: -6.0, tier: 'item' },
    { id: 'item_103', roomId: 'f1_103', floor: 0, x: 5.0, y: 0, z: -5.2, tier: 'item' },
    { id: 'item_power', roomId: 'f1_power', floor: 0, x: 11.8, y: 0, z: -6.0, tier: 'item' },
    { id: 'item_104', roomId: 'f1_104', floor: 0, x: -12.0, y: 0, z: 5.5, tier: 'item' },
    { id: 'item_warden', roomId: 'f1_warden', floor: 0, x: -6.0, y: 0, z: 6.5, tier: 'item' },
    { id: 'item_105', roomId: 'f1_105', floor: 0, x: 8.8, y: 0, z: 6.8, tier: 'item' },
    { id: 'item_106', roomId: 'f1_106', floor: 0, x: 13.4, y: 0, z: 5.2, tier: 'item' },
    { id: 'item_201', roomId: 'f2_201', floor: 1, x: -11.5, y: FLOOR_HEIGHT, z: -5.2, tier: 'item' },
    { id: 'item_202', roomId: 'f2_202', floor: 1, x: -5.0, y: FLOOR_HEIGHT, z: -5.2, tier: 'item' },
    { id: 'item_laundry', roomId: 'f2_laundry', floor: 1, x: -1.4, y: FLOOR_HEIGHT, z: -5.8, tier: 'item' },
    { id: 'item_203', roomId: 'f2_203', floor: 1, x: 5.0, y: FLOOR_HEIGHT, z: -5.2, tier: 'item' },
    { id: 'item_404', roomId: 'f2_404', floor: 1, x: 11.5, y: FLOOR_HEIGHT, z: -5.2, tier: 'item' },
    { id: 'item_204', roomId: 'f2_204', floor: 1, x: -12.8, y: FLOOR_HEIGHT, z: 6.8, tier: 'item' },
    { id: 'item_rooftop', roomId: 'f2_rooftop', floor: 1, x: 0.0, y: FLOOR_HEIGHT, z: 7.5, tier: 'item' },
  ];

  const exitGateWallBox: WallBox = {
    id: 'exit_shutter_gate',
    floor: 0,
    minX: -2.4,
    maxX: 0.4,
    minZ: 12.45,
    maxZ: 12.75,
    yMin: 0,
    yMax: CEILING_HEIGHT,
    material: 'iron',
  };

  const floorSlabs: SlabDef[] = [
    { minX: -22.2, maxX: 22.2, minZ: -13.0, maxZ: 16.2, y: 0, thickness: 0.2, material: 'dorm_floor' },
    { minX: -18.8, maxX: 18.8, minZ: -12.7, maxZ: 12.7, y: FLOOR_HEIGHT, thickness: 0.4, material: 'dorm_floor' },
    { minX: -22.0, maxX: -18.8, minZ: -12.7, maxZ: -9.7, y: FLOOR_HEIGHT, thickness: 0.4, material: 'dorm_floor' },
    { minX: 18.8, maxX: 22.0, minZ: -12.7, maxZ: -9.7, y: FLOOR_HEIGHT, thickness: 0.4, material: 'dorm_floor' },
  ];

  const ceilingSlabs: SlabDef[] = [
    { minX: -22.3, maxX: 22.3, minZ: -12.8, maxZ: 12.8, y: FLOOR_HEIGHT + CEILING_HEIGHT, thickness: 0.25, material: 'ceiling' },
  ];

  const lights: LightDef[] = [
    { x: 12.8, y: FLOOR_HEIGHT + 2.6, z: -7.2, color: 0xcc1122, intensity: 1.6, distance: 10, mode: 'static' },
    ...[-11, 0, 11].flatMap((lx) => [
      { x: lx, y: 2.95, z: 0, color: 0xffe0a6, intensity: 0, distance: 12, mode: 'corridor' as const },
      { x: lx, y: FLOOR_HEIGHT + 2.95, z: 0, color: 0xffe0a6, intensity: 0, distance: 12, mode: 'corridor' as const },
    ]),
    // AC-70 / V3.3-03: Classic dorm indoor faulty fluorescent tubes & emergency exit signs (100% wall/slab collision-free)
    // 1F stairwells (under 2F landing slab y=3.20), lobby & dorm wings
    { x: -17.4, y: 2.85, z: 2.2, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 0.6 },
    { x: 17.4, y: 2.85, z: 2.2, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 1.7 },
    { x: -1.0, y: 2.85, z: 10.5, color: 0x4ade80, intensity: 1.3, distance: 13, mode: 'emergency_exit', phase: 2.4 },
    { x: -12.8, y: 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.45, distance: 13, mode: 'faulty_tube', phase: 3.1 },
    { x: -6.4, y: 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.4, distance: 13, mode: 'faulty_tube', phase: 4.2 },
    { x: 0.0, y: 2.88, z: -7.5, color: 0xc4e6ea, intensity: 1.45, distance: 13, mode: 'faulty_tube', phase: 5.3 },
    { x: 6.4, y: 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.4, distance: 13, mode: 'faulty_tube', phase: 6.4 },
    { x: -13.2, y: 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.4, distance: 13, mode: 'faulty_tube', phase: 7.5 },
    { x: 8.8, y: 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.4, distance: 13, mode: 'faulty_tube', phase: 8.2 },
    { x: 13.6, y: 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.4, distance: 13, mode: 'faulty_tube', phase: 8.8 },
    // 2F stairwells & centered dorm/utility rooms (strictly clear of x=±9.6 partition walls)
    { x: -19.8, y: FLOOR_HEIGHT + 2.85, z: -10.8, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 9.2 },
    { x: 19.8, y: FLOOR_HEIGHT + 2.85, z: -10.8, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 10.1 },
    { x: -12.8, y: FLOOR_HEIGHT + 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 11.3 },
    { x: -6.4, y: FLOOR_HEIGHT + 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 11.9 },
    { x: 0.0, y: FLOOR_HEIGHT + 2.88, z: -7.5, color: 0xc4e6ea, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 12.4 },
    { x: 6.4, y: FLOOR_HEIGHT + 2.88, z: -7.5, color: 0xd9f2e6, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 12.9 },
    { x: -12.8, y: FLOOR_HEIGHT + 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 13.5 },
    { x: -6.4, y: FLOOR_HEIGHT + 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 14.0 },
    { x: 6.4, y: FLOOR_HEIGHT + 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 14.6 },
    { x: 12.8, y: FLOOR_HEIGHT + 2.88, z: 7.5, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 15.2 },
  ];

  const signposts: SignpostDef[] = [
    { id: 'c_exit', text: '★ 1F 宿舍大铁门', x: -1.0, y: 2.85, z: 12.2, yaw: Math.PI, color: 0x22c55e },
    { id: 'c_west1', text: '← 西楼梯', x: -16.0, y: 2.85, z: 0, yaw: Math.PI / 2, color: 0x22c55e },
    { id: 'c_east1', text: '东楼梯 →', x: 16.0, y: 2.85, z: 0, yaw: -Math.PI / 2, color: 0x22c55e },
  ];

  return {
    id: 'classic_dorm',
    name: '经典 404 老宿舍楼',
    version: 'dorm-v1',
    playableAreaM2: 2288,
    isOutdoorCampus: false,
    floors: [0, 1],
    bounds: { minX: -22, maxX: 22, minZ: -12.6, maxZ: 16.0 },
    rooms,
    walls,
    floorSlabs,
    ceilingSlabs,
    doors,
    hidingSpots,
    stairs,
    landings,
    wraithAnchors,
    spectralNodes: [],
    fusePanelSpots,
    lootSpots,
    detentionCells: [
      {
        id: 'cell_classic',
        name: '1F 禁闭小黑屋',
        roomId: 'f1_cell',
        doorId: 'door_cell',
        trapPoint: { x: 4.4, y: 0, z: 8.2 },
        rescueExit: { x: 4.4, y: 0, z: 1.2 },
      },
    ],
    exitGates: [
      {
        id: 'gate_classic',
        name: '1F 宿舍大铁门',
        controlPoint: { x: -1.0, y: 0, z: 11.4 },
        wallBox: exitGateWallBox,
        escapeZone: { minX: -2.3, maxX: 0.3, minZ: 13.0, maxZ: 15.8, yMin: -0.5, yMax: 2.5, floor: 0 },
      },
    ],
    mapBoards: [],
    signposts,
    lights,
    props: [],
    survivorSpawns: [
      { x: -1.0, y: 0, z: 6.0 },
      { x: -2.6, y: 0, z: 7.4 },
      { x: 0.8, y: 0, z: 7.4 },
      { x: -1.0, y: 0, z: 4.2 },
      { x: -2.8, y: 0, z: 5.2 },
      { x: 0.8, y: 0, z: 5.2 },
    ],
    ghostSpawns: [
      { x: 12.8, y: FLOOR_HEIGHT, z: -6.0 },
      { x: 0.0, y: FLOOR_HEIGHT, z: 0.0 },
    ],
    minionSpawns: [
      { x: -12.8, y: 0, z: 0.0 },
      { x: 12.8, y: 0, z: 0.0 },
      { x: -12.8, y: FLOOR_HEIGHT, z: 0.0 },
      { x: 12.8, y: FLOOR_HEIGHT, z: 0.0 },
    ],
    cellTrapPoint: { x: 4.4, y: 0, z: 8.2 },
    wardenTerminalPoint: { x: -7.4, y: 0, z: 5.2 },
    exitGateControlPoint: { x: -1.0, y: 0, z: 11.4 },
    exitGateWallBox,
    escapeZone: { minX: -2.3, maxX: 0.3, minZ: 13.0, maxZ: 15.8, floor: 0 },
    aiPatrolWaypoints: [
      { x: 14.0, y: 0, z: 0 },
      { x: 0.0, y: 0, z: 0 },
      { x: -14.0, y: 0, z: 0 },
      { x: -17.4, y: 0, z: 0 },
      { x: -17.4, y: 0, z: 3.4 },
      { x: -20.4, y: 0, z: 3.4 },
      { x: -20.4, y: FLOOR_HEIGHT, z: -11.2 },
      { x: -17.4, y: FLOOR_HEIGHT, z: -11.2 },
      { x: -17.4, y: FLOOR_HEIGHT, z: 0 },
      { x: -14.0, y: FLOOR_HEIGHT, z: 0 },
      { x: 0.0, y: FLOOR_HEIGHT, z: 0 },
      { x: 14.0, y: FLOOR_HEIGHT, z: 0 },
      { x: 17.4, y: FLOOR_HEIGHT, z: 0 },
      { x: 17.4, y: FLOOR_HEIGHT, z: -11.2 },
      { x: 20.4, y: FLOOR_HEIGHT, z: -11.2 },
      { x: 20.4, y: 0, z: 3.4 },
      { x: 17.4, y: 0, z: 3.4 },
      { x: 17.4, y: 0, z: 0 },
    ],
    soundRadiusScale: 1.0,
    trappedBleedSec: TRAPPED_BLEED_DURATION,
    itemSpawnCount: 14,
  };
}

export const CLASSIC_DORM_MAP: DormMapData = buildClassicDormMap();
export const ABANDONED_CAMPUS_MAP: DormMapData = buildAbandonedCampusMap();

export const MAP_REGISTRY: Record<MapId, DormMapData> = {
  abandoned_campus: ABANDONED_CAMPUS_MAP,
  classic_dorm: CLASSIC_DORM_MAP,
};

/** Backward-compatible default export referencing classic dorm for legacy imports */
export const MAP_DATA: DormMapData = CLASSIC_DORM_MAP;

export function getMapData(mapId: MapId = DEFAULT_MAP_ID): DormMapData {
  return MAP_REGISTRY[mapId] ?? MAP_REGISTRY[DEFAULT_MAP_ID];
}

export function getFloorLevel(y: number): FloorLevel {
  if (y <= -FLOOR_HEIGHT * 0.5) return -1;
  if (y >= FLOOR_HEIGHT * 0.5) return 1;
  return 0;
}

export function getFloorLabel(y: number): string {
  const f = getFloorLevel(y);
  return f === -1 ? 'B1' : f === 1 ? '2F' : '1F';
}

export function getRoomAt(
  x: number,
  y: number,
  z: number,
  map: DormMapData = CLASSIC_DORM_MAP,
): RoomZone | null {
  const floor = getFloorLevel(y);
  for (const r of map.rooms) {
    if (r.floor === floor && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r;
    }
  }
  return null;
}

/**
 * V3.2-01 / AC-65: Accurate indoor/outdoor check across multi-story buildings & skybridges.
 * - Classic dorm & B1 basement (y < -0.5) are always indoors.
 * - 2F glass skybridge roof (material='glass_floor') only counts as indoor on 2F, never for 1F courtyard beneath.
 * - Standard 1F & 2F building ceilings cover up to FLOOR_HEIGHT + CEILING_HEIGHT + 0.4 (7.2m) so 1F West Dorm
 *   and 1F North Teaching Building under 2F roofs (6.8m) are accurately detected as indoors.
 */
export function isPointIndoors(map: DormMapData, x: number, y: number, z: number): boolean {
  if (!map.isOutdoorCampus) return true;
  if (y < -0.5) return true;
  const maxRoofDelta = FLOOR_HEIGHT + CEILING_HEIGHT + 0.4;
  for (const c of map.ceilingSlabs) {
    if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
    if (c.material === 'glass_floor') {
      if (y >= FLOOR_HEIGHT * 0.65 && c.y > y + 0.5 && c.y <= y + 4.0) {
        return true;
      }
      continue;
    }
    if (c.y > y + 0.5 && c.y <= y + maxRoofDelta) {
      return true;
    }
  }
  return false;
}
