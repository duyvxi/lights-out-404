import assert from 'node:assert/strict';
import test from 'node:test';
import { FLOOR_HEIGHT } from '../shared/constants.js';
import { ABANDONED_CAMPUS_MAP, CLASSIC_DORM_MAP, isPointIndoors } from '../shared/mapData.js';
import {
  cameraYawToMinimapAngle,
  clampMinimapPlacement,
  clampPointToMinimapBounds,
  computeMinimapBounds,
  extractFloorMinimapData,
} from '../shared/minimap.js';
import type { GameStateSnapshot, PublicPlayerSnapshot } from '../shared/protocol.js';
import {
  evalFaultyLightFactor,
  resolveViewerVisionProfile,
  selectNearestIndoorLightIndices,
} from '../shared/visualModes.js';

function makeMockPlayer(partial: Partial<PublicPlayerSnapshot> & Pick<PublicPlayerSnapshot, 'id' | 'nickname' | 'role' | 'status' | 'x' | 'y' | 'z'>): PublicPlayerSnapshot {
  return {
    connected: true,
    yaw: 0,
    pitch: 0,
    crouching: false,
    sprinting: false,
    flashlightOn: false,
    hidingSpotId: null,
    hasFuse: false,
    trappedTimer: 0,
    hasBeenTrapped: false,
    invisible: false,
    disguiseAsPlayerId: null,
    stunnedTimer: 0,
    slowedTimer: 0,
    markedForGhostTimer: 0,
    ...partial,
  };
}

function makeMockState(overrides?: Partial<GameStateSnapshot>): GameStateSnapshot {
  return {
    tick: 100,
    mapId: 'abandoned_campus',
    hostId: 'p1',
    phase: 'POWER_OUT',
    remainingSec: 720,
    elapsedSec: 45,
    lightsOn: false,
    blackoutActive: false,
    powerPanelsRepaired: 1,
    powerPanelsRequired: 3,
    hasGateKey: false,
    hasGatePassword: false,
    finalGateTimer: 30,
    finalGateOpen: false,
    activeHorrorEvent: null,
    clueHint: null,
    players: [
      makeMockPlayer({ id: 'p1', nickname: '舍友甲', role: 'survivor', status: 'alive', x: -33, y: 0, z: 4 }),
      makeMockPlayer({ id: 'p2', nickname: '舍友乙', role: 'survivor', status: 'alive', x: 12, y: 0, z: -35, yaw: 1.2, flashlightOn: true }),
      makeMockPlayer({ id: 'g1', nickname: '主鬼', role: 'ghost', status: 'alive', ghostType: 'warden', x: -35, y: 0, z: 2 }),
      makeMockPlayer({ id: 'm1', nickname: '倒戈伥鬼', role: 'survivor', status: 'minion', x: -31, y: 0, z: 5 }),
    ],
    doors: [
      { id: 'door_d1_101', state: 'closed', boltHp: 0 },
      { id: 'door_d2_201', state: 'bolted', boltHp: 2 },
    ],
    fusePanels: [
      { id: 'fp_1f', roomId: 'd1_101', x: -40, y: 0, z: 10, active: true, repaired: false },
      { id: 'fp_2f', roomId: 't2_specimen', x: -20, y: FLOOR_HEIGHT, z: -30, active: true, repaired: true },
      { id: 'fp_b1', roomId: 'b1_boiler', x: 0, y: -FLOOR_HEIGHT, z: 0, active: true, repaired: false },
      { id: 'fp_inactive', roomId: 'c_courtyard', x: 10, y: 0, z: 10, active: false, repaired: false },
    ],
    pickups: [],
    soundPulses: [],
    myRadarMarks: [],
    myVhsInterference: 0,
    myHeartbeatIntensity: 0,
    myBlindTimer: 0,
    ...overrides,
  };
}

