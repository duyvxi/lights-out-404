import { FLOOR_HEIGHT } from './constants.js';
import { getFloorLabel, getFloorLevel, type DormMapData, type FloorLevel } from './mapData.js';
import type { GameStateSnapshot } from './protocol.js';

export type MinimapViewMode = 'compact' | 'expanded' | 'collapsed';

export interface MinimapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MinimapPlacementResult {
  leftPct: number;
  topPct: number;
  effectiveScale: number;
  baseWidthPx: number;
  renderedWidthPx: number;
  renderedHeightPx: number;
}

/**
 * V3.3-02 / AC-73: Clamps minimap center position and effective scale strictly inside the safe viewport band
 * (below the top VHS HUD bar and inside all 4 viewport edges) across compact, expanded, and collapsed modes.
 */
export function clampMinimapPlacement(params: {
  xPct: number;
  yPct: number;
  userScale: number;
  viewMode: MinimapViewMode;
  viewportW: number;
  viewportH: number;
}): MinimapPlacementResult {
  const vw = Math.max(320, params.viewportW);
  const vh = Math.max(240, params.viewportH);
  const topSafe = vh <= 480 ? 38 : 46;
  const bottomSafe = 8;
  const sideSafe = 8;

  const baseWidthPx = params.viewMode === 'collapsed' ? 98 : params.viewMode === 'expanded' ? 210 : 140;
  // Compact/expanded height = 22px header + (260:196) canvas aspect + 2px border
  const baseHeightPx =
    params.viewMode === 'collapsed' ? 24 : Math.round(24 + (baseWidthPx * 196) / 260);

  const availW = Math.max(60, vw - sideSafe * 2);
  const availH = Math.max(40, vh - topSafe - bottomSafe);
  const maxFitScale = Math.min((availW * 0.68) / baseWidthPx, availH / baseHeightPx);

  let desiredScale = Math.max(0.6, Math.min(1.6, Number.isFinite(params.userScale) ? params.userScale : 1.0));
  if (params.viewMode === 'expanded') {
    // Cap expanded scale so 210px expanded view stays generous without overwhelming 844x390 landscape screens
    desiredScale = Math.min(desiredScale, 1.15);
  }
  const effectiveScale = Number(Math.max(0.55, Math.min(desiredScale, maxFitScale)).toFixed(3));

  const renderedWidthPx = baseWidthPx * effectiveScale;
  const renderedHeightPx = baseHeightPx * effectiveScale;
  const halfW = renderedWidthPx / 2;
  const halfH = renderedHeightPx / 2;

  const rawCx = (params.xPct / 100) * vw;
  const rawCy = (params.yPct / 100) * vh;

  const minCx = sideSafe + halfW;
  const maxCx = Math.max(minCx, vw - sideSafe - halfW);
  const minCy = topSafe + halfH;
  const maxCy = Math.max(minCy, vh - bottomSafe - halfH);

  const clampedCx = Math.max(minCx, Math.min(maxCx, rawCx));
  const clampedCy = Math.max(minCy, Math.min(maxCy, rawCy));

  return {
    leftPct: Number(((clampedCx / vw) * 100).toFixed(2)),
    topPct: Number(((clampedCy / vh) * 100).toFixed(2)),
    effectiveScale,
    baseWidthPx,
    renderedWidthPx: Number(renderedWidthPx.toFixed(2)),
    renderedHeightPx: Number(renderedHeightPx.toFixed(2)),
  };
}

export interface MinimapRoomRect {
  id: string;
  name: string;
  zoneGroup: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MinimapWallRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isLowObstacle: boolean;
}

export interface MinimapDoorMarker {
  x: number;
  z: number;
  orientation: 'EW' | 'NS';
  width: number;
  state: 'closed' | 'open' | 'bolted' | 'broken';
  isCellDoor: boolean;
}

export interface MinimapStairMarker {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  directionLabel: string; // e.g. '↑2F', '↓B1', '↓1F', '↑1F'
}

export interface MinimapFusePanelMarker {
  id: string;
  x: number;
  z: number;
  repaired: boolean;
}

export interface MinimapExitGateMarker {
  id: string;
  name: string;
  x: number;
  z: number;
  open: boolean;
}

export interface MinimapTrappedAllyMarker {
  id: string;
  nickname: string;
  x: number;
  z: number;
  floor: FloorLevel;
  floorLabel: string;
  sameFloor: boolean;
  trappedTimer: number;
}

export interface ClampedMinimapPoint {
  x: number;
  z: number;
  clamped: boolean;
}

/**
 * AC-82: Clamps an out-of-bounds different-floor detention cell marker onto the inner border
 * of the active floor minimap bounds so survivors on B1/2F can still read its direction cleanly.
 */
