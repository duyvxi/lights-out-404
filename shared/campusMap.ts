import { CAMPUS_TRAPPED_BLEED_DURATION, CEILING_HEIGHT, FLOOR_HEIGHT } from './constants.js';
import type {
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

const WALL_T = 0.34;
const DOOR_W = 1.9;
const B1_Y = -FLOOR_HEIGHT;
const F1_Y = 0;
const F2_Y = FLOOR_HEIGHT;

export function buildAbandonedCampusMap(): DormMapData {
  const walls: WallBox[] = [];
  const doors: DoorDef[] = [];
  const hidingSpots: HidingSpotDef[] = [];
  let wallIdx = 0;

  const floorBaseY = (f: FloorLevel): number => (f === -1 ? B1_Y : f === 1 ? F2_Y : F1_Y);

  const pushBox = (
    floor: FloorLevel | 99,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    yMin: number,
    yMax: number,
    material: WallMaterial,
    blocksStandingSight = true,
  ) => {
    walls.push({
      id: `cw_${wallIdx++}`,
      floor,
      minX,
      maxX,
      minZ,
      maxZ,
      yMin,
      yMax,
      material,
      blocksStandingSight,
    });
  };

  const pushWall = (
    floor: FloorLevel,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    material: WallMaterial = 'concrete',
    height = CEILING_HEIGHT,
  ) => {
    const isH = Math.abs(z1 - z2) < 0.001;
    const minX = isH ? Math.min(x1, x2) : x1 - WALL_T / 2;
    const maxX = isH ? Math.max(x1, x2) : x1 + WALL_T / 2;
    const minZ = isH ? z1 - WALL_T / 2 : Math.min(z1, z2);
    const maxZ = isH ? z1 + WALL_T / 2 : Math.max(z1, z2);
    const yMin = floorBaseY(floor);
    pushBox(floor, minX, maxX, minZ, maxZ, yMin, yMin + height, material, true);
  };

  const pushSpanWall = (
    yMin: number,
    yMax: number,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    material: WallMaterial = 'concrete',
  ) => {
    const isH = Math.abs(z1 - z2) < 0.001;
    const minX = isH ? Math.min(x1, x2) : x1 - WALL_T / 2;
    const maxX = isH ? Math.max(x1, x2) : x1 + WALL_T / 2;
    const minZ = isH ? z1 - WALL_T / 2 : Math.min(z1, z2);
    const maxZ = isH ? z1 + WALL_T / 2 : Math.max(z1, z2);
    pushBox(99, minX, maxX, minZ, maxZ, yMin, yMax, material, true);
  };

  const pushOpeningWall = (
    floor: FloorLevel,
    orientation: 'EW' | 'NS',
    fixedCoord: number,
    start: number,
    end: number,
    openCenter: number,
    openWidth: number,
    material: WallMaterial,
  ) => {
    const seg1End = openCenter - openWidth / 2;
    const seg2Start = openCenter + openWidth / 2;
    if (orientation === 'EW') {
      if (seg1End - start > 0.15) pushWall(floor, start, fixedCoord, seg1End, fixedCoord, material);
      if (end - seg2Start > 0.15) pushWall(floor, seg2Start, fixedCoord, end, fixedCoord, material);
    } else {
      if (seg1End - start > 0.15) pushWall(floor, fixedCoord, start, fixedCoord, seg1End, material);
      if (end - seg2Start > 0.15) pushWall(floor, fixedCoord, seg2Start, fixedCoord, end, material);
    }
  };

  const pushDoorWall = (
    floor: FloorLevel,
    orientation: 'EW' | 'NS',
    fixedCoord: number,
    start: number,
    end: number,
    doorCoord: number,
    doorId: string,
    roomId: string,
    material: WallMaterial = 'concrete',
    opts?: { width?: number; isCellDoor?: boolean; isBlastShutter?: boolean; canInitialBlock?: boolean },
  ) => {
    const width = opts?.width ?? DOOR_W;
    pushOpeningWall(floor, orientation, fixedCoord, start, end, doorCoord, width, material);
    doors.push({
      id: doorId,
      floor,
      x: orientation === 'EW' ? doorCoord : fixedCoord,
      z: orientation === 'EW' ? fixedCoord : doorCoord,
      orientation,
      width,
      roomId,
      isCellDoor: opts?.isCellDoor,
      isBlastShutter: opts?.isBlastShutter,
      canInitialBlock: opts?.canInitialBlock ?? true,
    });
  };

  const makeRoom = (
    id: string,
    name: string,
    zoneGroup: RoomZone['zoneGroup'],
    floor: FloorLevel,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    tag: RoomZone['tag'],
  ): RoomZone => ({
    id,
    name,
    zoneGroup,
    floor,
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    tag,
  });

  // =========================================================
  // Named Zones across B1 / 1F / 2F (34 Distinct Spaces)
  // =========================================================
  const rooms: RoomZone[] = [
    // 1F Outdoor Courtyard & Paths
    makeRoom('c_courtyard', '中央雾夜中庭广场', 'courtyard', 0, -28, 28, -20, 48, 'courtyard'),
    makeRoom('c_west_alley', '西侧雾夜林道', 'courtyard', 0, -58, -28, -48, -12, 'courtyard'),
    makeRoom('c_south_walk', '正南主校门广场', 'courtyard', 0, -58, 58, 38, 48, 'lobby'),
    makeRoom('c_backhill', '东北后山小道与铁栅门', 'backhill', 0, 34, 58, -48, -14, 'backhill'),

    // West Zone: Old Dormitory (1F + 2F)
    makeRoom('d1_gallery', '老宿舍 1F 东长廊', 'dorm', 0, -36, -30, -12, 38, 'hall'),
    makeRoom('d1_stair', '老宿舍 1F 上行楼梯间', 'dorm', 0, -56, -36, -12, -2, 'stair'),
    makeRoom('d1_101', '老宿舍 101 寝室', 'dorm', 0, -56, -36, -2, 6, 'dorm'),
    makeRoom('d1_wash', '老宿舍 1F 公共水房', 'dorm', 0, -56, -36, 6, 13, 'washroom'),
    makeRoom('d1_warden', '宿管监控值班室', 'dorm', 0, -56, -36, 13, 20, 'warden'),
    makeRoom('d1_cell', '西区·宿舍禁闭小黑屋', 'dorm', 0, -56, -36, 20, 26, 'cell'),
    makeRoom('d1_b1stair', '老宿舍地下楼梯口', 'dorm', 0, -56, -36, 26, 38, 'stair'),

    makeRoom('d2_gallery', '老宿舍 2F 东长廊', 'dorm', 1, -36, -30, -12, 26, 'hall'),
    makeRoom('d2_stair', '老宿舍 2F 楼梯平台', 'dorm', 1, -56, -36, -12, -2, 'stair'),
    makeRoom('d2_201', '老宿舍 201 寝室', 'dorm', 1, -56, -36, -2, 8, 'dorm'),
    makeRoom('d2_laundry', '老宿舍 2F 公共洗衣房', 'dorm', 1, -56, -36, 8, 17, 'laundry'),
    makeRoom('d2_404', '404 诡异血屋', 'dorm', 1, -56, -36, 17, 26, 'room404'),

    // 2F Glass Skybridge
    makeRoom('skybridge_2f', '2F 玻璃空中连廊', 'skybridge', 1, -35, -29, -26, -12, 'skybridge'),

    // North Zone: Abandoned Teaching Building (1F + 2F)
    makeRoom('t1_lecture', '教学楼 1F 阶梯大教室', 'teaching', 0, -34, -6, -46, -26, 'lecture'),
    makeRoom('t1_foyer', '教学楼 1F 中央大厅', 'teaching', 0, -6, 6, -46, -26, 'hall'),
    makeRoom('t1_cell', '北区·教学楼禁闭铁笼', 'teaching', 0, 6, 16, -36, -26, 'cell'),
    makeRoom('t1_archive', '教学楼 1F 教务档案室', 'teaching', 0, 6, 22, -46, -36, 'study'),
    makeRoom('t1_east_pass', '教学楼 1F 东侧过道', 'teaching', 0, 16, 34, -36, -26, 'hall'),
    makeRoom('t1_stair', '教学楼 1F 上行楼梯间', 'teaching', 0, 22, 34, -46, -36, 'stair'),

    makeRoom('t2_gallery', '教学楼 2F 回字观景廊', 'teaching', 1, -34, 34, -32, -26, 'hall'),
    makeRoom('t2_specimen', '教学楼 2F 生物标本室', 'teaching', 1, -34, -10, -46, -32, 'specimen'),
    makeRoom('t2_art', '教学楼 2F 旧美术阶梯室', 'teaching', 1, -10, 8, -46, -32, 'study'),
    makeRoom('t2_library', '教学楼 2F 废弃图书室', 'teaching', 1, 8, 22, -46, -32, 'storage'),
    makeRoom('t2_stair', '教学楼 2F 东楼梯平台', 'teaching', 1, 22, 34, -46, -32, 'stair'),

    // East Zone: Old Canteen & Misty Bathhouse (1F)
    makeRoom('e1_bath', '东区·迷雾公共大澡堂', 'bathhouse', 0, 30, 56, -14, 6, 'bathhouse'),
    makeRoom('e1_canteen', '东区·旧食堂餐桌大厅', 'canteen', 0, 30, 46, 6, 26, 'canteen'),
    makeRoom('e1_freezer', '东区·食堂后厨白雾冷库', 'canteen', 0, 46, 56, 6, 20, 'freezer'),
    makeRoom('e1_b1stair', '食堂东南地下楼梯口', 'canteen', 0, 30, 56, 26, 38, 'stair'),

    // B1 Underground Boiler & Utility Tunnels
    makeRoom('b1_boiler', 'B1 地下锅炉房大堂', 'basement', -1, -16, 16, -10, 10, 'boiler'),
    makeRoom('b1_west_tunnel', 'B1 西翼防爆配电管廊', 'basement', -1, -56, -16, -3, 36, 'tunnel'),
    makeRoom('b1_east_tunnel', 'B1 东翼防爆配电管廊', 'basement', -1, 16, 56, -3, 36, 'tunnel'),
    makeRoom('b1_north_tunnel', 'B1 北翼教学地下管廊', 'basement', -1, -6, 6, -35, -10, 'tunnel'),
  ];

  // =========================================================
  // 1. Campus Outer Perimeter Walls (116m x 96m) & Dual Exit Gates
  // =========================================================
  // North outer wall (Z = -48)
  pushSpanWall(0, 5.2, -58, -48, 58, -48, 'campus_wall');
  // West outer wall (X = -58)
  pushSpanWall(0, 5.2, -58, -48, -58, 48, 'campus_wall');
  // South outer wall (Z = +48) with Exit Gate A gap at X in [-3.2, +3.2]
  pushSpanWall(0, 5.2, -58, 48, -3.2, 48, 'campus_wall');
  pushSpanWall(0, 5.2, 3.2, 48, 58, 48, 'campus_wall');
  // South Exit Vestibule (Z: 48..53.6)
  pushSpanWall(0, 4.0, -3.2, 48, -3.2, 53.6, 'iron');
  pushSpanWall(0, 4.0, 3.2, 48, 3.2, 53.6, 'iron');
  pushSpanWall(0, 4.0, -3.2, 53.6, 3.2, 53.6, 'iron');

  // East outer wall (X = +58) with Exit Gate B gap at Z in [-37.2, -30.8]
  pushSpanWall(0, 5.2, 58, -48, 58, -37.2, 'campus_wall');
  pushSpanWall(0, 5.2, 58, -30.8, 58, 48, 'campus_wall');
  // Northeast Backhill Exit Vestibule (X: 58..63.6)
  pushSpanWall(0, 4.0, 58, -37.2, 63.6, -37.2, 'iron');
  pushSpanWall(0, 4.0, 58, -30.8, 63.6, -30.8, 'iron');
  pushSpanWall(0, 4.0, 63.6, -37.2, 63.6, -30.8, 'iron');

  // =========================================================
  // 2. Central Courtyard & Backhill Outdoor Kiting Obstacles
  // =========================================================
  // Signal tower iron base (centerpiece landmark)
  pushBox(0, -1.3, 1.3, 6.7, 9.3, 0, 3.2, 'iron', true);
  // Campus Notice Map Board #1 pillar (just north of notice interaction point)
  pushBox(0, -1.6, 1.6, 14.8, 15.4, 0, 2.5, 'dark_wood', true);
  // Courtyard low stone monument & broken basketball court planters
  pushBox(0, -16.5, -13.0, 22.8, 24.4, 0, 1.6, 'stair_wall', true);
  pushBox(0, 13.0, 16.5, 22.8, 24.4, 0, 1.6, 'stair_wall', true);
  pushBox(0, -15.2, -13.4, -1.0, 0.8, 0, 2.2, 'hedge', true);
  pushBox(0, 13.4, 15.2, -1.0, 0.8, 0, 2.2, 'hedge', true);
  pushBox(0, -15.0, -12.6, -12.2, -10.4, 0, 2.2, 'hedge', true);
  pushBox(0, 12.6, 15.0, -12.2, -10.4, 0, 2.2, 'hedge', true);
  pushBox(0, -19.0, -16.8, 33.0, 35.0, 0, 2.2, 'hedge', true);
  pushBox(0, 16.8, 19.0, 33.0, 35.0, 0, 2.2, 'hedge', true);
  // Backhill dark pine clusters & guard post wall
  pushBox(0, 43.0, 45.4, -40.5, -38.2, 0, 2.5, 'hedge', true);
  pushBox(0, 46.5, 48.8, -28.0, -25.8, 0, 2.5, 'hedge', true);
  // West alley fallen fence obstacles
  pushBox(0, -45.5, -43.5, -32.0, -29.5, 0, 2.0, 'hedge', true);

  // =========================================================
  // 3. West Zone: Old Dormitory Building (1F + 2F, X: -56..-30, Z: -12..38)
  // =========================================================
  // 1F+2F shared shell for Z: -12..26
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -56, -12, -56, 26, 'concrete');
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -56, -12, -36, -12, 'concrete');
  pushWall(0, -36, -12, -30, -12, 'concrete'); // 2F is open at X: -35..-30 onto Skybridge!
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -56, 26, -36, 26, 'concrete');
  pushWall(1, -36, 26, -30, 26, 'concrete'); // 2F south gallery end
  // 1F South basement-stair wing shell (Z: 26..38)
  pushWall(0, -56, 26, -56, 38, 'stair_wall');
  pushWall(0, -56, 38, -30, 38, 'stair_wall');
  pushWall(0, -30, 26, -30, 38, 'concrete');

  // Dorm East facade facing Courtyard (X = -30): 1F has two wide open archways (Z = -5 and Z = +16)
  pushWall(0, -30, -12, -30, -7, 'concrete');
  pushWall(0, -30, -3, -30, 14, 'concrete');
  pushWall(0, -30, 18, -30, 26, 'concrete');
  // 2F East facade is solid concrete
  pushWall(1, -30, -12, -30, 26, 'concrete');

  // Dorm 1F↔2F Stairwell (Z: -12..-2, X: -56..-36)
  // Ramp in Z: -11.5..-7.5, X: -40 -> -52 (Y: 0 -> 3.6); 2F landing X: -56..-52; 2F return lane Z: -6.5..-2.2
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -52, -7.0, -36, -7.0, 'stair_wall'); // Mid divider
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -56, -2, -36, -2, 'concrete'); // South wall of stairwell
  pushWall(0, -52, -7.0, -52, -2, 'stair_wall'); // Block 1F from walking under 2F landing
  pushWall(1, -40, -12, -40, -7.0, 'stair_wall'); // 2F guardrail at ramp bottom
  pushWall(0, -36, -7.0, -36, -2, 'stair_wall'); // 1F only enters north lane (-12..-7)
  pushWall(1, -36, -12, -36, -7.0, 'stair_wall'); // 2F only exits south lane (-7..-2)

  // Dorm 1F Room Partitions (Z: -2..26) & Doors along X = -36
  pushWall(0, -56, 6, -36, 6, 'tile');
  pushWall(0, -56, 13, -36, 13, 'concrete');
  pushWall(0, -56, 20, -36, 20, 'iron');
  pushDoorWall(0, 'NS', -36, -2, 6, 2.0, 'door_d1_101', 'd1_101', 'concrete');
  pushDoorWall(0, 'NS', -36, 6, 13, 9.5, 'door_d1_wash', 'd1_wash', 'tile', { canInitialBlock: false });
  pushDoorWall(0, 'NS', -36, 13, 20, 16.5, 'door_d1_warden', 'd1_warden', 'dark_wood', { canInitialBlock: false });
  pushDoorWall(0, 'NS', -36, 20, 26, 23.0, 'door_cell_dorm', 'd1_cell', 'iron', {
    isCellDoor: true,
    canInitialBlock: false,
  });

  // Dorm 1F↔B1 Stairwell (Z: 26..38, X: -56..-36)
  // Ramp in Z: 26.5..30.0, X: -40 -> -52 (Y: 0 -> -3.6); B1 landing X: -56..-52, Z: 26..36; B1 tunnel runs East at Z: 30.5..36 then North along X: -40..-34
  pushSpanWall(B1_Y, CEILING_HEIGHT, -52, 30.3, -40, 30.3, 'stair_wall'); // Mid divider B1+1F (stops at X=-40 so B1 North leg X:-40..-34 is wide open!)
  pushWall(0, -40, 30.3, -36, 30.3, 'stair_wall'); // 1F-only continuation
  pushWall(0, -36, 30.3, -36, 38, 'stair_wall'); // 1F only enters north lane (26..30.3)
  pushWall(0, -52, 30.3, -52, 38, 'stair_wall'); // 1F guardrail over B1 south lane
  // B1 outer walls around West Dorm basement landing (V2-01: seal Z=26 all the way to X=-40!)
  pushWall(-1, -56, 26, -56, 36.2, 'boiler_rust');
  pushWall(-1, -56, 26, -40, 26, 'boiler_rust');
  pushWall(-1, -56, 36.2, -34, 36.2, 'boiler_rust');

  // Dorm 2F Room Partitions (Z: -2..26) & Doors along X = -36
  pushWall(1, -56, 8, -36, 8, 'tile');
  pushWall(1, -56, 17, -36, 17, 'blood_404');
  pushDoorWall(1, 'NS', -36, -2, 8, 3.0, 'door_d2_201', 'd2_201', 'concrete');
  pushDoorWall(1, 'NS', -36, 8, 17, 12.5, 'door_d2_laundry', 'd2_laundry', 'tile', { canInitialBlock: false });
  pushDoorWall(1, 'NS', -36, 17, 26, 21.5, 'door_d2_404', 'd2_404', 'blood_404', { canInitialBlock: false });

  // =========================================================
  // 4. 2F Glass Skybridge (X: -34.5..-29.5, Z: -26..-12, Y: +3.6)
  // =========================================================
  pushWall(1, -34.5, -26, -34.5, -12, 'glass_bridge', 2.4);
  pushWall(1, -29.5, -26, -29.5, -12, 'glass_bridge', 2.4);
  // Close 2F Dorm North gap outside skybridge (X: -36..-34.5)
  pushWall(1, -36, -12, -34.5, -12, 'concrete');

  // =========================================================
  // 5. North Zone: Abandoned Teaching Building (1F + 2F, X: -34..34, Z: -46..-26)
  // =========================================================
  // North outer wall (both floors)
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, -34, -46, 34, -46, 'teaching_wall');
  // West outer wall: 1F has side door to West Alley at Z = -30; 2F solid
  pushOpeningWall(0, 'NS', -34, -46, -26, -30, 3.0, 'teaching_wall');
  pushWall(1, -34, -46, -34, -26, 'teaching_wall');
  // East outer wall: 1F has wide doorway at Z = -28.6 to Backhill Path (clear of stair_teach_up Z:-43..-31); 2F solid
  pushOpeningWall(0, 'NS', 34, -46, -26, -28.6, 3.4, 'teaching_wall');
  pushWall(1, 34, -46, 34, -26, 'teaching_wall');
  // South facade (Z = -26):
  // 1F has wide main Courtyard entrance at X: -2.5..+2.5 and side Lecture exit at X: -22..-19
  pushWall(0, -34, -26, -22, -26, 'teaching_wall');
  pushWall(0, -19, -26, -2.5, -26, 'teaching_wall');
  pushWall(0, 2.5, -26, 34, -26, 'teaching_wall');
  // 2F South facade has open Skybridge junction at X: -34..-29.5
  pushWall(1, -29.5, -26, 34, -26, 'teaching_wall');

  // Teaching 1F Internal Partitions
  // Lecture Hall West divider (X = -6, open double archway at Z = -30)
  pushOpeningWall(0, 'NS', -6, -46, -26, -30, 3.8, 'teaching_wall');
  // Lecture Hall Kiting Desk Rows (low obstacles 0..0.95m — block movement, stand-peekable, thrilling loop!)
  for (const deskZ of [-41.5, -37.2, -33.0]) {
    pushBox(0, -29.5, -21.5, deskZ - 0.55, deskZ + 0.55, 0, 0.95, 'wood_desk', false);
    pushBox(0, -18.0, -10.0, deskZ - 0.55, deskZ + 0.55, 0, 0.95, 'wood_desk', false);
  }
  // Front Podium & Blackboard against North wall
  pushBox(0, -22.5, -17.0, -45.2, -44.0, 0, 1.0, 'dark_wood', false);

  // North Teaching 1F↔B1 Basement Shaft (X: -5..-1, Z: -44 -> -34 descending to B1)
  pushSpanWall(B1_Y, CEILING_HEIGHT, -5.0, -44.0, -5.0, -34.0, 'stair_wall');
  pushSpanWall(B1_Y, CEILING_HEIGHT, -1.0, -44.0, -1.0, -34.0, 'stair_wall');
  // V2-02: 1F guardrail across south drop-off end of shaft (B1 underneath remains wide open!)
  pushWall(0, -5.0, -34.0, -1.0, -34.0, 'stair_wall');
  // Foyer East wall separating Foyer (X: -6..6) from Cell & Archive
  pushDoorWall(0, 'NS', 6, -36, -26, -31.0, 'door_cell_teach', 't1_cell', 'iron', {
    isCellDoor: true,
    canInitialBlock: false,
  });
  pushWall(0, 6, -46, 6, -36, 'teaching_wall');
  // Detention Cage #2 East wall & North wall (X: 6..16, Z: -36..-26)
  pushWall(0, 16, -36, 16, -26, 'iron');
  pushWall(0, 6, -36, 16, -36, 'iron');
  // Archive Room South wall with door (X: 16..22 open to east pass, door on Z = -36 at X = 19)
  pushDoorWall(0, 'EW', -36, 16, 22, 19.0, 'door_t1_archive', 't1_archive', 'teaching_wall', {
    canInitialBlock: false,
  });
  pushWall(0, 22, -46, 22, -36, 'teaching_wall');

  // Teaching 1F↔2F Stairwell (X: 22..34, Z: -46..-36)
  // Ramp in Z: -45.5..-41.5, X: 23 -> 31.5 (Y: 0 -> 3.6); 2F landing X: 31.5..34; 2F return lane Z: -40.5..-36
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, 22, -41.0, 31.5, -41.0, 'stair_wall');
  pushWall(0, 31.5, -41.0, 31.5, -36, 'stair_wall'); // Block 1F walking under 2F landing
  pushWall(1, 23, -46, 23, -41.0, 'stair_wall'); // 2F guardrail
  // 1F entry to ramp at X = 22..26 on Z = -36? Wait: ramp starts at X=23, Z=-43.5!
  // Let's open East Pass (Z: -36..-26) directly north into ramp entrance at X: 22..25, Z = -41..-36!
  // Make X = 22 solid only on Z: -46..-41? Even simpler:
  // On 1F, player walks from East Pass (Z=-31, X=25) NORTH through open Z=-36 (X:22..31.5) into Z=-40..-36, Wait: mid divider is at Z=-41!
  // So let's put ramp on SOUTH lane (Z: -40.5..-36.5) and 2F return on NORTH lane (Z: -45.5..-41.5)!
  // Let's verify:
  // 1F East Pass is at Z: -36..-26. Walk north into X: 23..26, Z: -38.5 -> climb East to X=31.5 (Y=3.6) -> 2F landing X: 31.5..34, Z: -46..-36 -> walk West on 2F along Z: -43.5? No, 2F gallery is at Z: -32..-26!
  // EVEN CLEANER: Teaching 1F↔2F Ramp runs along Z!
  // X: 28.5..33.5, Z: -31 -> -43 (1F at Z = -31, climbs North to 2F at Z = -43)!
  // 2F landing at X: 24..34, Z: -46..-43 -> walks South on 2F inner lane (X: 24..28) straight into 2F Gallery (Z: -32..-26)!!
  // Let's remove the X-ramp walls above and use this super-clean Z-ramp (we'll replace the 4 lines cleanly right below)!
  walls.splice(walls.length - 4, 4); // Cleanly pop the 4 trial lines above
  // 1F+2F divider between East Pass/2F Gallery and Z-ramp shaft along X = 28.2 (Z: -43..-31)
  pushSpanWall(0, F2_Y + CEILING_HEIGHT, 28.2, -43, 28.2, -31, 'stair_wall');
  // Separate Teaching stairwell from Archive (1F) / Library (2F) along X = 22 (Z: -46..-36 on 1F, Z: -46..-32 on 2F)
  pushWall(0, 22, -46, 22, -36, 'teaching_wall');
  pushWall(1, 22, -46, 22, -32, 'teaching_wall');
  // 1F block under 2F north landing (Z = -43, X: 22..28.2) & block 1F inner lane (Z = -36, X: 22..28.2)
  pushWall(0, 22, -36, 28.2, -36, 'stair_wall');
  // 2F guardrail at ramp bottom (Z = -31, X: 28.2..34) so 2F can't step off south edge
  pushWall(1, 28.2, -31, 34, -31, 'stair_wall');

  // Teaching 2F Rooms (Z: -46..-32) & Doors along Z = -32
  pushWall(1, -10, -46, -10, -32, 'teaching_wall');
  pushWall(1, 8, -46, 8, -32, 'teaching_wall');
  pushDoorWall(1, 'EW', -32, -34, -10, -22, 'door_t2_specimen', 't2_specimen', 'teaching_wall', {
    canInitialBlock: false,
  });
  pushDoorWall(1, 'EW', -32, -10, 8, -1, 'door_t2_art', 't2_art', 'teaching_wall');
  pushDoorWall(1, 'EW', -32, 8, 22, 15, 'door_t2_library', 't2_library', 'teaching_wall');
  // Specimen room green glass tanks (kiting pillars)
  pushBox(1, -27.5, -25.5, -41.5, -39.5, F2_Y, F2_Y + 2.4, 'glass_bridge', true);
  pushBox(1, -18.5, -16.5, -41.5, -39.5, F2_Y, F2_Y + 2.4, 'glass_bridge', true);
  // Library bookshelf rows
  pushBox(1, 11.0, 12.2, -43.0, -36.0, F2_Y, F2_Y + 2.2, 'dark_wood', true);
  pushBox(1, 17.8, 19.0, -43.0, -36.0, F2_Y, F2_Y + 2.2, 'dark_wood', true);

  // =========================================================
  // 6. East Zone: Old Canteen & Misty Bathhouse (1F, X: 30..56, Z: -14..38)
  // =========================================================
  // Outer shell (1F only)
  pushWall(0, 30, -14, 56, -14, 'canteen_tile'); // North wall
  pushWall(0, 56, -14, 56, 38, 'canteen_tile'); // East wall
  pushWall(0, 30, 38, 56, 38, 'stair_wall'); // South wall
  // West facade facing Courtyard (X = 30) with wide Bathhouse door (Z = -4) and Canteen entrance (Z = +16)
  pushWall(0, 30, -14, 30, -6, 'canteen_tile');
  pushWall(0, 30, -2, 30, 14, 'canteen_tile');
  pushWall(0, 30, 18, 30, 38, 'canteen_tile');

  // Divider between Bathhouse (Z: -14..6) and Canteen (Z: 6..26) with internal doorway at X = 36
  pushDoorWall(0, 'EW', 6, 30, 46, 36, 'door_e1_bath_canteen', 'e1_bath', 'canteen_tile', {
    canInitialBlock: false,
  });
  pushWall(0, 46, 6, 56, 6, 'iron');

  // Bathhouse Half-Height Tiled Shower Labyrinth (y: 0..1.55m — crouching breaks LOS!)
  pushBox(0, 36.0, 36.35, -11.5, -4.5, 0, 1.55, 'tile', false);
  pushBox(0, 36.0, 36.35, -1.5, 3.5, 0, 1.55, 'tile', false);
  pushBox(0, 42.5, 42.85, -13.5, -7.5, 0, 1.55, 'tile', false);
  pushBox(0, 42.5, 42.85, -4.5, 2.5, 0, 1.55, 'tile', false);
  pushBox(0, 49.0, 49.35, -11.0, -3.5, 0, 1.55, 'tile', false);
  pushBox(0, 49.0, 49.35, -0.5, 4.5, 0, 1.55, 'tile', false);
  // Cross privacy baffles
  pushBox(0, 38.0, 41.0, -6.0, -5.65, 0, 1.55, 'tile', false);
  pushBox(0, 44.5, 47.5, -2.0, -1.65, 0, 1.55, 'tile', false);

  // Canteen Dining Table Islands (low 0..0.95m kiting tables)
  for (const tx of [34.5, 41.0]) {
    for (const tz of [10.5, 16.5, 22.0]) {
      pushBox(0, tx - 1.8, tx + 1.8, tz - 0.65, tz + 0.65, 0, 0.95, 'wood_desk', false);
    }
  }

  // East Detention Cell #3: Kitchen Cold Freezer (X: 46..56, Z: 6..20)
  pushWall(0, 46, 20, 56, 20, 'iron');
  pushDoorWall(0, 'NS', 46, 6, 20, 13.0, 'door_cell_canteen', 'e1_freezer', 'iron', {
    isCellDoor: true,
    canInitialBlock: false,
  });

  // East Canteen 1F↔B1 Stairwell (X: 38..56, Z: 26..38)
  // Ramp in Z: 26.5..30.0, X: 40 -> 52 (Y: 0 -> -3.6); B1 landing X: 52..56, Z: 26..36; B1 tunnel runs West at Z: 30.5..36 then North along X: 34..40
  pushWall(0, 30, 26, 36, 26, 'concrete'); // Partial wall, open entry X: 36..40 into stair
  pushWall(0, 40, 26, 56, 26, 'stair_wall');
  pushSpanWall(B1_Y, CEILING_HEIGHT, 40, 30.3, 52, 30.3, 'stair_wall'); // Stops at X=40 so B1 North leg X:34..40 is wide open!
  pushWall(0, 38, 30.3, 40, 30.3, 'stair_wall'); // 1F-only continuation
  pushWall(0, 52, 30.3, 52, 38, 'stair_wall'); // 1F guardrail over B1 lane
  pushWall(0, 38, 30.3, 38, 38, 'stair_wall');
  // B1 East landing outer walls (V2-01: seal Z=26 all the way to X=+40!)
  pushWall(-1, 56, 26, 56, 36.2, 'boiler_rust');
  pushWall(-1, 40, 26, 56, 26, 'boiler_rust');
  pushWall(-1, 34, 36.2, 56, 36.2, 'boiler_rust');

  // =========================================================
  // 7. B1 Underground Boiler Hall & Utility Tunnels (Y = -3.6)
  // =========================================================
  // Central Boiler Hall (X: -16..16, Z: -10..10)
  // North wall has North Tunnel opening at X: -5.5..+1.5
  pushWall(-1, -16, -10, -5.5, -10, 'boiler_rust');
  pushWall(-1, 1.5, -10, 16, -10, 'boiler_rust');
  // South wall solid
  pushWall(-1, -16, 10, 16, 10, 'boiler_rust');
  // West wall has West Tunnel opening at Z: -2.8..+2.8
  pushWall(-1, -16, -10, -16, -2.8, 'boiler_rust');
  pushWall(-1, -16, 2.8, -16, 10, 'boiler_rust');
  // East wall has East Tunnel opening at Z: -2.8..+2.8
  pushWall(-1, 16, -10, 16, -2.8, 'boiler_rust');
  pushWall(-1, 16, 2.8, 16, 10, 'boiler_rust');

  // Two massive rusted boiler drums staggered diagonally for fluid figure-8 kiting in B1 Boiler Hall
  pushBox(-1, -9.2, -5.6, -6.2, -2.6, B1_Y, B1_Y + 2.8, 'boiler_rust', true);
  pushBox(-1, 5.6, 9.2, 2.6, 6.2, B1_Y, B1_Y + 2.8, 'boiler_rust', true);

  // B1 North Tunnel (X: -5.5..+1.5, Z: -34..-10) -> meets North Teaching B1 Stair at Z = -34 (X: -5..-1)
  pushWall(-1, -5.5, -34, -5.5, -10, 'boiler_rust');
  pushWall(-1, 1.5, -34, 1.5, -10, 'boiler_rust');
  pushWall(-1, -1.0, -34, 1.5, -34, 'boiler_rust');

  // B1 West Tunnel: horizontal leg (X: -40..-16, Z: -2.8..+2.8) + vertical leg (X: -40..-34, Z: 2.8..36.2)
  // Includes Blast Shutter #1 at X = -19, Z = 0!
  pushWall(-1, -40, -2.8, -16, -2.8, 'boiler_rust');
  pushWall(-1, -34, 2.8, -16, 2.8, 'boiler_rust');
  pushWall(-1, -40, -2.8, -40, 30.3, 'boiler_rust');
  pushWall(-1, -34, 2.8, -34, 36.2, 'boiler_rust');
  pushDoorWall(-1, 'NS', -19.0, -2.8, 2.8, 0.0, 'door_blast_west', 'b1_west_tunnel', 'iron', {
    width: 3.4,
    isBlastShutter: true,
    canInitialBlock: false,
  });

  // B1 East Tunnel: horizontal leg (X: 16..40, Z: -2.8..+2.8) + vertical leg (X: 34..40, Z: 2.8..36.2)
  // Includes Blast Shutter #2 at X = +19, Z = 0!
  pushWall(-1, 16, -2.8, 40, -2.8, 'boiler_rust');
  pushWall(-1, 16, 2.8, 34, 2.8, 'boiler_rust');
  pushWall(-1, 40, -2.8, 40, 30.3, 'boiler_rust');
  pushWall(-1, 34, 2.8, 34, 36.2, 'boiler_rust');
  pushDoorWall(-1, 'NS', 19.0, -2.8, 2.8, 0.0, 'door_blast_east', 'b1_east_tunnel', 'iron', {
    width: 3.4,
    isBlastShutter: true,
    canInitialBlock: false,
  });

  // =========================================================
  // 8. Multi-Floor Stair Ramps (5 Ramps: 2x 1F<->2F, 3x 1F<->B1) & Landings
  // =========================================================
  const stairs: StairRampDef[] = [
    // West Dorm 1F -> 2F (X: -40 -> -52, Z: -11.8..-7.2)
    {
      id: 'stair_dorm_up',
      side: 'dorm_up',
      axis: 'X',
      minX: -52.0,
      maxX: -40.0,
      minZ: -11.8,
      maxZ: -7.2,
      startCoord: -40.0,
      endCoord: -52.0,
      yStart: F1_Y,
      yEnd: F2_Y,
      zBottom: -7.2,
      zTop: -11.8,
    },
    // North Teaching 1F -> 2F (Z: -31.0 -> -43.0, X: 28.4..33.8)
    {
      id: 'stair_teach_up',
      side: 'teach_up',
      axis: 'Z',
      minX: 28.4,
      maxX: 33.8,
      minZ: -43.0,
      maxZ: -31.0,
      startCoord: -31.0,
      endCoord: -43.0,
      yStart: F1_Y,
      yEnd: F2_Y,
      zBottom: -31.0,
      zTop: -43.0,
    },
    // West Dorm 1F -> B1 (X: -40 -> -52, Z: 26.2..30.1)
    {
      id: 'stair_dorm_b1',
      side: 'dorm_b1',
      axis: 'X',
      minX: -52.0,
      maxX: -40.0,
      minZ: 26.2,
      maxZ: 30.1,
      startCoord: -40.0,
      endCoord: -52.0,
      yStart: F1_Y,
      yEnd: B1_Y,
      zBottom: 30.1,
      zTop: 26.2,
    },
    // North Teaching 1F -> B1 (Z: -44.0 -> -34.0, X: -4.8..-1.2)
    {
      id: 'stair_teach_b1',
      side: 'teach_b1',
      axis: 'Z',
      minX: -4.8,
      maxX: -1.2,
      minZ: -44.0,
      maxZ: -34.0,
      startCoord: -44.0,
      endCoord: -34.0,
      yStart: F1_Y,
      yEnd: B1_Y,
      zBottom: -44.0,
      zTop: -34.0,
    },
    // East Canteen 1F -> B1 (X: 40 -> 52, Z: 26.2..30.1)
    {
      id: 'stair_canteen_b1',
      side: 'canteen_b1',
      axis: 'X',
      minX: 40.0,
      maxX: 52.0,
      minZ: 26.2,
      maxZ: 30.1,
      startCoord: 40.0,
      endCoord: 52.0,
      yStart: F1_Y,
      yEnd: B1_Y,
      zBottom: 30.1,
      zTop: 26.2,
    },
  ];

  const landings: LandingZoneDef[] = [
    // Dorm 2F west landing
    { minX: -56.0, maxX: -52.0, minZ: -12.0, maxZ: -2.0, y: F2_Y, snapTolerance: 1.6 },
    // Teaching 2F north landing
    { minX: 22.0, maxX: 34.0, minZ: -46.0, maxZ: -43.0, y: F2_Y, snapTolerance: 1.6 },
    // Dorm B1 landing
    { minX: -56.0, maxX: -52.0, minZ: 26.0, maxZ: 36.2, y: B1_Y, snapTolerance: 1.6 },
    // Canteen B1 landing
    { minX: 52.0, maxX: 56.0, minZ: 26.0, maxZ: 36.2, y: B1_Y, snapTolerance: 1.6 },
    // Teaching B1 landing
    { minX: -5.5, maxX: 1.5, minZ: -34.0, maxZ: -29.0, y: B1_Y, snapTolerance: 1.6 },
  ];

  // =========================================================
  // 9. Floor & Ceiling Slabs (V2-03 & V2-04: Exact Openings for ALL 5 Stair Shafts + Full 2F Dorm Floor!)
  // =========================================================
  const floorSlabs: SlabDef[] = [
    // 1F Courtyard outdoor asphalt split cleanly around all 3 B1 stair shafts:
    //   stair_teach_b1:   X[-4.8..-1.2], Z[-44..-34]
    //   stair_dorm_b1:    X[-52..-40],   Z[26.2..30.1]
    //   stair_canteen_b1: X[40..52],     Z[26.2..30.1]
    { minX: -58, maxX: 58, minZ: -48, maxZ: -44, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -58, maxX: -4.8, minZ: -44, maxZ: -34, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -1.2, maxX: 58, minZ: -44, maxZ: -34, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -58, maxX: 58, minZ: -34, maxZ: 26.2, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -58, maxX: -52, minZ: 26.2, maxZ: 30.1, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -40, maxX: 40, minZ: 26.2, maxZ: 30.1, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: 52, maxX: 58, minZ: 26.2, maxZ: 30.1, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: -58, maxX: 58, minZ: 30.1, maxZ: 48, y: 0, thickness: 0.2, material: 'asphalt' },
    // Exit vestibules
    { minX: -3.5, maxX: 3.5, minZ: 48, maxZ: 54, y: 0, thickness: 0.2, material: 'asphalt' },
    { minX: 58, maxX: 64, minZ: -37.5, maxZ: -30.5, y: 0, thickness: 0.2, material: 'asphalt' },
    // 1F Indoor textured floor overlays (+0.02m above asphalt, leaving stair_teach_b1 shaft open!)
    { minX: -56, maxX: -30, minZ: -12, maxZ: 26, y: 0.02, thickness: 0.04, material: 'dorm_floor' },
    { minX: -34, maxX: -4.8, minZ: -46, maxZ: -26, y: 0.02, thickness: 0.04, material: 'teaching_floor' },
    { minX: -1.2, maxX: 34, minZ: -46, maxZ: -26, y: 0.02, thickness: 0.04, material: 'teaching_floor' },
    { minX: -4.8, maxX: -1.2, minZ: -46, maxZ: -44, y: 0.02, thickness: 0.04, material: 'teaching_floor' },
    { minX: -4.8, maxX: -1.2, minZ: -34, maxZ: -26, y: 0.02, thickness: 0.04, material: 'teaching_floor' },
    { minX: 30, maxX: 56, minZ: -14, maxZ: 26, y: 0.02, thickness: 0.04, material: 'tile_floor' },

    // 2F West Dorm floor (V2-04: X:-56..-52 spans full Z:-12..26! Leaves ONLY ramp shaft X:-52..-40, Z:-12..-7 open!)
    { minX: -56, maxX: -52, minZ: -12, maxZ: 26, y: F2_Y, thickness: 0.36, material: 'dorm_floor' },
    { minX: -52, maxX: -30, minZ: -7, maxZ: 26, y: F2_Y, thickness: 0.36, material: 'dorm_floor' },
    { minX: -40, maxX: -30, minZ: -12, maxZ: -7, y: F2_Y, thickness: 0.36, material: 'dorm_floor' },
    // 2F Glass Skybridge deck
    { minX: -34.5, maxX: -29.5, minZ: -26, maxZ: -12, y: F2_Y, thickness: 0.28, material: 'glass_floor' },
    // 2F North Teaching floor (leaving ramp shaft X:28.2..34, Z:-43..-31 open!)
    { minX: -34, maxX: 28.2, minZ: -46, maxZ: -26, y: F2_Y, thickness: 0.36, material: 'teaching_floor' },
    { minX: 28.2, maxX: 34, minZ: -46, maxZ: -43, y: F2_Y, thickness: 0.36, material: 'teaching_floor' },
    { minX: 28.2, maxX: 34, minZ: -31, maxZ: -26, y: F2_Y, thickness: 0.36, material: 'teaching_floor' },

    // B1 Underground floors
    { minX: -16.2, maxX: 16.2, minZ: -10.2, maxZ: 10.2, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: -56.2, maxX: -16, minZ: -3, maxZ: 3, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: -40.2, maxX: -33.8, minZ: 2.5, maxZ: 36.4, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: -56.2, maxX: -34, minZ: 26, maxZ: 36.4, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: 16, maxX: 40.2, minZ: -3, maxZ: 3, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: 33.8, maxX: 40.2, minZ: 2.5, maxZ: 36.4, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: 34, maxX: 56.2, minZ: 26, maxZ: 36.4, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
    { minX: -5.8, maxX: 1.8, minZ: -35, maxZ: -10, y: B1_Y, thickness: 0.24, material: 'boiler_floor' },
  ];

  const ceilingSlabs: SlabDef[] = [
    // West Dorm 2F Roof + 1F B1-Stair Roof
    { minX: -56.2, maxX: -29.8, minZ: -12.2, maxZ: 26.2, y: F2_Y + CEILING_HEIGHT, thickness: 0.25, material: 'ceiling' },
    { minX: -56.2, maxX: -29.8, minZ: 26.0, maxZ: 38.2, y: CEILING_HEIGHT, thickness: 0.25, material: 'ceiling' },
    // 2F Glass Skybridge Roof
    { minX: -34.6, maxX: -29.4, minZ: -26, maxZ: -12, y: F2_Y + 2.6, thickness: 0.16, material: 'glass_floor' },
    // North Teaching 2F Roof
    { minX: -34.2, maxX: 34.2, minZ: -46.2, maxZ: -25.8, y: F2_Y + CEILING_HEIGHT, thickness: 0.25, material: 'ceiling' },
    // East Canteen & Bathhouse 1F Roof
    { minX: 29.8, maxX: 56.2, minZ: -14.2, maxZ: 38.2, y: CEILING_HEIGHT, thickness: 0.25, material: 'ceiling' },
    // B1 Tunnel & Boiler Ceilings (y = -0.4, cleanly stopping outside all 3 B1 stair ramps!)
    { minX: -16.2, maxX: 16.2, minZ: -10.2, maxZ: 10.2, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
    { minX: -40.0, maxX: -16, minZ: -3, maxZ: 3, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
    { minX: 16, maxX: 40.0, minZ: -3, maxZ: 3, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
    { minX: -40.0, maxX: -33.8, minZ: 2.5, maxZ: 36.2, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
    { minX: 33.8, maxX: 40.0, minZ: 2.5, maxZ: 36.2, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
    { minX: -5.8, maxX: 1.8, minZ: -33.6, maxZ: -10, y: B1_Y + CEILING_HEIGHT, thickness: 0.35, material: 'ceiling' },
  ];

  // =========================================================
  // 10. Hiding Spots Across Dorm, Teaching, Bathhouse, B1 (16 Spots)
  // =========================================================
  const addHide = (
    id: string,
    kind: HidingSpotDef['kind'],
    floor: FloorLevel,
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
      y: floorBaseY(floor),
      z,
      exitX,
      exitZ,
      facingYaw,
    });
  };

  // Dorm 1F & 2F
  addHide('ch_d1_101_w', 'wardrobe', 0, 'd1_101', -54.4, -0.4, -52.8, 0.4, -Math.PI / 2);
  addHide('ch_d1_101_b', 'under_bed', 0, 'd1_101', -50.0, 4.4, -48.5, 3.2, Math.PI);
  addHide('ch_d1_warden_w', 'wardrobe', 0, 'd1_warden', -54.4, 18.4, -52.8, 17.6, -Math.PI / 2);
  addHide('ch_d2_201_w', 'wardrobe', 1, 'd2_201', -54.4, 0.2, -52.8, 1.0, -Math.PI / 2);
  addHide('ch_d2_201_b', 'under_bed', 1, 'd2_201', -49.0, 6.4, -47.5, 5.2, Math.PI);
  addHide('ch_d2_laundry_l', 'locker', 1, 'd2_laundry', -54.4, 15.2, -52.8, 14.4, -Math.PI / 2);
  addHide('ch_d2_404_w', 'wardrobe', 1, 'd2_404', -54.4, 24.4, -52.8, 23.4, -Math.PI / 2);
  // Teaching 1F & 2F
  addHide('ch_t1_archive_l', 'locker', 0, 't1_archive', 8.0, -44.4, 9.2, -43.0, 0);
  addHide('ch_t2_specimen_l', 'locker', 1, 't2_specimen', -32.4, -44.2, -30.8, -43.0, -Math.PI / 2);
  addHide('ch_t2_art_w', 'wardrobe', 1, 't2_art', -8.4, -44.2, -6.8, -43.0, -Math.PI / 2);
  addHide('ch_t2_lib_l', 'locker', 1, 't2_library', 20.4, -44.2, 19.0, -43.0, Math.PI / 2);
  // East Bathhouse & Canteen
  addHide('ch_e1_bath_1', 'shower_stall', 0, 'e1_bath', 39.2, -12.4, 39.2, -10.6, 0);
  addHide('ch_e1_bath_2', 'shower_stall', 0, 'e1_bath', 53.8, -8.0, 52.0, -8.0, Math.PI / 2);
  addHide('ch_e1_bath_3', 'shower_stall', 0, 'e1_bath', 53.8, 2.0, 52.0, 2.0, Math.PI / 2);
  // B1 Boiler Hall lockers
  addHide('ch_b1_boiler_1', 'locker', -1, 'b1_boiler', -14.2, -8.2, -12.6, -7.2, -Math.PI / 2);
  addHide('ch_b1_boiler_2', 'locker', -1, 'b1_boiler', 14.2, 8.2, 12.6, 7.2, Math.PI / 2);

  // =========================================================
  // 11. 6 Spectral Nodes (Single 6-cycle cross-zone order: every +1 jumps across campus regions!)
  // =========================================================
  const spectralNodes: AnchorPointDef[] = [
    { id: 'sn_dorm_wash', name: '西区·老宿舍 1F 水房裂镜', floor: 0, roomId: 'd1_wash', x: -53.2, y: F1_Y, z: 9.5 },
    { id: 'sn_teach_lecture', name: '北区·教学楼 1F 阶梯教室暗角', floor: 0, roomId: 't1_lecture', x: -31.5, y: F1_Y, z: -43.5 },
    { id: 'sn_east_bath', name: '东区·迷雾大澡堂深处镜', floor: 0, roomId: 'e1_bath', x: 53.2, y: F1_Y, z: -11.5 },
    { id: 'sn_dorm_404', name: '西区·2F 404 血屋暗角', floor: 1, roomId: 'd2_404', x: -51.5, y: F2_Y, z: 21.5 },
    { id: 'sn_b1_boiler', name: 'B1·地下锅炉房中央井盖', floor: -1, roomId: 'b1_boiler', x: 0.0, y: B1_Y, z: 0.0 },
    { id: 'sn_teach_specimen', name: '北区·教学楼 2F 生物标本室镜', floor: 1, roomId: 't2_specimen', x: -22.0, y: F2_Y, z: -43.5 },
  ];

  // =========================================================
  // 12. 3 Distributed Detention Cells (Nearest-Cell Trapping)
  // =========================================================
  const detentionCells: DetentionCellDef[] = [
    {
      id: 'cell_dorm',
      name: '西区·老宿舍禁闭小黑屋',
      roomId: 'd1_cell',
      doorId: 'door_cell_dorm',
      trapPoint: { x: -46.0, y: F1_Y, z: 23.0 },
      rescueExit: { x: -34.2, y: F1_Y, z: 23.0 },
    },
    {
      id: 'cell_teach',
      name: '北区·教学楼器材禁闭铁笼',
      roomId: 't1_cell',
      doorId: 'door_cell_teach',
      trapPoint: { x: 11.0, y: F1_Y, z: -31.0 },
      rescueExit: { x: 4.2, y: F1_Y, z: -31.0 },
    },
    {
      id: 'cell_canteen',
      name: '东区·食堂后厨白雾冷库',
      roomId: 'e1_freezer',
      doorId: 'door_cell_canteen',
      trapPoint: { x: 51.0, y: F1_Y, z: 13.0 },
      rescueExit: { x: 44.2, y: F1_Y, z: 13.0 },
    },
  ];

  // =========================================================
  // 13. Dual Linked Exit Gates (South Main Gate + NE Backhill Gate)
  // =========================================================
  const mainGateWallBox: WallBox = {
    id: 'exit_gate_south',
    floor: 0,
    minX: -3.2,
    maxX: 3.2,
    minZ: 47.82,
    maxZ: 48.18,
    yMin: 0,
    yMax: 4.0,
    material: 'iron',
  };
  const backhillGateWallBox: WallBox = {
    id: 'exit_gate_ne',
    floor: 0,
    minX: 57.82,
    maxX: 58.18,
    minZ: -37.2,
    maxZ: -30.8,
    yMin: 0,
    yMax: 4.0,
    material: 'iron',
  };

  const exitGates: ExitGateDef[] = [
    {
      id: 'gate_south',
      name: '正南主校门电动大铁闸',
      controlPoint: { x: -4.2, y: F1_Y, z: 46.2 },
      wallBox: mainGateWallBox,
      escapeZone: { minX: -3.0, maxX: 3.0, minZ: 48.6, maxZ: 53.2, yMin: -0.5, yMax: 2.5, floor: 0 },
    },
    {
      id: 'gate_ne',
      name: '东北后山铁栅门',
      controlPoint: { x: 56.2, y: F1_Y, z: -29.8 },
      wallBox: backhillGateWallBox,
      escapeZone: { minX: 58.6, maxX: 63.2, minZ: -37.0, maxZ: -31.0, yMin: -0.5, yMax: 2.5, floor: 0 },
    },
  ];

  // =========================================================
  // 14. 2 Fixed 5-Second Campus Map Boards (Courtyard + Warden Room)
  // =========================================================
  const mapBoards: MapBoardDef[] = [
    {
      id: 'map_board_courtyard',
      name: '中庭老旧校园公告栏',
      floor: 0,
      x: 0.0,
      y: F1_Y,
      z: 16.0,
      yaw: 0,
    },
    {
      id: 'map_board_warden',
      name: '宿管值班室监控平面图',
      floor: 0,
      x: -44.0,
      y: F1_Y,
      z: 16.5,
      yaw: Math.PI / 2,
    },
  ];

  // =========================================================
  // 15. Fuse Panels (6 Candidates across all 4 indoor zones -> 3 active per match!)
  // =========================================================
  const fusePanelSpots: FusePanelSpotDef[] = [
    { id: 'cp_dorm_1f', roomId: 'd1_wash', zoneGroup: 'dorm', floor: 0, x: -42.0, y: F1_Y, z: 6.8 },
    { id: 'cp_dorm_2f', roomId: 'd2_laundry', zoneGroup: 'dorm', floor: 1, x: -42.0, y: F2_Y, z: 12.5 },
    { id: 'cp_teach_1f', roomId: 't1_archive', zoneGroup: 'teaching', floor: 0, x: 14.0, y: F1_Y, z: -44.6 },
    { id: 'cp_teach_2f', roomId: 't2_library', zoneGroup: 'teaching', floor: 1, x: 15.0, y: F2_Y, z: -44.6 },
    { id: 'cp_east_canteen', roomId: 'e1_canteen', zoneGroup: 'canteen', floor: 0, x: 44.6, y: F1_Y, z: 23.8 },
    { id: 'cp_b1_boiler', roomId: 'b1_boiler', zoneGroup: 'basement', floor: -1, x: 0.0, y: B1_Y, z: 8.8 },
  ];

  // =========================================================
  // 16. Loot Spots (8 Key/Pass + 8 Fuse + 32 Item = 48 Walkable Spots)
  // =========================================================
  const lootSpots: LootSpotDef[] = [
    // Key & Password candidates across distinct zones & floors
    { id: 'ck_dorm_404', roomId: 'd2_404', floor: 1, x: -45.0, y: F2_Y, z: 21.5, tier: 'key' },
    { id: 'ck_dorm_warden', roomId: 'd1_warden', floor: 0, x: -48.5, y: F1_Y, z: 16.5, tier: 'key' },
    { id: 'ck_teach_lecture', roomId: 't1_lecture', floor: 0, x: -20.0, y: F1_Y, z: -43.0, tier: 'key' },
    { id: 'ck_teach_specimen', roomId: 't2_specimen', floor: 1, x: -22.0, y: F2_Y, z: -36.5, tier: 'key' },
    { id: 'ck_teach_lib', roomId: 't2_library', floor: 1, x: 15.0, y: F2_Y, z: -39.0, tier: 'key' },
    { id: 'ck_east_bath', roomId: 'e1_bath', floor: 0, x: 46.0, y: F1_Y, z: -9.5, tier: 'key' },
    { id: 'ck_east_canteen', roomId: 'e1_canteen', floor: 0, x: 38.0, y: F1_Y, z: 13.5, tier: 'key' },
    { id: 'ck_b1_boiler', roomId: 'b1_boiler', floor: -1, x: 0.0, y: B1_Y, z: -6.5, tier: 'key' },

    // Fuse candidates (8 across all regions -> 4 spawned per match)
    { id: 'cf_d1_101', roomId: 'd1_101', floor: 0, x: -45.0, y: F1_Y, z: 2.0, tier: 'fuse' },
    { id: 'cf_d2_201', roomId: 'd2_201', floor: 1, x: -45.0, y: F2_Y, z: 3.0, tier: 'fuse' },
    { id: 'cf_t1_lecture', roomId: 't1_lecture', floor: 0, x: -12.0, y: F1_Y, z: -29.0, tier: 'fuse' },
    { id: 'cf_t2_art', roomId: 't2_art', floor: 1, x: -1.0, y: F2_Y, z: -39.0, tier: 'fuse' },
    { id: 'cf_e1_bath', roomId: 'e1_bath', floor: 0, x: 33.5, y: F1_Y, z: -9.5, tier: 'fuse' },
    { id: 'cf_e1_canteen', roomId: 'e1_canteen', floor: 0, x: 38.0, y: F1_Y, z: 24.0, tier: 'fuse' },
    { id: 'cf_b1_west', roomId: 'b1_west_tunnel', floor: -1, x: -37.0, y: B1_Y, z: 16.0, tier: 'fuse' },
    { id: 'cf_b1_east', roomId: 'b1_east_tunnel', floor: -1, x: 37.0, y: B1_Y, z: 16.0, tier: 'fuse' },

    // 32 Item candidate spots across all 5 zones -> 28 populated per match!
    { id: 'ci_court_1', roomId: 'c_courtyard', floor: 0, x: -8.0, y: F1_Y, z: 12.0, tier: 'item' },
    { id: 'ci_court_2', roomId: 'c_courtyard', floor: 0, x: 8.0, y: F1_Y, z: 12.0, tier: 'item' },
    { id: 'ci_court_3', roomId: 'c_courtyard', floor: 0, x: -20.0, y: F1_Y, z: -6.0, tier: 'item' },
    { id: 'ci_court_4', roomId: 'c_courtyard', floor: 0, x: 20.0, y: F1_Y, z: -6.0, tier: 'item' },
    { id: 'ci_court_5', roomId: 'c_courtyard', floor: 0, x: 0.0, y: F1_Y, z: 32.0, tier: 'item' },
    { id: 'ci_alley_1', roomId: 'c_west_alley', floor: 0, x: -48.0, y: F1_Y, z: -24.0, tier: 'item' },
    { id: 'ci_backhill_1', roomId: 'c_backhill', floor: 0, x: 42.0, y: F1_Y, z: -34.0, tier: 'item' },
    { id: 'ci_backhill_2', roomId: 'c_backhill', floor: 0, x: 52.0, y: F1_Y, z: -22.0, tier: 'item' },
    { id: 'ci_d1_gal', roomId: 'd1_gallery', floor: 0, x: -33.0, y: F1_Y, z: 4.0, tier: 'item' },
    { id: 'ci_d1_101', roomId: 'd1_101', floor: 0, x: -41.0, y: F1_Y, z: 3.5, tier: 'item' },
    { id: 'ci_d1_wash', roomId: 'd1_wash', floor: 0, x: -47.0, y: F1_Y, z: 9.5, tier: 'item' },
    { id: 'ci_d1_warden', roomId: 'd1_warden', floor: 0, x: -40.5, y: F1_Y, z: 15.0, tier: 'item' },
    { id: 'ci_d2_201', roomId: 'd2_201', floor: 1, x: -41.0, y: F2_Y, z: 5.0, tier: 'item' },
    { id: 'ci_d2_laundry', roomId: 'd2_laundry', floor: 1, x: -48.0, y: F2_Y, z: 12.0, tier: 'item' },
    { id: 'ci_d2_404', roomId: 'd2_404', floor: 1, x: -41.5, y: F2_Y, z: 21.0, tier: 'item' },
    { id: 'ci_skybridge', roomId: 'skybridge_2f', floor: 1, x: -32.0, y: F2_Y, z: -19.0, tier: 'item' },
    { id: 'ci_t1_lec_1', roomId: 't1_lecture', floor: 0, x: -25.5, y: F1_Y, z: -35.0, tier: 'item' },
    { id: 'ci_t1_lec_2', roomId: 't1_lecture', floor: 0, x: -14.0, y: F1_Y, z: -39.5, tier: 'item' },
    { id: 'ci_t1_foyer', roomId: 't1_foyer', floor: 0, x: 2.5, y: F1_Y, z: -38.0, tier: 'item' },
    { id: 'ci_t1_arch', roomId: 't1_archive', floor: 0, x: 18.0, y: F1_Y, z: -41.0, tier: 'item' },
    { id: 'ci_t2_gal', roomId: 't2_gallery', floor: 1, x: 0.0, y: F2_Y, z: -29.0, tier: 'item' },
    { id: 'ci_t2_spec', roomId: 't2_specimen', floor: 1, x: -14.0, y: F2_Y, z: -36.0, tier: 'item' },
    { id: 'ci_t2_art', roomId: 't2_art', floor: 1, x: 4.0, y: F2_Y, z: -38.0, tier: 'item' },
    { id: 'ci_t2_lib', roomId: 't2_library', floor: 1, x: 14.5, y: F2_Y, z: -34.5, tier: 'item' },
    { id: 'ci_e1_bath_1', roomId: 'e1_bath', floor: 0, x: 33.5, y: F1_Y, z: 1.5, tier: 'item' },
    { id: 'ci_e1_bath_2', roomId: 'e1_bath', floor: 0, x: 46.0, y: F1_Y, z: 1.5, tier: 'item' },
    { id: 'ci_e1_cant_1', roomId: 'e1_canteen', floor: 0, x: 38.0, y: F1_Y, z: 8.5, tier: 'item' },
    { id: 'ci_e1_cant_2', roomId: 'e1_canteen', floor: 0, x: 38.0, y: F1_Y, z: 19.5, tier: 'item' },
    { id: 'ci_b1_boil_1', roomId: 'b1_boiler', floor: -1, x: -11.5, y: B1_Y, z: 6.5, tier: 'item' },
    { id: 'ci_b1_boil_2', roomId: 'b1_boiler', floor: -1, x: 11.5, y: B1_Y, z: -6.5, tier: 'item' },
    { id: 'ci_b1_wtun', roomId: 'b1_west_tunnel', floor: -1, x: -28.0, y: B1_Y, z: 0.0, tier: 'item' },
    { id: 'ci_b1_etun', roomId: 'b1_east_tunnel', floor: -1, x: 28.0, y: B1_Y, z: 0.0, tier: 'item' },
  ];

  // =========================================================
  // 17. Illuminated Campus Signposts, Streetlights & Atmospheric Props
  // =========================================================
  const signposts: SignpostDef[] = [
    { id: 'sg_dorm', text: '← 西区 · 老宿舍楼 / 404', x: -27.5, y: 2.6, z: 16.0, yaw: Math.PI / 2, color: 0xf59e0b },
    { id: 'sg_teach', text: '↑ 北区 · 废弃教学楼 / 2F连廊', x: 0.0, y: 2.6, z: -24.8, yaw: 0, color: 0x34d399 },
    { id: 'sg_canteen', text: '→ 东区 · 旧食堂 / 迷雾澡堂', x: 27.5, y: 2.6, z: 16.0, yaw: -Math.PI / 2, color: 0x38bdf8 },
    { id: 'sg_gate_s', text: '★ 正南主校门大铁闸', x: 0.0, y: 3.4, z: 47.4, yaw: Math.PI, color: 0x22c55e },
    { id: 'sg_gate_ne', text: '★ 东北后山铁栅门', x: 57.2, y: 3.4, z: -34.0, yaw: -Math.PI / 2, color: 0x22c55e },
    { id: 'sg_b1_d', text: '↓ B1 地下锅炉管廊', x: -35.4, y: 2.6, z: 28.0, yaw: Math.PI / 2, color: 0xef4444 },
    { id: 'sg_b1_e', text: '↓ B1 地下锅炉管廊', x: 35.4, y: 2.6, z: 28.0, yaw: -Math.PI / 2, color: 0xef4444 },
    { id: 'sg_sky', text: '→ 2F 玻璃空中连廊', x: -32.0, y: F2_Y + 2.4, z: -12.4, yaw: 0, color: 0x38bdf8 },
  ];

  const lights: LightDef[] = [
    // Tall Signal Tower red pulsing beacon (visible across courtyard)
    { x: 0, y: 14.5, z: 8.0, color: 0xff1e2d, intensity: 4.0, distance: 38, mode: 'beacon' },
    // Courtyard flickering cold streetlamps
    { x: -16, y: 4.8, z: 16, color: 0xaad4ff, intensity: 1.6, distance: 22, mode: 'street' },
    { x: 16, y: 4.8, z: 16, color: 0xaad4ff, intensity: 1.6, distance: 22, mode: 'street' },
    { x: -16, y: 4.8, z: -14, color: 0xaad4ff, intensity: 1.4, distance: 22, mode: 'street' },
    { x: 16, y: 4.8, z: -14, color: 0xaad4ff, intensity: 1.4, distance: 22, mode: 'street' },
    { x: 0, y: 4.8, z: 38, color: 0xbef2c8, intensity: 1.6, distance: 22, mode: 'street' },
    { x: 48, y: 4.8, z: -34, color: 0xbef2c8, intensity: 1.5, distance: 22, mode: 'street' },
    // Zone-specific static horror accents
    { x: -46, y: F2_Y + 2.6, z: 21.5, color: 0xcc1122, intensity: 2.0, distance: 12, mode: 'static' }, // 404 crimson
    { x: -22, y: F2_Y + 2.6, z: -40.5, color: 0x22c55e, intensity: 1.8, distance: 14, mode: 'static' }, // Specimen eerie green
    { x: 51, y: 2.6, z: 13.0, color: 0x60a5fa, intensity: 1.6, distance: 11, mode: 'static' }, // Cold freezer icy blue
    { x: 0, y: B1_Y + 2.7, z: 0, color: 0xf97316, intensity: 1.9, distance: 16, mode: 'static' }, // B1 boiler furnace glow
    // Corridor lights toggled by power/final escape
    { x: -33, y: 2.9, z: 4, color: 0xffe0a6, intensity: 0, distance: 16, mode: 'corridor' },
    { x: -33, y: F2_Y + 2.9, z: 4, color: 0xffe0a6, intensity: 0, distance: 16, mode: 'corridor' },
    { x: -18, y: 2.9, z: -35, color: 0x99f6e4, intensity: 0, distance: 18, mode: 'corridor' },
    { x: 0, y: F2_Y + 2.9, z: -29, color: 0x99f6e4, intensity: 0, distance: 18, mode: 'corridor' },
    { x: 42, y: 2.9, z: -4, color: 0xbae6fd, intensity: 0, distance: 16, mode: 'corridor' },
    { x: 38, y: 2.9, z: 16, color: 0xfef08a, intensity: 0, distance: 16, mode: 'corridor' },
    { x: -28, y: B1_Y + 2.7, z: 0, color: 0xfdba74, intensity: 0, distance: 14, mode: 'corridor' },
    { x: 28, y: B1_Y + 2.7, z: 0, color: 0xfdba74, intensity: 0, distance: 14, mode: 'corridor' },

    // AC-70: Full indoor faulty fluorescent tubes & always-on emergency exit lights for clear room outlines
    // West Dorm 1F
    { x: -33.0, y: 2.88, z: -6.0, color: 0xd9f2e6, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 0.4 },
    { x: -33.0, y: 2.88, z: 15.0, color: 0xd9f2e6, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 1.3 },
    { x: -44.0, y: 2.88, z: 2.0, color: 0xcfe8dc, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 2.1 },
    { x: -47.0, y: 2.88, z: 10.5, color: 0xc4e6ea, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 3.2 },
    { x: -43.5, y: 2.88, z: 18.0, color: 0xffe4bd, intensity: 1.35, distance: 14, mode: 'faulty_tube', phase: 4.5 },
    { x: -32.0, y: 2.72, z: 23.5, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 0.8 },
    // West Dorm 2F + Glass Skybridge
    { x: -33.0, y: F2_Y + 2.88, z: -5.5, color: 0xd9f2e6, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 5.1 },
    { x: -44.5, y: F2_Y + 2.88, z: 4.0, color: 0xcfe8dc, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 6.2 },
    { x: -47.5, y: F2_Y + 2.88, z: 12.0, color: 0xc4e6ea, intensity: 1.4, distance: 14, mode: 'faulty_tube', phase: 7.4 },
    { x: -34.0, y: F2_Y + 2.88, z: 19.5, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 8.3 },
    { x: -32.0, y: F2_Y + 2.26, z: -19.0, color: 0x4ade80, intensity: 1.25, distance: 14, mode: 'emergency_exit', phase: 1.9 },
    // North Teaching 1F
    { x: -25.0, y: 2.88, z: -37.5, color: 0xd4f0e4, intensity: 1.65, distance: 16, mode: 'faulty_tube', phase: 9.2 },
    { x: -11.5, y: 2.88, z: -37.5, color: 0xd4f0e4, intensity: 1.65, distance: 16, mode: 'faulty_tube', phase: 10.4 },
    { x: 0.0, y: 2.72, z: -28.5, color: 0x4ade80, intensity: 1.3, distance: 14, mode: 'emergency_exit', phase: 2.7 },
    { x: 19.0, y: 2.88, z: -41.0, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 11.6 },
    { x: 29.0, y: 2.72, z: -30.0, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 3.6 },
    // North Teaching 2F
    { x: -19.0, y: F2_Y + 2.88, z: -29.0, color: 0xd4f0e4, intensity: 1.55, distance: 16, mode: 'faulty_tube', phase: 12.1 },
    { x: 16.0, y: F2_Y + 2.88, z: -29.0, color: 0xd4f0e4, intensity: 1.55, distance: 16, mode: 'faulty_tube', phase: 13.3 },
    { x: -22.0, y: F2_Y + 2.88, z: -39.0, color: 0x86efac, intensity: 1.35, distance: 14, mode: 'faulty_tube', phase: 14.2 },
    { x: -1.0, y: F2_Y + 2.88, z: -39.0, color: 0xd9f2e6, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 15.0 },
    { x: 15.0, y: F2_Y + 2.88, z: -39.0, color: 0xfce7b2, intensity: 1.45, distance: 14, mode: 'faulty_tube', phase: 16.4 },
    // East Bathhouse & Old Canteen 1F
    { x: 39.5, y: 2.88, z: -9.5, color: 0xcbe8f6, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 17.2 },
    { x: 51.0, y: 2.88, z: -2.0, color: 0xcbe8f6, intensity: 1.5, distance: 15, mode: 'faulty_tube', phase: 18.1 },
    { x: 38.5, y: 2.88, z: 21.5, color: 0xfef0c0, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 19.5 },
    { x: 37.5, y: 2.72, z: 27.5, color: 0x4ade80, intensity: 1.25, distance: 13, mode: 'emergency_exit', phase: 4.9 },
    // B1 Underground Boiler Hall & Utility Tunnels
    { x: -10.5, y: B1_Y + 2.68, z: 0.0, color: 0xffd7aa, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 20.3 },
    { x: 10.5, y: B1_Y + 2.68, z: 0.0, color: 0xffd7aa, intensity: 1.55, distance: 15, mode: 'faulty_tube', phase: 21.7 },
    { x: -37.0, y: B1_Y + 2.68, z: 16.0, color: 0xfcd9b6, intensity: 1.45, distance: 15, mode: 'faulty_tube', phase: 22.8 },
    { x: 37.0, y: B1_Y + 2.68, z: 16.0, color: 0xfcd9b6, intensity: 1.45, distance: 15, mode: 'faulty_tube', phase: 23.6 },
    { x: -3.0, y: B1_Y + 2.55, z: -24.0, color: 0x4ade80, intensity: 1.3, distance: 14, mode: 'emergency_exit', phase: 5.7 },
  ];

  const props: PropDef[] = [
    { kind: 'tower', x: 0, y: 0, z: 8.0 },
    { kind: 'monument', x: -14.75, y: 0, z: 23.6 },
    { kind: 'hoop', x: 14.75, y: 0, z: 23.6 },
    { kind: 'tree', x: -14.3, y: 0, z: -0.1 },
    { kind: 'tree', x: 14.3, y: 0, z: -0.1 },
    { kind: 'tree', x: -13.8, y: 0, z: -11.3 },
    { kind: 'tree', x: 13.8, y: 0, z: -11.3 },
    { kind: 'tree', x: -17.9, y: 0, z: 34.0 },
    { kind: 'tree', x: 17.9, y: 0, z: 34.0 },
    { kind: 'tree', x: 44.2, y: 0, z: -39.3 },
    { kind: 'tree', x: 47.6, y: 0, z: -26.9 },
    { kind: 'boiler', x: -7.4, y: B1_Y, z: -4.4 },
    { kind: 'boiler', x: 7.4, y: B1_Y, z: 4.4 },
    { kind: 'specimen_tank', x: -26.5, y: F2_Y, z: -40.5 },
    { kind: 'specimen_tank', x: -17.5, y: F2_Y, z: -40.5 },
    { kind: 'freezer_mist', x: 51.0, y: 0, z: 13.0 },
    { kind: 'steam_pipe', x: -24.0, y: B1_Y + 2.5, z: 0 },
    { kind: 'steam_pipe', x: 24.0, y: B1_Y + 2.5, z: 0 },
  ];

  // V2-06: Complete Unobstructed 3-Floor AI Patrol Loop: 1F Courtyard -> Dorm 1F -> 2F Dorm -> 2F Glass Skybridge -> 2F Teaching -> 1F Teaching -> Backhill -> East Canteen -> B1 Boiler -> B1 North -> 1F Teaching -> Courtyard!
  const aiPatrolWaypoints = [
    { x: 0.0, y: F1_Y, z: -14.0 },
    { x: -24.0, y: F1_Y, z: -5.0 },
    { x: -33.0, y: F1_Y, z: -5.0 },
    { x: -33.0, y: F1_Y, z: -9.5 },
    { x: -39.0, y: F1_Y, z: -9.5 },
    { x: -53.5, y: F2_Y, z: -9.5 },
    { x: -53.5, y: F2_Y, z: -4.5 },
    { x: -32.0, y: F2_Y, z: -4.5 },
    { x: -32.0, y: F2_Y, z: -19.0 }, // 2F Glass Skybridge
    { x: -32.0, y: F2_Y, z: -29.0 }, // 2F Teaching Gallery
    { x: 25.0, y: F2_Y, z: -29.0 },
    { x: 25.0, y: F2_Y, z: -44.5 },
    { x: 31.0, y: F2_Y, z: -44.5 },
    { x: 31.0, y: F1_Y, z: -28.6 }, // Descended to 1F Teaching East
    { x: 38.0, y: F1_Y, z: -28.6 }, // Out to Backhill Path
    { x: 38.0, y: F1_Y, z: -18.0 },
    { x: 24.0, y: F1_Y, z: -18.0 },
    { x: 24.0, y: F1_Y, z: 16.0 },
    { x: 33.0, y: F1_Y, z: 16.0 }, // East Canteen
    { x: 38.0, y: F1_Y, z: 28.0 },
    { x: 54.0, y: B1_Y, z: 28.0 }, // Descended to B1 East
    { x: 54.0, y: B1_Y, z: 33.0 },
    { x: 37.0, y: B1_Y, z: 33.0 },
    { x: 37.0, y: B1_Y, z: 0.0 },
    { x: 0.0, y: B1_Y, z: 0.0 }, // B1 Boiler Hall
    { x: -3.0, y: B1_Y, z: -14.0 },
    { x: -3.0, y: B1_Y, z: -33.0 },
    { x: -3.0, y: F1_Y, z: -45.2 }, // Cleanly past X=-1 shaft wall!
    { x: 2.0, y: F1_Y, z: -45.2 },
    { x: 2.0, y: F1_Y, z: -28.0 },
    { x: 0.0, y: F1_Y, z: -22.0 },
  ];

  return {
    id: 'abandoned_campus',
    name: '午夜封校 · 废弃老校区',
    version: 'campus-v2',
    playableAreaM2: 15548,
    isOutdoorCampus: true,
    floors: [-1, 0, 1],
    bounds: { minX: -58, maxX: 63.6, minZ: -48, maxZ: 53.6 },
    rooms,
    walls,
    floorSlabs,
    ceilingSlabs,
    doors,
    hidingSpots,
    stairs,
    landings,
    wraithAnchors: spectralNodes,
    spectralNodes,
    fusePanelSpots,
    lootSpots,
    detentionCells,
    exitGates,
    mapBoards,
    signposts,
    lights,
    props,
    survivorSpawns: [
      { x: 0.0, y: F1_Y, z: 40.0 },
      { x: -4.0, y: F1_Y, z: 41.5 },
      { x: 4.0, y: F1_Y, z: 41.5 },
      { x: -7.0, y: F1_Y, z: 38.0 },
      { x: 7.0, y: F1_Y, z: 38.0 },
      { x: 0.0, y: F1_Y, z: 36.5 },
    ],
    ghostSpawns: [
      { x: 0.0, y: B1_Y, z: -4.0 }, // B1 Boiler Hall
      { x: 0.0, y: F1_Y, z: -14.0 }, // Open North Courtyard (AI default!)
      { x: -33.0, y: F2_Y, z: 4.0 }, // Dorm 2F Gallery
    ],
    minionSpawns: [
      { x: -33.0, y: F1_Y, z: 4.0 },
      { x: 33.0, y: F1_Y, z: -4.0 },
      { x: 0.0, y: F2_Y, z: -29.0 },
      { x: 0.0, y: B1_Y, z: 0.0 },
    ],
    cellTrapPoint: detentionCells[0].trapPoint,
    wardenTerminalPoint: { x: -44.0, y: F1_Y, z: 16.5 },
    exitGateControlPoint: exitGates[0].controlPoint,
    exitGateWallBox: mainGateWallBox,
    escapeZone: exitGates[0].escapeZone,
    aiPatrolWaypoints,
    soundRadiusScale: 1.55,
    trappedBleedSec: CAMPUS_TRAPPED_BLEED_DURATION,
    fusePanelsRequiredOverride: 3, // WL-11: fixed 3 cross-zone fuse panels for 10-14 min high-intensity pacing
    itemSpawnCount: 28,
  };
}