test('AC-70: Indoor faulty tubes & emergency exit lights cover both maps and stay > 0 even during BLACKOUT', () => {
  const campusFaulty = ABANDONED_CAMPUS_MAP.lights.filter(
    (l) => l.mode === 'faulty_tube' || l.mode === 'emergency_exit',
  );
  const classicFaulty = CLASSIC_DORM_MAP.lights.filter(
    (l) => l.mode === 'faulty_tube' || l.mode === 'emergency_exit',
  );
  assert.ok(campusFaulty.length >= 20, `abandoned_campus must have >= 20 indoor faulty/emergency lights, got ${campusFaulty.length}`);
  assert.ok(classicFaulty.length >= 12, `classic_dorm must have >= 12 indoor faulty/emergency lights, got ${classicFaulty.length}`);

  // Sample across 10 seconds in unpowered, powered, blackout, and final red states
  for (let i = 0; i < 40; i++) {
    const t = i * 0.25;
    const tubeNormal = evalFaultyLightFactor(t, 1.3, 'faulty_tube', false, false, false);
    const tubeBlackout = evalFaultyLightFactor(t, 1.3, 'faulty_tube', true, false, false);
    const exitBlackout = evalFaultyLightFactor(t, 0.8, 'emergency_exit', true, false, false);
    const tubeFinal = evalFaultyLightFactor(t, 2.1, 'faulty_tube', false, true, true);

    assert.ok(tubeNormal >= 0.2, `Unpowered faulty tube must never drop completely dark at t=${t}`);
    assert.ok(tubeBlackout >= 0.2, `WL-16: Blackout faulty tube must keep outline afterglow at t=${t}`);
    assert.ok(exitBlackout >= 0.5, `WL-16: Emergency exit must stay readable in blackout at t=${t}`);
    assert.ok(tubeFinal >= 0.3, `Final red alarm must stay pulsing > 0 at t=${t}`);
  }

  // Nearest 10-light pool prioritizes fixtures on player's current floor
  const nearest2F = selectNearestIndoorLightIndices(campusFaulty, -33, FLOOR_HEIGHT, 4, 10);
  assert.equal(nearest2F.length, 10);
  const closestLight = campusFaulty[nearest2F[0]];
  assert.ok(
    Math.abs(closestLight.y - (FLOOR_HEIGHT + 2.8)) < 1.0,
    'Closest selected pooled light on 2F must be a 2F fixture',
  );
});

test('V3.3-03 Anti-Regression: Every indoor faulty_tube & emergency_exit fixture has zero wall/slab intersection and has solid overhead support', () => {
  const maps = [ABANDONED_CAMPUS_MAP, CLASSIC_DORM_MAP];
  for (const map of maps) {
    const indoorLights = map.lights.filter((l) => l.mode === 'faulty_tube' || l.mode === 'emergency_exit');
    for (const l of indoorLights) {
      assert.equal(
        isPointIndoors(map, l.x, l.y - 1.5, l.z),
        true,
        `${map.id}: fixture (${l.x},${l.y},${l.z}) must be indoors`,
      );

      // Exact physical fixture AABB matching client/src/sceneBuilder.ts
      const halfX = l.mode === 'faulty_tube' ? 0.59 : 0.31;
      const halfZ = l.mode === 'faulty_tube' ? 0.1 : 0.09;
      const minY = l.mode === 'faulty_tube' ? l.y + 0.12 : l.y - 0.04;
      const maxY = l.mode === 'faulty_tube' ? l.y + 0.26 : l.y + 0.2;
      const minX = l.x - halfX;
      const maxX = l.x + halfX;
      const minZ = l.z - halfZ;
      const maxZ = l.z + halfZ;

      for (const w of map.walls) {
        const hit =
          minX < w.maxX && maxX > w.minX && minZ < w.maxZ && maxZ > w.minZ && minY < w.yMax && maxY > w.yMin;
        assert.equal(
          hit,
          false,
          `${map.id}: ${l.mode} at (${l.x},${l.y},${l.z}) intersects wall ${w.id} [${w.minX}..${w.maxX}, ${w.yMin}..${w.yMax}, ${w.minZ}..${w.maxZ}]`,
        );
      }

      let hasOverheadSupport = false;
      for (const c of map.ceilingSlabs) {
        const cMinY = c.y;
        const cMaxY = c.y + c.thickness;
        const hit =
          minX < c.maxX && maxX > c.minX && minZ < c.maxZ && maxZ > c.minZ && minY < cMaxY && maxY > cMinY;
        assert.equal(
          hit,
          false,
          `${map.id}: ${l.mode} at (${l.x},${l.y},${l.z}) penetrates ceiling slab y=${c.y}`,
        );
        if (l.x >= c.minX && l.x <= c.maxX && l.z >= c.minZ && l.z <= c.maxZ && c.y >= maxY && c.y - maxY <= 1.2) {
          hasOverheadSupport = true;
        }
      }

      for (const f of map.floorSlabs) {
        const fMinY = f.y - f.thickness;
        const fMaxY = f.y;
        const hit =
          minX < f.maxX && maxX > f.minX && minZ < f.maxZ && maxZ > f.minZ && minY < fMaxY && maxY > fMinY;
        assert.equal(
          hit,
          false,
          `${map.id}: ${l.mode} at (${l.x},${l.y},${l.z}) penetrates floor slab y=${f.y}`,
        );
        if (l.x >= f.minX && l.x <= f.maxX && l.z >= f.minZ && l.z <= f.maxZ && fMinY >= maxY && fMinY - maxY <= 1.2) {
          hasOverheadSupport = true;
        }
      }

      assert.equal(
        hasOverheadSupport,
        true,
        `${map.id}: ${l.mode} at (${l.x},${l.y},${l.z}) must have overhead ceiling/floor slab within 1.2m (no mid-air floating)`,
      );
    }
  }
});