export function clampPointToMinimapBounds(
  x: number,
  z: number,
  bounds: MinimapBounds,
  inset = 1.2,
): ClampedMinimapPoint {
  const safeMinX = Math.min(bounds.minX + inset, (bounds.minX + bounds.maxX) / 2);
  const safeMaxX = Math.max(bounds.maxX - inset, (bounds.minX + bounds.maxX) / 2);
  const safeMinZ = Math.min(bounds.minZ + inset, (bounds.minZ + bounds.maxZ) / 2);
  const safeMaxZ = Math.max(bounds.maxZ - inset, (bounds.minZ + bounds.maxZ) / 2);
  const cx = Math.max(safeMinX, Math.min(safeMaxX, x));
  const cz = Math.max(safeMinZ, Math.min(safeMaxZ, z));
  return {
    x: cx,
    z: cz,
    clamped: Math.abs(cx - x) > 1e-4 || Math.abs(cz - z) > 1e-4,
  };
}

/**
 * AC-71 / AC-72 / AC-82 / WL-17 (V3.4 Revised):
 * Strictly typed survivor floor minimap snapshot.
 * Physically EXCLUDES all ghosts, minions, and free/alive/escaped teammates;
 * ONLY exposes teammates locked inside a detention cell (`status === 'trapped'`).
 */
export interface FloorMinimapData {
  visible: boolean;
  floor: FloorLevel;
  floorLabel: string;
  bounds: MinimapBounds;
  self: {
    x: number;
    z: number;
    floor: FloorLevel;
  } | null;
  rooms: MinimapRoomRect[];
  walls: MinimapWallRect[];
  doors: MinimapDoorMarker[];
  stairs: MinimapStairMarker[];
  fusePanels: MinimapFusePanelMarker[];
  exitGates: MinimapExitGateMarker[];
  trappedAllies: MinimapTrappedAllyMarker[];
  hasExitsOnOtherFloor: boolean;
  otherFloorExitHint: string;
}

/**
 * AC-71: Maps Three.js first-person camera Y rotation (`camYaw`, where 0 faces -Z North
 * and +PI/2 faces -X West) to HTML Canvas 2D polar angle (0 = +X East, -PI/2 = -Z North).
 */
export function cameraYawToMinimapAngle(camYaw: number): number {
  return Math.atan2(-Math.cos(camYaw), -Math.sin(camYaw));
}

/**
 * Computes tight, well-framed 2D bounds for the active floor so B1 / 1F / 2F each fill the minimap cleanly.
 */
export function computeMinimapBounds(map: DormMapData, floor: FloorLevel): MinimapBounds {
  if (!map.isOutdoorCampus) {
    return {
      minX: map.bounds.minX - 1.5,
      maxX: map.bounds.maxX + 1.5,
      minZ: map.bounds.minZ - 1.5,
      maxZ: map.bounds.maxZ + 1.5,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const r of map.rooms) {
    if (r.floor !== floor) continue;
    if (r.minX < minX) minX = r.minX;
    if (r.maxX > maxX) maxX = r.maxX;
    if (r.minZ < minZ) minZ = r.minZ;
    if (r.maxZ > maxZ) maxZ = r.maxZ;
  }

  for (const st of map.stairs) {
    const fStart = getFloorLevel(st.yStart);
    const fEnd = getFloorLevel(st.yEnd);
    if (fStart !== floor && fEnd !== floor) continue;
    if (st.minX < minX) minX = st.minX;
    if (st.maxX > maxX) maxX = st.maxX;
    if (st.minZ < minZ) minZ = st.minZ;
    if (st.maxZ > maxZ) maxZ = st.maxZ;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { ...map.bounds };
  }

  const pad = floor === 0 ? 3.5 : 4.5;
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
  };
}

/**
 * AC-71 / AC-72: Extracts current-floor architectural blueprint + current-floor objectives + SELF only.
 * NEVER exposes ghost, minion, or teammate coordinates.
 */
