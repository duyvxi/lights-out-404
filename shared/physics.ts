import { FLOOR_HEIGHT, PLAYER_RADIUS } from './constants.js';
import { MAP_DATA, type DoorDef, type WallBox } from './mapData.js';
import type { DoorState } from './protocol.js';

export interface DoorStateLookup {
  getDoorState(doorId: string): DoorState;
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
    yMax: yMin + 2.4,
    material: 'dark_wood',
  };
}

export function computeFloorElevation(x: number, currentY: number, z: number): number {
  for (const ramp of MAP_DATA.stairs) {
    if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.zTop && z <= ramp.zBottom) {
      const t = (ramp.zBottom - z) / (ramp.zBottom - ramp.zTop);
      const clamped = Math.max(0, Math.min(1, t));
      return clamped * FLOOR_HEIGHT;
    }
  }
  // North landings behind the ramp top are strictly 2F
  if ((x <= -18.8 || x >= 18.8) && z < -9.8) {
    return FLOOR_HEIGHT;
  }
  // South landings at the ramp bottom are strictly 1F
  if ((x <= -18.8 || x >= 18.8) && z > 1.6) {
    return 0;
  }
  return currentY >= FLOOR_HEIGHT * 0.5 ? FLOOR_HEIGHT : 0;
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

  // Center is inside AABB: push out along minimum penetration axis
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
): MoveResult {
  // Sub-step large moves to prevent tunneling through thin walls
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
    y = computeFloorElevation(x, y, z);
    const activeFloor: 0 | 1 = y >= FLOOR_HEIGHT * 0.5 ? 1 : 0;

    // 2 solver iterations for smooth corner sliding
    for (let iter = 0; iter < 2; iter++) {
      for (const wall of MAP_DATA.walls) {
        if (wall.floor !== -1 && wall.floor !== activeFloor) continue;
        const res = resolveCircleAABB(x, z, radius, wall);
        if (res.hit) {
          x = res.x;
          z = res.z;
          collided = true;
        }
      }

      // Closed or bolted doors block movement
      for (const door of MAP_DATA.doors) {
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

      // Exit shutter gate blocks movement until fully open
      if (!exitGateOpen && activeFloor === 0) {
        const res = resolveCircleAABB(x, z, radius, MAP_DATA.exitGateWallBox);
        if (res.hit) {
          x = res.x;
          z = res.z;
          collided = true;
        }
      }
    }

    y = computeFloorElevation(x, y, z);
  }

  return { x, y, z, collided };
}

export function isPointBlocked(
  x: number,
  y: number,
  z: number,
  radius: number = PLAYER_RADIUS,
): boolean {
  const activeFloor: 0 | 1 = y >= FLOOR_HEIGHT * 0.5 ? 1 : 0;
  for (const wall of MAP_DATA.walls) {
    if (wall.floor !== -1 && wall.floor !== activeFloor) continue;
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
): boolean {
  if (Math.abs(ay - by) > 2.2) return false;
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return true;
  const samples = Math.ceil(dist / 0.35);
  const floor: 0 | 1 = ((ay + by) / 2) >= FLOOR_HEIGHT * 0.5 ? 1 : 0;

  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    for (const wall of MAP_DATA.walls) {
      if (wall.floor !== -1 && wall.floor !== floor) continue;
      if (sx >= wall.minX && sx <= wall.maxX && sz >= wall.minZ && sz <= wall.maxZ) {
        return false;
      }
    }
    for (const door of MAP_DATA.doors) {
      if (door.floor !== floor) continue;
      const st = doorLookup.getDoorState(door.id);
      if (st === 'closed' || st === 'bolted') {
        const box = getDoorWallBox(door);
        if (sx >= box.minX && sx <= box.maxX && sz >= box.minZ && sz <= box.maxZ) {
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
