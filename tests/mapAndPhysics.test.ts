import assert from 'node:assert/strict';
import test from 'node:test';
import { CROUCH_EYE_HEIGHT, FLOOR_HEIGHT, PLAYER_EYE_HEIGHT } from '../shared/constants.js';
import { ABANDONED_CAMPUS_MAP, getRoomAt, isPointIndoors, MAP_DATA } from '../shared/mapData.js';
import { hasLineOfSight, isPointBlocked, moveWithCollision, type DoorStateLookup } from '../shared/physics.js';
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

function walkCampusPath(
  start: { x: number; y: number; z: number },
  waypoints: Array<{ x: number; z: number }>,
  doorLookup: DoorStateLookup = openDoors,
  exitOpen = false,
) {
  let x = start.x;
  let y = start.y;
  let z = start.z;
  for (const wp of waypoints) {
    for (let step = 0; step < 600; step++) {
      const dx = wp.x - x;
      const dz = wp.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.3) break;
      const move = Math.min(0.22, dist);
      const res = moveWithCollision(
        x,
        y,
        z,
        (dx / dist) * move,
        (dz / dist) * move,
        doorLookup,
        exitOpen,
        undefined,
        ABANDONED_CAMPUS_MAP,
      );
      x = res.x;
      y = res.y;
      z = res.z;
    }
    assert.ok(
      Math.hypot(wp.x - x, wp.z - z) < 0.85,
      `Campus path failed to reach (${wp.x}, ${wp.z}); stuck at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`,
    );
  }
  return { x, y, z };
}

test('AC-23: Abandoned Campus is >= 5x larger with 3 floors, 5 zones, 3 cells, 2 exits, 2 blast shutters, 2 map boards, 6 spectral nodes', () => {
  const c = ABANDONED_CAMPUS_MAP;
  assert.ok(
    c.playableAreaM2 >= MAP_DATA.playableAreaM2 * 5,
    `Expected >= 5x area (${MAP_DATA.playableAreaM2 * 5}), got ${c.playableAreaM2}`,
  );
  assert.deepEqual(c.floors, [-1, 0, 1]);
  assert.equal(c.detentionCells.length, 3);
  assert.equal(c.exitGates.length, 2);
  assert.equal(c.doors.filter((d) => d.isBlastShutter).length, 2);
  assert.equal(c.mapBoards.length, 2);
  assert.equal(c.spectralNodes.length, 6);
  assert.equal(c.stairs.length, 5);

  const zones = new Set(c.rooms.map((r) => r.zoneGroup));
  for (const required of ['courtyard', 'dorm', 'teaching', 'canteen', 'bathhouse', 'basement', 'skybridge'] as const) {
    assert.ok(zones.has(required), `Missing required campus zoneGroup: ${required}`);
  }

  for (const sp of [
    ...c.survivorSpawns,
    ...c.ghostSpawns,
    ...c.minionSpawns,
    ...c.detentionCells.map((dc) => dc.trapPoint),
    ...c.detentionCells.map((dc) => dc.rescueExit),
    ...c.spectralNodes,
  ]) {
    assert.equal(
      isPointBlocked(sp.x, sp.y, sp.z, 0.36, c),
      false,
      `Campus point (${sp.x}, ${sp.y}, ${sp.z}) is blocked by a wall`,
    );
  }

  for (const loot of c.lootSpots) {
    assert.equal(isPointBlocked(loot.x, loot.y, loot.z, 0.2, c), false, `Campus loot ${loot.id} is blocked`);
    assert.ok(getRoomAt(loot.x, loot.y, loot.z, c) !== null, `Campus loot ${loot.id} outside named rooms`);
  }

  for (const fp of c.fusePanelSpots) {
    assert.equal(isPointBlocked(fp.x, fp.y, fp.z, 0.25, c), false, `Campus fuse panel ${fp.id} is blocked`);
  }
});