export function extractFloorMinimapData(
  map: DormMapData,
  state: GameStateSnapshot,
  selfId: string,
): FloorMinimapData {
  const me = state.players.find((p) => p.id === selfId);
  if (!me || me.role !== 'survivor' || me.status === 'minion') {
    return {
      visible: false,
      floor: 0,
      floorLabel: '1F',
      bounds: { ...map.bounds },
      self: null,
      rooms: [],
      walls: [],
      doors: [],
      stairs: [],
      fusePanels: [],
      exitGates: [],
      trappedAllies: [],
      hasExitsOnOtherFloor: false,
      otherFloorExitHint: '',
    };
  }

  const floor = getFloorLevel(me.y);
  const floorBaseY = floor * FLOOR_HEIGHT;
  const floorLabel = getFloorLabel(me.y);
  const bounds = computeMinimapBounds(map, floor);

  // 1. Current-floor rooms
  const rooms: MinimapRoomRect[] = [];
  for (const r of map.rooms) {
    if (r.floor !== floor) continue;
    rooms.push({
      id: r.id,
      name: r.name,
      zoneGroup: r.zoneGroup,
      minX: r.minX,
      maxX: r.maxX,
      minZ: r.minZ,
      maxZ: r.maxZ,
    });
  }

  // 2. Current-floor walls & obstacles (slices 3D vertical spans; excludes 1F courtyard perimeter walls from 2F minimap)
  const walls: MinimapWallRect[] = [];
  for (const w of map.walls) {
    const belongsToFloor =
      w.floor === floor
        ? w.yMin <= floorBaseY + 1.8 && w.yMax >= floorBaseY + 0.4
        : w.floor === 99 && w.yMin <= floorBaseY + 1.8 && w.yMax >= floorBaseY + 2.0;
    if (!belongsToFloor) continue;
    walls.push({
      minX: w.minX,
      maxX: w.maxX,
      minZ: w.minZ,
      maxZ: w.maxZ,
      isLowObstacle: w.blocksStandingSight === false,
    });
  }

  // 3. Current-floor doors synced with live door state
  const doorStateById = new Map<string, 'closed' | 'open' | 'bolted' | 'broken'>();
  for (const ds of state.doors) {
    doorStateById.set(ds.id, ds.state);
  }
  const doors: MinimapDoorMarker[] = [];
  for (const d of map.doors) {
    if (d.floor !== floor) continue;
    doors.push({
      x: d.x,
      z: d.z,
      orientation: d.orientation,
      width: d.width,
      state: doorStateById.get(d.id) ?? 'closed',
      isCellDoor: Boolean(d.isCellDoor),
    });
  }

  // 4. Stairs connecting to/from this floor with clear directional elevation badges
  const stairs: MinimapStairMarker[] = [];
  for (const st of map.stairs) {
    const fStart = getFloorLevel(st.yStart);
    const fEnd = getFloorLevel(st.yEnd);
    if (fStart !== floor && fEnd !== floor) continue;
    const otherFloor = fStart === floor ? fEnd : fStart;
    const otherLabel = otherFloor === -1 ? 'B1' : otherFloor === 1 ? '2F' : '1F';
    const arrow = otherFloor > floor ? '↑' : '↓';
    stairs.push({
      id: st.id,
      minX: st.minX,
      maxX: st.maxX,
      minZ: st.minZ,
      maxZ: st.maxZ,
      centerX: (st.minX + st.maxX) / 2,
      centerZ: (st.minZ + st.maxZ) / 2,
      directionLabel: `${arrow}${otherLabel}`,
    });
  }

  // 5. Current-floor active fuse panels
  const fusePanels: MinimapFusePanelMarker[] = [];
  for (const fp of state.fusePanels) {
    if (!fp.active) continue;
    if (getFloorLevel(fp.y) !== floor) continue;
    fusePanels.push({
      id: fp.id,
      x: fp.x,
      z: fp.z,
      repaired: fp.repaired,
    });
  }

  // 6. Current-floor exit gates
  const exitGates: MinimapExitGateMarker[] = [];
  const otherExitFloors = new Set<string>();
  for (const g of map.exitGates) {
    const gFloor = getFloorLevel(g.controlPoint.y);
    if (gFloor === floor) {
      exitGates.push({
        id: g.id,
        name: g.name,
        x: g.controlPoint.x,
        z: g.controlPoint.z,
        open: Boolean(state.finalGateOpen),
      });
    } else {
      otherExitFloors.add(getFloorLabel(g.controlPoint.y));
    }
  }

  // 7. Trapped teammates locked in detention cells (AC-82 / WL-17 V3.4: ONLY status === 'trapped' survivors!)
  // Free/alive/escaped teammates, ghosts, and minions are NEVER included.
  const trappedAllies: MinimapTrappedAllyMarker[] = [];
  for (const p of state.players) {
    if (p.id === selfId) continue;
    if (p.role !== 'survivor' || p.status !== 'trapped') continue;
    const allyFloor = getFloorLevel(p.y);
    trappedAllies.push({
      id: p.id,
      nickname: p.nickname,
      x: p.x,
      z: p.z,
      floor: allyFloor,
      floorLabel: getFloorLabel(p.y),
      sameFloor: allyFloor === floor,
      trappedTimer: p.trappedTimer,
    });
  }

  const hasExitsOnOtherFloor = exitGates.length === 0 && otherExitFloors.size > 0;
  const otherFloorExitHint = hasExitsOnOtherFloor ? `逃生门在 ${Array.from(otherExitFloors).join('/')}` : '';

  return {
    visible: true,
    floor,
    floorLabel,
    bounds,
    self: {
      x: me.x,
      z: me.z,
      floor,
    },
    rooms,
    walls,
    doors,
    stairs,
    fusePanels,
    exitGates,
    trappedAllies,
    hasExitsOnOtherFloor,
    otherFloorExitHint,
  };
}