test('V3.3-02 Anti-Regression: clampMinimapPlacement keeps compact, expanded & collapsed minimap 100% inside viewport & below top HUD bar', () => {
  const cases = [
    { vw: 844, vh: 390, xPct: 89, yPct: 29, scale: 1.0, mode: 'compact' as const },
    { vw: 844, vh: 390, xPct: 89, yPct: 29, scale: 1.0, mode: 'expanded' as const },
    { vw: 844, vh: 390, xPct: 94, yPct: 14, scale: 1.6, mode: 'expanded' as const },
    { vw: 844, vh: 390, xPct: 6, yPct: 92, scale: 1.6, mode: 'compact' as const },
    { vw: 1280, vh: 800, xPct: 94, yPct: 14, scale: 1.6, mode: 'expanded' as const },
    { vw: 844, vh: 390, xPct: 89, yPct: 29, scale: 1.0, mode: 'collapsed' as const },
  ];

  for (const c of cases) {
    const r = clampMinimapPlacement({
      xPct: c.xPct,
      yPct: c.yPct,
      userScale: c.scale,
      viewMode: c.mode,
      viewportW: c.vw,
      viewportH: c.vh,
    });
    const cx = (r.leftPct / 100) * c.vw;
    const cy = (r.topPct / 100) * c.vh;
    const left = cx - r.renderedWidthPx / 2;
    const right = cx + r.renderedWidthPx / 2;
    const top = cy - r.renderedHeightPx / 2;
    const bottom = cy + r.renderedHeightPx / 2;
    const minTop = c.vh <= 480 ? 37.5 : 45.5;

    assert.ok(left >= 7.5, `${c.vw}x${c.vh} ${c.mode} left=${left} must stay >= 8px`);
    assert.ok(right <= c.vw - 7.5, `${c.vw}x${c.vh} ${c.mode} right=${right} must stay <= ${c.vw - 8}px`);
    assert.ok(top >= minTop, `${c.vw}x${c.vh} ${c.mode} top=${top} must stay clear of top HUD bar (>= ${minTop}px)`);
    assert.ok(bottom <= c.vh - 7.5, `${c.vw}x${c.vh} ${c.mode} bottom=${bottom} must stay <= ${c.vh - 8}px`);
  }
});