test('AC-24: Campus 3-floor stairs (1F <-> 2F via Dorm + Skybridge + Teaching, and 1F <-> B1 via Dorm/Canteen/Teaching)', () => {
  const c = ABANDONED_CAMPUS_MAP;

  // 1) 1F Dorm -> 2F Dorm -> 2F Glass Skybridge -> 2F Teaching -> 1F Teaching
  const atTeach1F = walkCampusPath(
    { x: -33, y: 0, z: -9.5 },
    [
      { x: -39, z: -9.5 },
      { x: -53.5, z: -9.5 },
      { x: -53.5, z: -4.5 },
      { x: -32.0, z: -4.5 },
      { x: -32.0, z: -19.0 }, // Cross 2F Glass Skybridge!
      { x: -32.0, z: -29.0 }, // Arrive Teaching 2F Gallery!
      { x: 25.0, z: -29.0 },
      { x: 25.0, z: -44.5 },
      { x: 31.0, z: -44.5 },
      { x: 31.0, z: -30.0 },
    ],
  );
  assert.ok(Math.abs(atTeach1F.y) < 0.2, `Expected back on 1F Teaching after descending, y=${atTeach1F.y}`);

  // 2) 1F Dorm South -> B1 West Tunnel -> B1 Boiler Hall -> B1 North Tunnel -> 1F Teaching Foyer
  const upFromB1 = walkCampusPath(
    { x: -33, y: 0, z: 28.0 },
    [
      { x: -39.0, z: 28.0 },
      { x: -53.5, z: 28.0 },
      { x: -53.5, z: 33.0 },
      { x: -37.0, z: 33.0 },
      { x: -37.0, z: 0.0 },
      { x: 0.0, z: 0.0 }, // B1 Boiler Hall center!
      { x: -3.0, z: -12.0 },
      { x: -3.0, z: -33.0 },
      { x: -3.0, z: -45.0 },
    ],
  );
  assert.ok(Math.abs(upFromB1.y) < 0.2, `Expected back on 1F after climbing B1 North Teaching stair, y=${upFromB1.y}`);

  // 3) East Canteen 1F -> B1 East Tunnel -> B1 Boiler Hall
  const eastToB1 = walkCampusPath(
    { x: 38.0, y: 0, z: 28.0 },
    [
      { x: 54.0, z: 28.0 },
      { x: 54.0, z: 33.0 },
      { x: 37.0, z: 33.0 },
      { x: 37.0, z: 0.0 },
      { x: 0.0, z: 0.0 },
    ],
  );
  assert.ok(Math.abs(eastToB1.y - -FLOOR_HEIGHT) < 0.2, `Expected B1 (-3.6m) from East Canteen stair, y=${eastToB1.y}`);

  // 4) Half-height bathhouse partition (1.55m) blocks movement AND crouching LOS (0.95m), while standing over low lecture desk (0.95m) keeps LOS!
  const deskRes = moveWithCollision(-25.0, 0, -40.5, 0, -2.0, openDoors, false, undefined, c);
  assert.ok(deskRes.z > -41.5, 'Low lecture desk must block movement');
  assert.equal(
    hasLineOfSight(-25.0, 0, -40.2, -25.0, 0, -42.8, openDoors, c, PLAYER_EYE_HEIGHT, PLAYER_EYE_HEIGHT),
    true,
    'Standing players can see over 0.95m lecture desk',
  );
  // Bathhouse partition at X=36.0..36.35, Z=-11.5..-4.5, height 1.55m
  assert.equal(
    hasLineOfSight(34.5, 0, -8.0, 38.0, 0, -8.0, openDoors, c, PLAYER_EYE_HEIGHT, CROUCH_EYE_HEIGHT),
    false,
    'Crouching behind 1.55m bathhouse partition must break line of sight',
  );
  assert.equal(
    hasLineOfSight(34.5, 0, -8.0, 38.0, 0, -8.0, openDoors, c, PLAYER_EYE_HEIGHT, PLAYER_EYE_HEIGHT),
    false,
    '1.55m bathhouse partition at standing eye height blocks direct horizontal sight',
  );
});

