import { FLOOR_HEIGHT, PLAYER_EYE_HEIGHT, PLAYER_RADIUS } from './constants.js';
import { CLASSIC_DORM_MAP, getFloorLevel, type DoorDef, type DormMapData, type WallBox } from './mapData.js';
import type { DoorState } from './protocol.js';

export interface DoorStateLookup {
  getDoorState(doorId: string): DoorState;
}

const GRID_CELL_SIZE = 8.0;

interface SpatialWallGrid {
  cells: Map<string, WallBox[]>;
}

const wallGridCache = new WeakMap<DormMapData, SpatialWallGrid>();

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function getWallGrid(map: DormMapData): SpatialWallGrid {
  let grid = wallGridCache.get(map);
  if (grid) return grid;

  const cells = new Map<string, WallBox[]>();
  for (const w of map.walls) {
    const minCx = Math.floor(w.minX / GRID_CELL_SIZE);
    const maxCx = Math.floor(w.maxX / GRID_CELL_SIZE);
    const minCz = Math.floor(w.minZ / GRID_CELL_SIZE);
    const maxCz = Math.floor(w.maxZ / GRID_CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = cellKey(cx, cz);
        let bucket = cells.get(key);
        if (!bucket) {
          bucket = [];
          cells.set(key, bucket);
        }
        bucket.push(w);
      }
    }
  }
  grid = { cells };
  wallGridCache.set(map, grid);
  return grid;
}

function queryNearbyWalls(map: DormMapData, x: number, z: number, radius: number): WallBox[] {
  const grid = getWallGrid(map);
  const minCx = Math.floor((x - radius) / GRID_CELL_SIZE);
  const maxCx = Math.floor((x + radius) / GRID_CELL_SIZE);
  const minCz = Math.floor((z - radius) / GRID_CELL_SIZE);
  const maxCz = Math.floor((z + radius) / GRID_CELL_SIZE);

  if (minCx === maxCx && minCz === maxCz) {
    return grid.cells.get(cellKey(minCx, minCz)) ?? [];
  }
  const seen = new Set<string>();
  const out: WallBox[] = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const bucket = grid.cells.get(cellKey(cx, cz));
      if (!bucket) continue;
      for (const w of bucket) {
        if (!seen.has(w.id)) {
          seen.add(w.id);
          out.push(w);
        }
      }
    }
  }
  return out;
}

export function getDoorWallBox(door: DoorDef): WallBox {
  const halfW = door.width / 2;
  const halfT = 0.16;
  const yMin = door.floor * FLOOR_HEIGHT;
  return {
    id: `door_box_${door.id}`,
    floor: door.floor,
    minX: door.orientation === 'EW' ? door.x - halfW : door.x - halfT,
    maxX: door.orientation === 'EW' ? door.x + halfW : door.x + halfT,
    minZ: door.orientation === 'EW' ? door.z - halfT : door.z - halfW,
    maxZ: door.orientation === 'EW' ? door.z + halfT : door.z + halfW,
    yMin,
    yMax: yMin + 2.5,
    material: door.isBlastShutter ? 'iron' : 'dark_wood',
    blocksStandingSight: true,
  };
}

export function computeFloorElevation(
  x: number,
  currentY: number,
  z: number,
  map: DormMapData = CLASSIC_DORM_MAP,
): number {
  // 1. Check all stair ramps first (V2-02: require single-step elevation continuity <= 1.2m to prevent pit-drop teleports!)
  for (const ramp of map.stairs) {
    if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.minZ && z <= ramp.maxZ) {
      const coord = ramp.axis === 'X' ? x : z;
      const denom = ramp.endCoord - ramp.startCoord;
      const t = Math.abs(denom) > 1e-6 ? (coord - ramp.startCoord) / denom : 0;
      const clamped = Math.max(0, Math.min(1, t));
      const rampY = ramp.yStart + clamped * (ramp.yEnd - ramp.yStart);
      if (Math.abs(rampY - currentY) > 1.2) continue;
      return rampY;
    }
  }

  // 2. Check explicit stair landing zones
  for (const l of map.landings) {
    if (x >= l.minX && x <= l.maxX && z >= l.minZ && z <= l.maxZ) {
      if (l.snapTolerance === undefined || Math.abs(currentY - l.y) <= l.snapTolerance) {
        return l.y;
      }
    }
  }

  // 3. Snap cleanly to nearest discrete floor level (-3.6, 0, +3.6)
  const level = getFloorLevel(currentY);
  return level * FLOOR_HEIGHT;
}

function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  box: WallBox,
): { x: number; z: number; hit: boolean } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z, hit: false };
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
      hit: true,
    };
  }

  const leftPen = Math.abs(x - box.minX);
  const rightPen = Math.abs(box.maxX - x);
  const topPen = Math.abs(z - box.minZ);
  const bottomPen = Math.abs(box.maxZ - z);
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
  if (minPen === leftPen) return { x: box.minX - radius, z, hit: true };
  if (minPen === rightPen) return { x: box.maxX + radius, z, hit: true };
  if (minPen === topPen) return { x, z: box.minZ - radius, hit: true };
  return { x, z: box.maxZ + radius, hit: true };
}