test('AC-71 / AC-72: Survivor minimap switches floors B1/1F/2F accurately, maps 4 facing directions, and NEVER exposes ghosts or teammates', () => {
  // 1. Verify 4 cardinal camera yaw directions -> minimap Canvas polar angles
  assert.ok(Math.abs(cameraYawToMinimapAngle(0) - -Math.PI / 2) < 1e-6, 'yaw=0 faces North (-Z, up)');
  assert.ok(Math.abs(Math.abs(cameraYawToMinimapAngle(Math.PI / 2)) - Math.PI) < 1e-6, 'yaw=+PI/2 faces West (-X, left)');
  assert.ok(Math.abs(cameraYawToMinimapAngle(Math.PI) - Math.PI / 2) < 1e-6, 'yaw=PI faces South (+Z, down)');
  assert.ok(Math.abs(cameraYawToMinimapAngle(-Math.PI / 2) - 0) < 1e-6, 'yaw=-PI/2 faces East (+X, right)');

  // 2. Survivor on 1F: sees 1F rooms, 1F active fuse panel, 1F dual exit gates; zero other players
  const state1F = makeMockState();
  const mm1F = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state1F, 'p1');
  assert.equal(mm1F.visible, true);
  assert.equal(mm1F.floor, 0);
  assert.equal(mm1F.floorLabel, '1F');
  assert.deepEqual(mm1F.self, { x: -33, z: 4, floor: 0 });
  assert.ok(mm1F.rooms.length > 0 && mm1F.walls.length > 0 && mm1F.stairs.length > 0);
  assert.equal(mm1F.fusePanels.length, 1, 'Only active 1F fuse panel should appear on 1F minimap');
  assert.equal(mm1F.fusePanels[0].id, 'fp_1f');
  assert.equal(mm1F.exitGates.length, 2, '1F campus minimap should show both exit gates');
  assert.equal(mm1F.hasExitsOnOtherFloor, false);

  // Strict serialization audit: ghost/minion/teammate coordinates must NOT appear anywhere in FloorMinimapData
  const serialized = JSON.stringify(mm1F);
  assert.equal(serialized.includes('舍友乙'), false);
  assert.equal(serialized.includes('主鬼'), false);
  assert.equal(serialized.includes('倒戈伥鬼'), false);
  assert.equal('players' in mm1F, false);
  assert.equal('teammates' in mm1F, false);
  assert.equal('ghosts' in mm1F, false);

  // 3. Survivor moves up to 2F -> switches cleanly to 2F blueprint, 2F fuse panel, and exit floor hint
  const state2F = makeMockState();
  state2F.players[0].y = FLOOR_HEIGHT;
  const mm2F = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state2F, 'p1');
  assert.equal(mm2F.visible, true);
  assert.equal(mm2F.floor, 1);
  assert.equal(mm2F.floorLabel, '2F');
  assert.equal(mm2F.fusePanels.length, 1);
  assert.equal(mm2F.fusePanels[0].id, 'fp_2f');
  assert.equal(mm2F.exitGates.length, 0);
  assert.equal(mm2F.hasExitsOnOtherFloor, true);
  assert.ok(mm2F.otherFloorExitHint.includes('1F'));

  // 4. Survivor descends to B1 -> switches cleanly to B1 underground tunnels & B1 fuse panel
  const stateB1 = makeMockState();
  stateB1.players[0].y = -FLOOR_HEIGHT;
  const mmB1 = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, stateB1, 'p1');
  assert.equal(mmB1.visible, true);
  assert.equal(mmB1.floor, -1);
  assert.equal(mmB1.floorLabel, 'B1');
  assert.equal(mmB1.fusePanels.length, 1);
  assert.equal(mmB1.fusePanels[0].id, 'fp_b1');
  const b1Bounds = computeMinimapBounds(ABANDONED_CAMPUS_MAP, -1);
  assert.ok(b1Bounds.maxX > b1Bounds.minX && b1Bounds.maxZ > b1Bounds.minZ);

  // 5. Ghost & Minion NEVER see survivor minimap
  const mmGhost = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state1F, 'g1');
  assert.equal(mmGhost.visible, false);
  assert.equal(mmGhost.self, null);

  const mmMinion = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state1F, 'm1');
  assert.equal(mmMinion.visible, false);
  assert.equal(mmMinion.self, null);
});

test('AC-74 / AC-70: Vision profiles distinguish Survivor, Regular Ghosts (full cold-green NVG), Blind Ghost (nearsighted fog + boosted radar), and Minion (medium NVG)', () => {
  // Survivor indoors with flashlight OFF still gets readable silhouette lighting (>= 0.35 hemi, >= 0.35 ambient)
  const survOff = resolveViewerVisionProfile({
    role: 'survivor',
    status: 'alive',
    isBlackout: false,
    lightsOn: false,
    indoorBlend: 1.0,
    brightnessOffset: 0,
    flashlightOn: false,
  });
  assert.equal(survOff.nvMode, 'normal');
  assert.equal(survOff.flashlightIntensity, 0);
  assert.ok(survOff.hemiIntensity >= 0.35, 'Indoor survivor hemi floor must allow readable room outlines');
  assert.ok(survOff.ambientIntensity >= 0.35 && survOff.ambientDistance >= 8.0);

  // Survivor indoors with flashlight ON gets powerful contrast beam
  const survOn = resolveViewerVisionProfile({
    role: 'survivor',
    status: 'alive',
    isBlackout: false,
    lightsOn: false,
    indoorBlend: 1.0,
    brightnessOffset: 0,
    flashlightOn: true,
  });
  assert.ok(survOn.flashlightIntensity >= 20, 'Flashlight ON must keep strong contrast beam');

  // Warden / Mimic / Wraith: Full passive cold-green night vision
  for (const gt of ['warden', 'mimic', 'wraith'] as const) {
    const nv = resolveViewerVisionProfile({
      role: 'ghost',
      status: 'alive',
      ghostType: gt,
      isBlackout: false,
      lightsOn: false,
      indoorBlend: 1.0,
      brightnessOffset: 0,
    });
    assert.equal(nv.nvMode, 'ghost_nv_full', `${gt} must get full passive night vision`);
    assert.ok(nv.fogDensity <= 0.015, `${gt} NVG must have low far-sight fog`);
    assert.ok(nv.hemiIntensity >= 1.2, `${gt} NVG must strongly brighten dark rooms`);
    assert.ok(nv.flashlightDistance >= 40);
  }

  // Blind Ghost: preserves nearsighted fog + brighter near silhouettes + boosted radar scale
  const blindNv = resolveViewerVisionProfile({
    role: 'ghost',
    status: 'alive',
    ghostType: 'blind',
    isBlackout: false,
    lightsOn: false,
    indoorBlend: 1.0,
    brightnessOffset: 0,
  });
  assert.equal(blindNv.nvMode, 'ghost_nv_blind');
  assert.ok(blindNv.fogDensity >= 0.09, 'Blind ghost must retain signature nearsighted fog');
  assert.ok(blindNv.hemiIntensity >= 0.9, 'Blind ghost near outlines must be clearly lit');
  assert.ok(blindNv.radarScaleMultiplier >= 1.3, 'Blind ghost sound radar rings must be boosted');

  // Minion: medium-range passive night vision (weaker than full main ghost, stronger than survivor)
  const minionNv = resolveViewerVisionProfile({
    role: 'survivor',
    status: 'minion',
    isBlackout: false,
    lightsOn: false,
    indoorBlend: 1.0,
    brightnessOffset: 0,
  });
  assert.equal(minionNv.nvMode, 'minion_nv_medium');
  assert.ok(minionNv.fogDensity > 0.015 && minionNv.fogDensity < survOff.fogDensity);
  assert.ok(minionNv.hemiIntensity > survOff.hemiIntensity && minionNv.hemiIntensity < 1.2);
});