test('V2-01..V2-04 Anti-Regression: B1 sealed north walls, no 1F pit-drop, open stair shafts, and complete 2F Dorm floor', () => {
  const c = ABANDONED_CAMPUS_MAP;

  // V2-01: Cannot escape north out of B1 West or East basement stairs into void
  const westEsc = moveWithCollision(-46, -1.8, 28, 0, -15, openDoors, false, undefined, c);
  assert.ok(westEsc.z >= 26.0, `V2-01: West B1 stair escaped north into void: z=${westEsc.z}`);
  const eastEsc = moveWithCollision(46, -1.8, 28, 0, -15, openDoors, false, undefined, c);
  assert.ok(eastEsc.z >= 26.0, `V2-01: East B1 stair escaped north into void: z=${eastEsc.z}`);

  // V2-02: Walking north from Teaching 1F main foyer cannot drop into B1 shaft (-2.5, 0, -33.75 -> -34)
  const foyerWalk = moveWithCollision(-2.5, 0, -32.0, 0, -6.0, openDoors, false, undefined, c);
  assert.ok(Math.abs(foyerWalk.y) < 0.2, `V2-02: Teaching 1F foyer player dropped into B1 pit: y=${foyerWalk.y}`);
  assert.ok(foyerWalk.z >= -34.0, `V2-02: Teaching 1F guardrail must stop player before shaft: z=${foyerWalk.z}`);

  // V2-03: No upper-floor slab may seal the interior of any of the 5 stair ramps
  for (const ramp of c.stairs) {
    const upperY = Math.max(ramp.yStart, ramp.yEnd);
    const midX = (ramp.minX + ramp.maxX) / 2;
    const midZ = (ramp.minZ + ramp.maxZ) / 2;
    for (const slab of c.floorSlabs) {
      if (Math.abs(slab.y - upperY) > 0.3) continue;
      const coversMid = midX > slab.minX + 0.05 && midX < slab.maxX - 0.05 && midZ > slab.minZ + 0.05 && midZ < slab.maxZ - 0.05;
      assert.equal(coversMid, false, `V2-03: Floor slab (${slab.material} @ y=${slab.y}) seals stair ${ramp.id}`);
    }
  }

  // V2-04: Every walkable 2F room point (outside open stair shafts) has floor slab coverage
  for (const room of c.rooms) {
    if (room.floor !== 1 || room.tag === 'stair') continue;
    for (let x = room.minX + 0.8; x <= room.maxX - 0.8; x += 2.0) {
      for (let z = room.minZ + 0.8; z <= room.maxZ - 0.8; z += 2.0) {
        const insideStairShaft = c.stairs.some(
          (st) => x >= st.minX && x <= st.maxX && z >= st.minZ && z <= st.maxZ,
        );
        if (insideStairShaft) continue;
        const covered = c.floorSlabs.some(
          (s) => Math.abs(s.y - FLOOR_HEIGHT) < 0.3 && x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ,
        );
        assert.equal(covered, true, `V2-04: Missing 2F floor slab in ${room.id} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
      }
    }
  }
});

test('AC-65 / V3.2-01: isPointIndoors accurately separates 1F/2F/B1 buildings from 1F outdoor courtyard & under-skybridge', () => {
  const c = ABANDONED_CAMPUS_MAP;

  // Classic dorm is always indoor
  assert.equal(isPointIndoors(MAP_DATA, 0, 0, 0), true);

  // 1F West Dorm (under 2F roof at y=6.8) -> MUST be indoor!
  assert.equal(isPointIndoors(c, -42, 0, 6), true, '1F West Dorm must be detected as indoor');
  // 2F West Dorm (y=3.6) -> indoor
  assert.equal(isPointIndoors(c, -42, FLOOR_HEIGHT, 6), true, '2F West Dorm must be detected as indoor');
  // 1F North Teaching (under 2F roof at y=6.8) -> MUST be indoor!
  assert.equal(isPointIndoors(c, 0, 0, -35), true, '1F North Teaching must be detected as indoor');
  // 2F North Teaching (y=3.6) -> indoor
  assert.equal(isPointIndoors(c, 0, FLOOR_HEIGHT, -35), true, '2F North Teaching must be detected as indoor');
  // 1F East Canteen/Bathhouse (under 1F roof at y=3.2) -> indoor
  assert.equal(isPointIndoors(c, 42, 0, 8), true, '1F East Canteen must be detected as indoor');
  // 2F Glass Skybridge (y=3.6) -> indoor
  assert.equal(isPointIndoors(c, -32, FLOOR_HEIGHT, -19), true, '2F Glass Skybridge must be detected as indoor');
  // B1 Boiler Basement (y=-3.6) -> indoor
  assert.equal(isPointIndoors(c, 0, -FLOOR_HEIGHT, 0), true, 'B1 Boiler Hall must be detected as indoor');

  // 1F Outdoor Courtyard center -> outdoor!
  assert.equal(isPointIndoors(c, 0, 0, 14), false, '1F Courtyard center must be outdoor');
  // 1F Outdoor Courtyard directly BENEATH the 2F Glass Skybridge (-32, 0, -19) -> MUST be outdoor!
  assert.equal(isPointIndoors(c, -32, 0, -19), false, '1F Courtyard beneath 2F Skybridge must remain outdoor');
});