function wallOverlapsBody(wall: WallBox, footY: number): boolean {
  return wall.yMax > footY + 0.15 && wall.yMin < footY + 1.65;
}

export interface MoveResult {
  x: number;
  y: number;
  z: number;
  collided: boolean;
}

export function moveWithCollision(
  curX: number,
  curY: number,
  curZ: number,
  dx: number,
  dz: number,
  doorLookup: DoorStateLookup,
  exitGateOpen: boolean,
  radius: number = PLAYER_RADIUS,
  map: DormMapData = CLASSIC_DORM_MAP,
): MoveResult {
  const totalDist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(totalDist / 0.2));
  const stepDx = dx / steps;
  const stepDz = dz / steps;

  let x = curX;
  let y = curY;
  let z = curZ;
  let collided = false;

  for (let s = 0; s < steps; s++) {
    x += stepDx;
    z += stepDz;
    y = computeFloorElevation(x, y, z, map);
    const activeFloor = getFloorLevel(y);

    for (let iter = 0; iter < 2; iter++) {
      const nearbyWalls = queryNearbyWalls(map, x, z, radius + 0.5);
      for (const wall of nearbyWalls) {
        if (!wallOverlapsBody(wall, y)) continue;
        const res = resolveCircleAABB(x, z, radius, wall);
        if (res.hit) {
          x = res.x;
          z = res.z;
          collided = true;
        }
      }

      // Closed or bolted doors (including dropped B1 blast shutters) block movement
      for (const door of map.doors) {
        if (door.floor !== activeFloor) continue;
        const state = doorLookup.getDoorState(door.id);
        if (state === 'closed' || state === 'bolted') {
          const res = resolveCircleAABB(x, z, radius, getDoorWallBox(door));
          if (res.hit) {
            x = res.x;
            z = res.z;
            collided = true;
          }
        }
      }

      // All exit gates block movement until fully open
      if (!exitGateOpen) {
        for (const gate of map.exitGates) {
          if (!wallOverlapsBody(gate.wallBox, y)) continue;
          const res = resolveCircleAABB(x, z, radius, gate.wallBox);
          if (res.hit) {
            x = res.x;
            z = res.z;
            collided = true;
          }
        }
      }
    }

    y = computeFloorElevation(x, y, z, map);
  }

  return { x, y, z, collided };
}

export function isPointBlocked(
  x: number,
  y: number,
  z: number,
  radius: number = PLAYER_RADIUS,
  map: DormMapData = CLASSIC_DORM_MAP,
): boolean {
  const nearbyWalls = queryNearbyWalls(map, x, z, radius + 0.5);
  for (const wall of nearbyWalls) {
    if (!wallOverlapsBody(wall, y)) continue;
    const res = resolveCircleAABB(x, z, radius, wall);
    if (res.hit) return true;
  }
  return false;
}

export function hasLineOfSight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  doorLookup: DoorStateLookup,
  map: DormMapData = CLASSIC_DORM_MAP,
  eyeHeightA: number = PLAYER_EYE_HEIGHT,
  eyeHeightB: number = PLAYER_EYE_HEIGHT,
): boolean {
  if (Math.abs(ay - by) > 2.2) return false;
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return true;
  const eyeA = ay + eyeHeightA;
  const eyeB = by + eyeHeightB;
  const vertSpan = Math.abs(eyeB - eyeA);
  const samples = Math.max(2, Math.ceil(Math.max(dist, vertSpan * 2.5) / 0.15));

  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    const rayY = eyeA + (eyeB - eyeA) * t;

    const nearbyWalls = queryNearbyWalls(map, sx, sz, 0.2);
    for (const wall of nearbyWalls) {
      if (rayY < wall.yMin || rayY > wall.yMax) continue;
      if (sx >= wall.minX && sx <= wall.maxX && sz >= wall.minZ && sz <= wall.maxZ) {
        return false;
      }
    }

    // V3.4-01: Solid floor slabs (y in [s.y - thickness, s.y]) & ceiling slabs (y in [s.y, s.y + thickness]) block cross-level rays
    for (const slab of map.floorSlabs) {
      if (rayY < slab.y - slab.thickness || rayY > slab.y) continue;
      if (sx >= slab.minX && sx <= slab.maxX && sz >= slab.minZ && sz <= slab.maxZ) {
        return false;
      }
    }
    for (const slab of map.ceilingSlabs) {
      if (rayY < slab.y || rayY > slab.y + slab.thickness) continue;
      if (sx >= slab.minX && sx <= slab.maxX && sz >= slab.minZ && sz <= slab.maxZ) {
        return false;
      }
    }

    // V3.4-01: Full 3D AABB check across all closed/bolted doors (including exact rayY height span)
    for (const door of map.doors) {
      const st = doorLookup.getDoorState(door.id);
      if (st === 'closed' || st === 'bolted') {
        const box = getDoorWallBox(door);
        if (
          rayY >= box.yMin &&
          rayY <= box.yMax &&
          sx >= box.minX &&
          sx <= box.maxX &&
          sz >= box.minZ &&
          sz <= box.maxZ
        ) {
          return false;
        }
      }
    }
  }
  return true;
}

export function distance3D(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return Math.hypot(bx - ax, by - ay, bz - az);
}