test('AC-82 / WL-17 (V3.4): Survivor minimap shows ONLY trapped teammates (same-floor vivid vs different-floor faded + border clamp), never free teammates or ghosts', () => {
  const state = makeMockState();
  // Add a trapped teammate locked in East Canteen 1F cell (x: 51, y: 0, z: 13)
  state.players.push({
    ...state.players[1],
    id: 'p_trapped',
    nickname: '被困舍友',
    role: 'survivor',
    status: 'trapped',
    x: 51,
    y: 0,
    z: 13,
    trappedTimer: 48.5,
  });

  // 1. Viewer on 1F -> sees trapped teammate with sameFloor = true; still excludes free teammate p2, ghost g1, minion m1
  const mm1F = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state, 'p1');
  assert.equal(mm1F.trappedAllies.length, 1);
  assert.equal(mm1F.trappedAllies[0].id, 'p_trapped');
  assert.equal(mm1F.trappedAllies[0].sameFloor, true);
  assert.equal(mm1F.trappedAllies[0].floorLabel, '1F');
  const s1F = JSON.stringify(mm1F);
  assert.equal(s1F.includes('舍友乙'), false, 'Free alive teammate must remain hidden');
  assert.equal(s1F.includes('主鬼'), false, 'Main ghost must remain hidden');
  assert.equal(s1F.includes('倒戈伥鬼'), false, 'Minion must remain hidden');

  // 2. Viewer ascends to 2F -> sees trapped 1F teammate with sameFloor = false, and East Canteen 1F clamps cleanly inside 2F bounds
  const state2F = {
    ...state,
    players: state.players.map((p) => (p.id === 'p1' ? { ...p, y: FLOOR_HEIGHT } : p)),
  };
  const mm2F = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state2F, 'p1');
  assert.equal(mm2F.floor, 1);
  assert.equal(mm2F.trappedAllies.length, 1);
  assert.equal(mm2F.trappedAllies[0].sameFloor, false);
  assert.equal(mm2F.trappedAllies[0].floorLabel, '1F');
  const clamped = clampPointToMinimapBounds(
    mm2F.trappedAllies[0].x,
    mm2F.trappedAllies[0].z,
    mm2F.bounds,
    1.4,
  );
  assert.equal(clamped.clamped, true, 'East Canteen 1F cell lies outside 2F bounds and must clamp to inner border');
  assert.ok(clamped.x <= mm2F.bounds.maxX - 1.39 && clamped.x >= mm2F.bounds.minX + 1.39);

  // 3. Ghost & Minion still see visible = false and empty trappedAllies
  const mmGhost = extractFloorMinimapData(ABANDONED_CAMPUS_MAP, state, 'g1');
  assert.equal(mmGhost.visible, false);
  assert.equal(mmGhost.trappedAllies.length, 0);
});
