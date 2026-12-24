import assert from 'node:assert/strict';
import test from 'node:test';
import { FLOOR_HEIGHT } from '../shared/constants.js';
import { getRoomAt, MAP_DATA } from '../shared/mapData.js';
import { isPointBlocked, moveWithCollision, type DoorStateLookup } from '../shared/physics.js';
import type { DoorState } from '../shared/protocol.js';

const openDoors: DoorStateLookup = {
  getDoorState: () => 'open',
};

const closedDoors: DoorStateLookup = {
  getDoorState: () => 'closed',
};

function walkPath(
  start: { x: number; y: number; z: number },
  waypoints: Array<{ x: number; z: number }>,
  doorLookup: DoorStateLookup = openDoors,
  exitOpen = false,
) {
  let x = start.x;
  let y = start.y;
  let z = start.z;
  for (const wp of waypoints) {
    for (let step = 0; step < 300; step++) {
      const dx = wp.x - x;
      const dz = wp.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) break;
      const move = Math.min(0.18, dist);
      const res = moveWithCollision(x, y, z, (dx / dist) * move, (dz / dist) * move, doorLookup, exitOpen);
      x = res.x;
      y = res.y;
      z = res.z;
    }
    assert.ok(
      Math.hypot(wp.x - x, wp.z - z) < 0.65,
      `Failed to reach waypoint (${wp.x}, ${wp.z}); stuck at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`,
    );
  }
  return { x, y, z };
}

test('AC-05: 23 planned dorm rooms, landmarks, anchors and unobstructed spawns exist', () => {
  assert.equal(MAP_DATA.rooms.length, 23, 'Expected 12 rooms on 1F + 11 rooms on 2F = 23');
  assert.equal(MAP_DATA.rooms.filter((r) => r.floor === 0).length, 12);
  assert.equal(MAP_DATA.rooms.filter((r) => r.floor === 1).length, 11);
  assert.ok(MAP_DATA.rooms.some((r) => r.id === 'f2_404'));
  assert.ok(MAP_DATA.rooms.some((r) => r.id === 'f1_cell'));
  assert.ok(MAP_DATA.rooms.some((r) => r.id === 'f1_warden'));
  assert.equal(MAP_DATA.wraithAnchors.length, 4);
  assert.equal(MAP_DATA.stairs.length, 2);

  for (const sp of [...MAP_DATA.survivorSpawns, ...MAP_DATA.ghostSpawns, ...MAP_DATA.minionSpawns, MAP_DATA.cellTrapPoint]) {
    assert.equal(isPointBlocked(sp.x, sp.y, sp.z), false, `Spawn (${sp.x},${sp.y},${sp.z}) is inside wall`);
  }

  for (const loot of MAP_DATA.lootSpots) {
    assert.equal(isPointBlocked(loot.x, loot.y, loot.z, 0.2), false, `Loot spot ${loot.id} is blocked`);
    assert.ok(getRoomAt(loot.x, loot.y, loot.z) !== null, `Loot spot ${loot.id} not inside any room`);
  }
});

test('AC-05: Wall & closed door collision blocks penetration; exit gate blocks until open', () => {
  // Attempt to push north through solid wall of 101 dorm
  const blocked = moveWithCollision(-12.8, 0, -12.0, 0, -5.0, openDoors, false);
  assert.ok(blocked.z > -12.6, `Player tunneled through north outer wall: z=${blocked.z}`);

  // Attempt to walk through closed door_101 (at x=-12.8, z=-2.4)
  const blockedDoor = moveWithCollision(-12.8, 0, -1.5, 0, -3.0, closedDoors, false);
  assert.ok(blockedDoor.z > -2.4, `Player walked through closed door: z=${blockedDoor.z}`);

  // Attempt to walk through closed exit shutter gate (z=12.6)
  const blockedGate = moveWithCollision(-1.0, 0, 11.6, 0, 3.0, openDoors, false);
  assert.ok(blockedGate.z < 12.6, `Player walked through closed exit gate: z=${blockedGate.z}`);

  // Once exit gate opens, player can enter escape zone (z > 13.0)
  const escaped = moveWithCollision(-1.0, 0, 11.6, 0, 2.5, openDoors, true);
  assert.ok(escaped.z > 13.2, `Player could not pass open exit gate: z=${escaped.z}`);
});

test('AC-05: Bidirectional 1F <-> 2F traversal via West and East stairwells', () => {
  // Walk 1F Central Hall -> West Stairwell -> 2F Central Hall -> East Stairwell -> 1F Central Hall
  const at2F = walkPath(
    { x: -14, y: 0, z: 0 },
    [
      { x: -17.4, z: 0 },
      { x: -17.4, z: 3.4 },
      { x: -20.4, z: 3.4 },
      { x: -20.4, z: -11.2 },
      { x: -17.4, z: -11.2 },
      { x: -17.4, z: 0 },
      { x: -12.0, z: 0 },
    ],
  );
  assert.equal(at2F.y, FLOOR_HEIGHT, 'Should arrive cleanly on 2F via West stairwell');

  const back1F = walkPath(at2F, [
    { x: 14.0, z: 0 },
    { x: 17.4, z: 0 },
    { x: 17.4, z: -11.2 },
    { x: 20.4, z: -11.2 },
    { x: 20.4, z: 3.4 },
    { x: 17.4, z: 3.4 },
    { x: 17.4, z: 0 },
    { x: 12.0, z: 0 },
  ]);
  assert.equal(back1F.y, 0, 'Should descend cleanly back to 1F via East stairwell');
});

test('AC-05: Bolted doors block movement just like closed doors', () => {
  const boltedLookup: DoorStateLookup = {
    getDoorState: (id): DoorState => (id === 'door_101' ? 'bolted' : 'open'),
  };
  const res = moveWithCollision(-12.8, 0, -1.5, 0, -3.0, boltedLookup, false);
  assert.ok(res.z > -2.4);
});
