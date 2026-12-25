import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BATTERY_MAX,
  BATTERY_RESTORE_AMOUNT,
  CAMPUS_TRAPPED_BLEED_DURATION,
  DOOR_BOLT_HP,
  FINAL_GATE_DURATION,
  FLASH_BLIND_GHOST_DURATION,
  FLASH_STUN_MINION_DURATION,
  FLOOR_HEIGHT,
  FUSE_REPAIR_DURATION,
  GHOST_DEFS,
  MAP_BOARD_VIEW_DURATION,
  MAX_INVENTORY_SLOTS,
  MINION_MARK_DURATION,
  MINION_SLOW_DURATION,
  RESCUE_DURATION,
  SPECTRAL_NODE_COOLDOWN,
  TRAPPED_BLEED_DURATION,
  type GhostType,
} from '../shared/constants.js';
import { ABANDONED_CAMPUS_MAP, MAP_DATA } from '../shared/mapData.js';
import type { JumpscarePayload, MatchSummaryPayload } from '../shared/protocol.js';
import { GameEngine, type MatchParticipantInit } from '../server/gameEngine.js';

function createTestEngine(ghostType: GhostType = 'warden', seed = 4048, participants?: MatchParticipantInit[]) {
  const toasts: Array<{ playerId: string | null; message: string; level: string }> = [];
  const jumpscares: Array<{ playerId: string; payload: JumpscarePayload }> = [];
  let summary: MatchSummaryPayload | null = null;

  const roster: MatchParticipantInit[] = participants ?? [
    { id: 's1', nickname: '舍友A', role: 'survivor' },
    { id: 's2', nickname: '舍友B', role: 'survivor' },
    { id: 's3', nickname: '舍友C', role: 'survivor' },
    { id: 'g1', nickname: '当鬼的舍友', role: 'ghost' },
  ];

  const engine = new GameEngine(roster, ghostType, 'standard', seed, {
    onToast: (playerId, message, level) => toasts.push({ playerId, message, level }),
    onJumpscare: (playerId, payload) => jumpscares.push({ playerId, payload }),
    onGameOver: (s) => {
      summary = s;
    },
  });

  return { engine, toasts, jumpscares, getSummary: () => summary };
}

test('AC-06: Per-match randomization varies panels, keys, items and bolted doors across 20 seeds', () => {
  const signatures = new Set<string>();
  for (let seed = 1001; seed <= 1020; seed++) {
    const { engine } = createTestEngine('warden', seed);
    const activePanels = [...engine.fusePanels.values()].filter((p) => p.active).map((p) => p.id).sort();
    const keyPk = engine.pickups.get('pickup_key')!;
    const passPk = engine.pickups.get('pickup_password')!;
    const bolted = [...engine.doors.values()].filter((d) => d.state === 'bolted').map((d) => d.id).sort();

    assert.equal(activePanels.length, 3);
    assert.equal(bolted.length, 2);
    assert.notEqual(keyPk.roomId, passPk.roomId);

    signatures.add(`${activePanels.join(',')}|${keyPk.roomId}|${passPk.roomId}|${bolted.join(',')}`);
  }
  assert.ok(signatures.size >= 10, `Expected diverse random setups, got only ${signatures.size}`);
});

test('AC-07: Complete 3-phase escape loop (POWER_OUT -> KEY_HUNT -> FINAL_ESCAPE -> Survivor Victory)', () => {
  const { engine, getSummary } = createTestEngine('warden', 2026);
  const s1 = engine.players.get('s1')!;
  assert.equal(engine.phase, 'POWER_OUT');

  // Phase 1: Pick up fuses and repair all 3 active fuse panels
  const activePanels = [...engine.fusePanels.values()].filter((p) => p.active);
  const fusePickups = [...engine.pickups.values()].filter((pk) => pk.kind === 'fuse');

  for (let i = 0; i < activePanels.length; i++) {
    const fuse = fusePickups[i];
    s1.x = fuse.x;
    s1.y = fuse.y;
    s1.z = fuse.z;
    engine.handleInteractPress('s1');
    assert.equal(s1.hasFuse, true);

    const panel = activePanels[i];
    s1.x = panel.x;
    s1.y = panel.y;
    s1.z = panel.z;
    engine.handleInteractPress('s1');
    // Channel for FUSE_REPAIR_DURATION
    for (let t = 0; t < Math.ceil(FUSE_REPAIR_DURATION / 0.1) + 2; t++) {
      engine.step(0.1);
    }
    assert.equal(panel.repaired, true);
  }

  assert.equal(engine.phase, 'KEY_HUNT');
  assert.equal(engine.lightsOn, true);
  assert.ok(engine.clueHint && engine.clueHint.length > 0);

  // Phase 2: Collect Gate Key & Password (team shared)
  const keyPk = engine.pickups.get('pickup_key')!;
  const passPk = engine.pickups.get('pickup_password')!;
  s1.x = keyPk.x;
  s1.y = keyPk.y;
  s1.z = keyPk.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.hasGateKey, true);

  s1.x = passPk.x;
  s1.y = passPk.y;
  s1.z = passPk.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.hasGatePassword, true);

  // Phase 3: Activate 1F Exit Iron Shutter Gate -> 30s countdown -> escape
  s1.x = MAP_DATA.exitGateControlPoint.x;
  s1.y = 0;
  s1.z = MAP_DATA.exitGateControlPoint.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.phase, 'FINAL_ESCAPE');
  assert.equal(engine.finalGateOpen, false);

  for (let t = 0; t < Math.ceil(FINAL_GATE_DURATION / 0.1) + 2; t++) {
    engine.step(0.1);
  }
  assert.equal(engine.finalGateOpen, true);

  // All 3 survivors walk into escape zone
  for (const id of ['s1', 's2', 's3']) {
    const sv = engine.players.get(id)!;
    sv.x = -1.0;
    sv.y = 0;
    sv.z = 14.0;
  }
  engine.step(0.05);

  const summary = getSummary();
  assert.ok(summary !== null, 'Expected match summary after all survivors escaped');
  assert.equal(summary.winner, 'survivors');
  assert.equal(summary.escapedCount, 3);
  assert.equal(summary.revealedGhostType, 'warden');
});

test('AC-08 & WL-03: Ghost identity is hidden from survivors and all 4 ghosts skills work', () => {
  // 1) Warden
  {
    const { engine } = createTestEngine('warden', 11);
    const survSnap = engine.buildSnapshotForPlayer('s1');
    const ghostSnap = engine.buildSnapshotForPlayer('g1');
    for (const p of survSnap.players) {
      assert.equal(p.ghostType, undefined, 'ghostType must NEVER be sent to survivors');
    }
    assert.equal(ghostSnap.players.find((p) => p.id === 'g1')?.ghostType, 'warden');

    const g1 = engine.players.get('g1')!;
    g1.skill1Cd = 0;
    g1.skill2Cd = 0;
    engine.lightsOn = true;

    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.ok(engine.wardenBlackoutSec > 17);
    assert.equal(engine.buildSnapshotForPlayer('s1').lightsOn, false);

    // Kick bolted door
    const door101 = MAP_DATA.doors.find((d) => d.id === 'door_101')!;
    engine.doors.set('door_101', { id: 'door_101', state: 'bolted', boltHp: DOOR_BOLT_HP });
    g1.x = door101.x;
    g1.y = 0;
    g1.z = door101.z + 1.0;
    assert.equal(engine.handleGhostSkill('g1', 2), true);
    assert.equal(engine.doors.get('door_101')?.state, 'broken');
  }

  // 2) Mimic
  {
    const { engine, jumpscares } = createTestEngine('mimic', 22);
    const g1 = engine.players.get('g1')!;
    const s1 = engine.players.get('s1')!;
    g1.skill1Cd = 0;
    g1.skill2Cd = 0;

    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.ok(g1.disguiseAsPlayerId !== null);
    assert.ok(g1.skill1Cd > 0, 'F-04: skill1Cd must be active during disguise');
    // F-04: Manual reveal MUST work while skill1Cd > 0 (no cheat reset!)
    g1.x = s1.x + 1.5;
    g1.y = s1.y;
    g1.z = s1.z;
    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.equal(g1.disguiseAsPlayerId, null);
    const mimicScare = jumpscares.find((j) => j.playerId === 's1' && j.payload.reason === 'mimic_reveal');
    assert.ok(mimicScare);
    // F-01: JUMPSCARE payload must NEVER contain ghostType
    assert.equal('ghostType' in mimicScare.payload, false);

    assert.equal(engine.handleGhostSkill('g1', 2), true);
    assert.equal(engine.decoyEmitters.length, 1);
  }

  // 3) Wraith
  {
    const { engine } = createTestEngine('wraith', 33);
    const g1 = engine.players.get('g1')!;
    g1.skill1Cd = 0;
    g1.skill2Cd = 0;
    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.equal(g1.invisible, true);
    assert.ok(g1.skill1Cd > 0);
    // F-04: Wraith manual early uncloak MUST work while skill1Cd > 0
    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.equal(g1.invisible, false);
    assert.ok(g1.postRevealDelay > 0.9);
    assert.equal(engine.handleGhostSkill('g1', 2), true);
    assert.equal(g1.wraithAnchorIndex, 1);
    assert.equal(g1.x, MAP_DATA.wraithAnchors[1].x);
  }

  // 4) Blind
  {
    const { engine } = createTestEngine('blind', 44);
    const g1 = engine.players.get('g1')!;
    const s1 = engine.players.get('s1')!;
    g1.skill1Cd = 0;
    g1.skill2Cd = 0;
    g1.x = 0;
    g1.y = 0;
    g1.z = 0;
    s1.x = 4;
    s1.y = 0;
    s1.z = 0;
    s1.crouching = false;

    assert.equal(engine.handleGhostSkill('g1', 1), true);
    assert.ok(g1.blindChargeTimer >= GHOST_DEFS.blind.skill1.durationSec - 0.1);
    assert.equal(engine.handleGhostSkill('g1', 2), true);
    const snap = engine.buildSnapshotForPlayer('g1');
    assert.ok(snap.myRadarMarks?.some((m) => m.id === 'echo_s1'));
  }
});

test('AC-09 & WL-04: First catch traps in Cell -> rescue -> second catch turns into Minion (slow + mark, non-lethal)', () => {
  const { engine, jumpscares } = createTestEngine('warden', 55);
  const g1 = engine.players.get('g1')!;
  const s1 = engine.players.get('s1')!;
  const s2 = engine.players.get('s2')!;
  g1.attackCd = 0;

  // Catch s1 first time
  g1.x = s1.x + 0.8;
  g1.y = s1.y;
  g1.z = s1.z;
  assert.equal(engine.handleGhostAttack('g1'), true);
  assert.equal(s1.status, 'trapped');
  assert.equal(s1.trappedTimer, TRAPPED_BLEED_DURATION);
  assert.equal(s1.x, MAP_DATA.cellTrapPoint.x);
  const catchScare = jumpscares.find((j) => j.playerId === 's1' && j.payload.reason === 'caught');
  assert.ok(catchScare);
  assert.equal('ghostType' in catchScare.payload, false, 'F-01: caught jumpscare must not leak ghostType');

  // s2 rescues s1 at cell door (4s)
  const cellDoor = MAP_DATA.doors.find((d) => d.isCellDoor)!;
  s2.x = cellDoor.x;
  s2.y = 0;
  s2.z = cellDoor.z - 0.8;
  engine.handleInteractPress('s2');
  for (let t = 0; t < Math.ceil(RESCUE_DURATION / 0.1) + 2; t++) {
    engine.step(0.1);
  }
  assert.equal(s1.status, 'alive');
  assert.equal(s1.hasBeenTrapped, true);

  // Second catch converts s1 immediately to MINION
  g1.attackCd = 0;
  g1.x = s1.x + 0.7;
  g1.y = s1.y;
  g1.z = s1.z;
  assert.equal(engine.handleGhostAttack('g1'), true);
  assert.equal(s1.status, 'minion');

  // Minion attacks s2: must NOT kill/trap, must apply slow + 5s ghost mark
  s1.attackCd = 0;
  s1.x = s2.x + 0.8;
  s1.y = s2.y;
  s1.z = s2.z;
  assert.equal(engine.handleGhostAttack('s1'), true);
  assert.equal(s2.status, 'alive', 'WL-04: Minion attack must never kill or trap survivor');
  assert.equal(s2.slowedTimer, MINION_SLOW_DURATION);
  assert.equal(s2.markedForGhostTimer, MINION_MARK_DURATION);
  const minionScare = jumpscares.find((j) => j.playerId === 's2' && j.payload.reason === 'minion_hit');
  assert.ok(minionScare);
  assert.equal('ghostType' in minionScare.payload, false, 'F-01: minion jumpscare must not leak ghostType');
  const ghostSnap = engine.buildSnapshotForPlayer('g1');
  assert.ok(ghostSnap.myRadarMarks?.some((m) => m.id === 's2' && m.kind === 'marked'));
});

test('AC-10: Hiding spots & all 6 dorm items + 2-slot cap work with exact stats', () => {
  const { engine } = createTestEngine('warden', 66);
  const s1 = engine.players.get('s1')!;
  const s2 = engine.players.get('s2')!;
  const g1 = engine.players.get('g1')!;

  // Hiding enter & exit
  const spot = MAP_DATA.hidingSpots[0];
  s1.x = spot.x;
  s1.y = spot.y;
  s1.z = spot.z;
  engine.handleInteractPress('s1');
  assert.equal(s1.hidingSpotId, spot.id);
  engine.handleInteractPress('s1');
  assert.equal(s1.hidingSpotId, null);

  // Inventory max 2 slots enforcement
  s1.inventory = ['battery', 'energy_drink'];
  const extraItem = [...engine.pickups.values()].find((p) => p.kind === 'item')!;
  s1.x = extraItem.x;
  s1.y = extraItem.y;
  s1.z = extraItem.z;
  engine.handleInteractPress('s1');
  assert.equal(s1.inventory.length, MAX_INVENTORY_SLOTS);

  // 1) Battery (+60%)
  s1.battery = 20;
  assert.equal(engine.handleUseItem('s1', 0), true);
  assert.equal(s1.battery, Math.min(BATTERY_MAX, 20 + BATTERY_RESTORE_AMOUNT));

  // 2) Energy drink (100% stamina + 6s speed boost)
  s1.stamina = 15;
  assert.equal(engine.handleUseItem('s1', 0), true);
  assert.equal(s1.stamina, 100);
  assert.ok(s1.speedBoostTimer >= 5.9);

  // 3) Pistol (replaces alarm clock — AC-78/AC-79)
  s1.x = 0;
  s1.y = 0;
  s1.z = 0;
  s1.yaw = -Math.PI / 2; // faces +X
  s1.pitch = 0;
  g1.x = 6.0;
  g1.y = 0;
  g1.z = 0;
  g1.stunnedTimer = 0;
  s1.inventory = ['pistol'];
  assert.equal(engine.handleFirePistol('s1', 0, -Math.PI / 2, 0), true);
  assert.equal(s1.inventory.length, 0, 'Pistol is a one-time consumable');
  assert.equal(g1.stunnedTimer, 10.0, 'Pistol hit stuns main ghost for 10s');
  assert.ok(engine.soundPulses.some((sp) => sp.kind === 'gunshot' && sp.visibleToGhost), 'Gunshot emits loud sound pulse');
  g1.stunnedTimer = 0;

  // 4) Door bolt (requires 3 bashes from regular ghost)
  const d102 = MAP_DATA.doors.find((d) => d.id === 'door_102')!;
  engine.doors.set('door_102', { id: 'door_102', state: 'closed', boltHp: 0 });
  s1.x = d102.x;
  s1.y = 0;
  s1.z = d102.z + 0.8;
  s1.inventory = ['door_bolt'];
  assert.equal(engine.handleUseItem('s1', 0), true);
  assert.equal(engine.doors.get('door_102')?.state, 'bolted');
  assert.equal(engine.doors.get('door_102')?.boltHp, DOOR_BOLT_HP);

  g1.x = d102.x;
  g1.y = 0;
  g1.z = d102.z - 0.8;
  for (let hit = 1; hit <= DOOR_BOLT_HP; hit++) {
    g1.attackCd = 0;
    engine.handleGhostAttack('g1');
  }
  assert.equal(engine.doors.get('door_102')?.state, 'broken');

  // 5) Flash bulb (blinds main ghost 3s, stuns minion 4s) along open 1F central hallway
  s2.status = 'minion';
  s1.x = 0;
  s1.y = 0;
  s1.z = 0;
  s1.yaw = -Math.PI / 2; // faces +X down central hallway
  g1.x = 3.0;
  g1.y = 0;
  g1.z = 0;
  s2.x = 3.2;
  s2.y = 0;
  s2.z = 0.4;
  s1.inventory = ['flash_bulb'];
  assert.equal(engine.handleUseItem('s1', 0), true);
  assert.equal(g1.stunnedTimer, FLASH_BLIND_GHOST_DURATION);
  assert.equal(s2.stunnedTimer, FLASH_STUN_MINION_DURATION);

  // 6) Talisman passive catch protection
  g1.stunnedTimer = 0;
  g1.attackCd = 0;
  g1.x = s1.x + 0.8;
  g1.z = s1.z;
  s1.inventory = ['talisman'];
  assert.equal(engine.handleGhostAttack('g1'), true);
  assert.equal(s1.status, 'alive', 'Talisman must cancel catch');
  assert.equal(s1.inventory.length, 0, 'Talisman must be consumed');
  assert.ok(g1.stunnedTimer >= 1.9);
});

test('AC-11 & F-05: AI patrolling ghost smoothly patrols across 2F -> East Stairwell -> 1F without stalling', () => {
  const { engine } = createTestEngine('warden', 77, [
    { id: 'solo', nickname: '单人测试员', role: 'survivor' },
    { id: 'ai_ghost', nickname: '巡楼厉鬼（AI）', role: 'ghost', isAi: true },
  ]);
  const ai = engine.players.get('ai_ghost')!;
  const startY = ai.y;
  assert.ok(startY > 3.0, 'AI ghost spawns on 2F central hall');

  let minYSeen = startY;
  for (let i = 0; i < 450; i++) {
    engine.step(0.05);
    minYSeen = Math.min(minYSeen, ai.y);
  }
  assert.ok(minYSeen < 0.5, `F-05: Expected AI ghost to descend East stairwell to 1F smoothly, minY=${minYSeen.toFixed(2)}`);
});

test('AC-26, AC-27, AC-28, AC-29, AC-30, AC-31: Abandoned Campus full mechanics (3 cells, B1 blast shutters, dual exits, spectral warp, 5s map board, 3 fuses + 28 items + AI patrol)', () => {
  const summaries: MatchSummaryPayload[] = [];
  const engine = new GameEngine(
    [
      { id: 'g1', nickname: '宿管鬼', role: 'ghost' },
      { id: 's1', nickname: '舍友甲', role: 'survivor' },
      { id: 's2', nickname: '舍友乙', role: 'survivor' },
      { id: 's3', nickname: '舍友丙', role: 'survivor' },
    ],
    'warden',
    'standard',
    20260404,
    {
      onToast: () => {},
      onJumpscare: () => {},
      onGameOver: (s) => summaries.push(s),
    },
    'abandoned_campus',
  );

  // AC-31: Fixed 3 active fuse panels + 4 fuses + 28 items
  assert.equal(engine.powerPanelsRequired, 3);
  const activePanels = [...engine.fusePanels.values()].filter((p) => p.active);
  assert.equal(activePanels.length, 3);
  const spawnedFuses = [...engine.pickups.values()].filter((p) => p.kind === 'fuse');
  assert.equal(spawnedFuses.length, 4);
  const spawnedItems = [...engine.pickups.values()].filter((p) => p.kind === 'item');
  assert.equal(spawnedItems.length, 28);

  const g1 = engine.players.get('g1')!;
  const s1 = engine.players.get('s1')!;
  const s2 = engine.players.get('s2')!;
  const s3 = engine.players.get('s3')!;

  // AC-30: 5-second campus map board (Courtyard notice board)
  const board = ABANDONED_CAMPUS_MAP.mapBoards[0];
  s1.x = board.x;
  s1.y = board.y;
  s1.z = board.z + 1.0;
  engine.handleInteractPress('s1');
  assert.equal(s1.mapBoardTimer, MAP_BOARD_VIEW_DURATION);
  const s1Snap = engine.buildSnapshotForPlayer('s1');
  assert.equal(s1Snap.players.find((p) => p.id === 's1')?.mapBoardTimer, MAP_BOARD_VIEW_DURATION);
  // Ghost type still hidden!
  assert.equal(s1Snap.players.find((p) => p.id === 'g1')?.ghostType, undefined);
  for (let i = 0; i < 105; i++) engine.step(0.05);
  assert.equal(s1.mapBoardTimer, 0, 'Map board auto-closes after 5s');

  // AC-27: B1 Blast Shutter starts open -> survivor drops it -> ghost bashes 3x (or Warden kicks 1x)
  const blastWest = ABANDONED_CAMPUS_MAP.doors.find((d) => d.id === 'door_blast_west')!;
  assert.equal(engine.doors.get('door_blast_west')?.state, 'open');
  s1.x = blastWest.x - 1.2;
  s1.y = -FLOOR_HEIGHT;
  s1.z = blastWest.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.doors.get('door_blast_west')?.state, 'bolted');
  assert.equal(engine.doors.get('door_blast_west')?.boltHp, DOOR_BOLT_HP);

  g1.x = blastWest.x + 1.2;
  g1.y = -FLOOR_HEIGHT;
  g1.z = blastWest.z;
  g1.skill2Cd = 0;
  assert.equal(engine.handleGhostSkill('g1', 2), true, 'Warden kick breaks B1 blast shutter in 1 hit');
  assert.equal(engine.doors.get('door_blast_west')?.state, 'broken');

  // Also test normal 3-hit bash on East Blast Shutter
  const blastEast = ABANDONED_CAMPUS_MAP.doors.find((d) => d.id === 'door_blast_east')!;
  s1.x = blastEast.x + 1.2;
  s1.y = -FLOOR_HEIGHT;
  s1.z = blastEast.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.doors.get('door_blast_east')?.state, 'bolted');
  g1.x = blastEast.x - 1.2;
  g1.y = -FLOOR_HEIGHT;
  g1.z = blastEast.z;
  for (let h = 0; h < DOOR_BOLT_HP; h++) {
    g1.attackCd = 0;
    engine.handleGhostAttack('g1');
  }
  assert.equal(engine.doors.get('door_blast_east')?.state, 'broken');

  // AC-29: Ghost 6 Spectral Nodes cross-zone warp + 18s cooldown (single 6-cycle traverses all regions)
  const node0 = ABANDONED_CAMPUS_MAP.spectralNodes[0];
  const expectedDest = ABANDONED_CAMPUS_MAP.spectralNodes[1];
  g1.x = node0.x;
  g1.y = node0.y;
  g1.z = node0.z;
  g1.spectralWarpCd = 0;
  engine.handleInteractPress('g1');
  assert.equal(g1.x, expectedDest.x);
  assert.equal(g1.y, expectedDest.y);
  assert.equal(g1.z, expectedDest.z);
  assert.equal(g1.spectralWarpCd, SPECTRAL_NODE_COOLDOWN);

  // AC-26: Nearest Detention Cell trapping (catch s2 near East Canteen -> traps in East Freezer with 75s timer!)
  const eastCell = ABANDONED_CAMPUS_MAP.detentionCells.find((c) => c.id === 'cell_canteen')!;
  s2.x = 38.0;
  s2.y = 0;
  s2.z = 14.0;
  g1.x = 38.5;
  g1.y = 0;
  g1.z = 14.0;
  g1.attackCd = 0;
  assert.equal(engine.handleGhostAttack('g1'), true);
  assert.equal(s2.status, 'trapped');
  assert.equal(s2.trappedCellId, 'cell_canteen');
  assert.equal(s2.trappedTimer, CAMPUS_TRAPPED_BLEED_DURATION);
  assert.equal(s2.x, eastCell.trapPoint.x);

  // Rescue s2 from East Freezer door (4s channel)
  const freezerDoor = ABANDONED_CAMPUS_MAP.doors.find((d) => d.id === eastCell.doorId)!;
  s1.x = freezerDoor.x - 1.0;
  s1.y = 0;
  s1.z = freezerDoor.z;
  engine.handleInteractPress('s1');
  for (let i = 0; i < Math.ceil(RESCUE_DURATION / 0.05) + 3; i++) {
    engine.step(0.05);
  }
  assert.equal(s2.status, 'alive');
  assert.equal(s2.hasBeenTrapped, true);

  // AC-28: Dual Linked Exit Gates — activate at NE Backhill Gate -> opens BOTH gates -> escape via South & NE gates!
  engine.phase = 'KEY_HUNT';
  engine.hasGateKey = true;
  engine.hasGatePassword = true;
  const neGate = ABANDONED_CAMPUS_MAP.exitGates[1];
  const southGate = ABANDONED_CAMPUS_MAP.exitGates[0];
  s1.x = neGate.controlPoint.x;
  s1.y = neGate.controlPoint.y;
  s1.z = neGate.controlPoint.z;
  engine.handleInteractPress('s1');
  assert.equal(engine.phase, 'FINAL_ESCAPE');
  for (let i = 0; i < Math.ceil(FINAL_GATE_DURATION / 0.05) + 5; i++) {
    engine.step(0.05);
  }
  assert.equal(engine.finalGateOpen, true);

  // s1 escapes through NE Backhill Gate, s2 & s3 escape through South Main Gate
  s1.x = 60.0;
  s1.y = 0;
  s1.z = -34.0;
  s2.x = 0.0;
  s2.y = 0;
  s2.z = 50.5;
  s3.x = 0.0;
  s3.y = 0;
  s3.z = 50.5;
  engine.step(0.05);
  assert.equal(s1.status, 'escaped');
  assert.equal(s2.status, 'escaped');
  assert.equal(s3.status, 'escaped');
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].winner, 'survivors');

  // AC-31 & V2-06: AI patrol on Abandoned Campus traverses ALL 3 FLOORS (1F -> 2F -> Skybridge -> 1F -> B1 -> 1F) without stalling
  const aiEngine = new GameEngine(
    [
      { id: 'solo', nickname: '独狼', role: 'survivor' },
      { id: 'ai_ghost', nickname: '巡校厉鬼（AI）', role: 'ghost', isAi: true },
    ],
    'warden',
    'standard',
    999,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );
  // Move solo survivor far into a safe corner so AI patrols unimpeded across full 3-floor loop
  const solo = aiEngine.players.get('solo')!;
  solo.x = -54;
  solo.y = 0;
  solo.z = 16;
  solo.hidingSpotId = 'ch_d1_warden_w';

  const ai = aiEngine.players.get('ai_ghost')!;
  let minY = ai.y;
  let maxY = ai.y;
  let returnedTo1FAfterB1 = false;
  let sawB1 = false;
  for (let i = 0; i < 2400; i++) {
    aiEngine.step(0.05);
    minY = Math.min(minY, ai.y);
    maxY = Math.max(maxY, ai.y);
    if (ai.y < -3.0) sawB1 = true;
    if (sawB1 && Math.abs(ai.y) < 0.2) returnedTo1FAfterB1 = true;
  }
  assert.ok(maxY > 3.2, `V2-06: Expected campus AI ghost to patrol 2F (+3.6m), maxY=${maxY.toFixed(2)}`);
  assert.ok(minY < -3.2, `V2-06: Expected campus AI ghost to patrol B1 (-3.6m), minY=${minY.toFixed(2)}`);
  assert.equal(returnedTo1FAfterB1, true, 'V2-06: Campus AI ghost must climb smoothly back from B1 to 1F without stalling');
});

test('AC-40 & AC-41: Strict 4.0 m/s walk / 6.0 m/s sprint, 0 stamina drain on walk, exhaustion lock eliminates twitching', () => {
  for (const mapId of ['classic_dorm', 'abandoned_campus'] as const) {
    const engine = new GameEngine(
      [
        { id: 's1', nickname: '小赵', role: 'survivor' },
        { id: 'g1', nickname: '主鬼', role: 'ghost' },
      ],
      'warden',
      'standard',
      777,
      { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
      mapId,
    );

    const s1 = engine.players.get('s1')!;
    const g1 = engine.players.get('g1')!;
    // Open unobstructed lane on each map
    if (mapId === 'abandoned_campus') {
      s1.x = -12;
      s1.y = 0;
      s1.z = 26;
      g1.x = -12;
      g1.y = 0;
      g1.z = 22;
    } else {
      s1.x = -10;
      s1.y = 0;
      s1.z = 0;
      g1.x = -10;
      g1.y = 3.6;
      g1.z = 0;
    }

    // 1) Normal walk (sprint=false) along +X for 3.0s (60 ticks, exact AC-40 criterion)
    const startX = s1.x;
    engine.applyInput('s1', {
      moveForward: 1,
      moveRight: 0,
      yaw: -Math.PI / 2,
      pitch: 0,
      sprint: false,
      crouch: false,
      interactHeld: false,
    });
    for (let i = 0; i < 60; i++) engine.step(0.05); // 3.0s
    const walkSpeed = (s1.x - startX) / 3.0;
    assert.ok(
      Math.abs(walkSpeed - 4.0) < 0.05,
      `AC-40 (${mapId}): Walk speed must be 4.0 m/s, got ${walkSpeed.toFixed(3)}`,
    );
    assert.equal(s1.stamina, 100, `AC-40 (${mapId}): Walking 3s must not drain stamina`);
    assert.equal(s1.sprinting, false);

    // 2) Sprint (sprint=true) for 1.0s
    const sprintStartX = s1.x;
    engine.applyInput('s1', {
      moveForward: 1,
      moveRight: 0,
      yaw: -Math.PI / 2,
      pitch: 0,
      sprint: true,
      crouch: false,
      interactHeld: false,
    });
    for (let i = 0; i < 20; i++) engine.step(0.05); // 1.0s
    const sprintSpeed = (s1.x - sprintStartX) / 1.0;
    assert.ok(
      Math.abs(sprintSpeed - 6.0) < 0.05,
      `AC-40 (${mapId}): Sprint speed must be 6.0 m/s, got ${sprintSpeed.toFixed(3)}`,
    );
    assert.ok(
      Math.abs(s1.stamina - 84) < 0.2,
      `AC-40 (${mapId}): Sprinting 1s must drain 16 stamina (100->84), got ${s1.stamina}`,
    );

    // 3) Ghost base speed (4.75 m/s)
    const gStartX = g1.x;
    engine.applyInput('g1', {
      moveForward: 1,
      moveRight: 0,
      yaw: -Math.PI / 2,
      pitch: 0,
      sprint: false,
      crouch: false,
      interactHeld: false,
    });
    for (let i = 0; i < 20; i++) engine.step(0.05); // 1.0s
    const ghostSpeed = (g1.x - gStartX) / 1.0;
    assert.ok(
      Math.abs(ghostSpeed - 4.75) < 0.08,
      `AC-40 (${mapId}): Ghost base speed must be 4.75 m/s, got ${ghostSpeed.toFixed(3)}`,
    );
  }

  // AC-41: Exhaustion lock eliminates 0<->2 stamina twitching while holding sprint continuously
  const exEngine = new GameEngine(
    [
      { id: 's1', nickname: '长跑王', role: 'survivor' },
      { id: 'g1', nickname: '主鬼', role: 'ghost' },
    ],
    'warden',
    'standard',
    778,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );
  const runner = exEngine.players.get('s1')!;
  const ghost = exEngine.players.get('g1')!;
  ghost.x = 50;
  ghost.z = -35;
  runner.x = -20;
  runner.y = 0;
  runner.z = 26;
  runner.stamina = 4; // 0.25s left to exhaust (4 / 16 = 0.25s = 5 ticks)

  exEngine.applyInput('s1', {
    moveForward: 1,
    moveRight: 0,
    yaw: -Math.PI / 2,
    pitch: 0,
    sprint: true,
    crouch: false,
    interactHeld: false,
  });

  // Step 5 ticks -> stamina hits 0 and enters staminaExhausted=true
  for (let i = 0; i < 5; i++) exEngine.step(0.05);
  assert.equal(runner.stamina, 0);
  assert.equal(runner.staminaExhausted, true, 'AC-41: Reaching 0 stamina must trigger exhaustion lock');

  // Verify snapshot exposes staminaExhausted=true to self
  const snapEx = exEngine.buildSnapshotForPlayer('s1');
  assert.equal(snapEx.players.find((p) => p.id === 's1')?.staminaExhausted, true);

  // Next 16 ticks (0.8s delay): stamina stays strictly 0, sprinting=false, speed strictly 4.0 m/s
  const delayStartX = runner.x;
  for (let i = 0; i < 16; i++) {
    exEngine.step(0.05);
    assert.equal(runner.stamina, 0, `AC-41: Stamina must stay 0 during 0.8s regen delay (tick ${i})`);
    assert.equal(runner.sprinting, false, `AC-41: Must not twitch-sprint during regen delay (tick ${i})`);
    assert.equal(runner.staminaExhausted, true);
  }
  const delayWalkSpeed = (runner.x - delayStartX) / 0.8;
  assert.ok(
    Math.abs(delayWalkSpeed - 4.0) < 0.05,
    `AC-41: Speed while exhausted must drop to 4.0 m/s, got ${delayWalkSpeed.toFixed(3)}`,
  );

  // Next 27 ticks (1.35s * 18/s = 24.3 < 25): monotonic regeneration, NEVER re-triggers sprint
  let prevStam = runner.stamina;
  const regenStartX = runner.x;
  for (let i = 0; i < 27; i++) {
    exEngine.step(0.05);
    assert.ok(runner.stamina > prevStam, `AC-41: Stamina must monotonically increase without twitching (${prevStam} -> ${runner.stamina})`);
    assert.equal(runner.sprinting, false, 'AC-41: Must remain locked at walk speed until stamina reaches 25');
    assert.equal(runner.staminaExhausted, true);
    prevStam = runner.stamina;
  }
  const regenWalkSpeed = (runner.x - regenStartX) / (27 * 0.05);
  assert.ok(
    Math.abs(regenWalkSpeed - 4.0) < 0.05,
    `AC-41: Speed during <25% recovery must remain 4.0 m/s, got ${regenWalkSpeed.toFixed(3)}`,
  );

  // 1 more tick reaches >= 25% -> exhaustion unlocks, subsequent tick resumes 6.0 m/s sprint
  exEngine.step(0.05);
  assert.equal(runner.staminaExhausted, false, 'AC-41: Reaching >=25 stamina must unlock exhaustion');
  const resumeStartX = runner.x;
  for (let i = 0; i < 10; i++) exEngine.step(0.05); // 0.5s
  const resumeSpeed = (runner.x - resumeStartX) / 0.5;
  assert.ok(
    Math.abs(resumeSpeed - 6.0) < 0.05,
    `AC-41: After unlock, sprint must resume at 6.0 m/s, got ${resumeSpeed.toFixed(3)}`,
  );

  // Energy drink clears exhaustion immediately
  runner.stamina = 0;
  runner.staminaExhausted = true;
  runner.staminaRegenDelay = 0.8;
  runner.inventory = ['energy_drink'];
  assert.equal(exEngine.handleUseItem('s1', 0), true);
  assert.equal(runner.stamina, 100);
  assert.equal(runner.staminaExhausted, false);
  assert.equal(runner.staminaRegenDelay, 0);

  // V2.2-01 Anti-Regression: During POWER_OUT, blackoutActive is false by default and turns true when Warden uses Skill 1 (still hiding ghostType from survivors)
  const snapBeforeBlackout = exEngine.buildSnapshotForPlayer('s1');
  assert.equal(snapBeforeBlackout.phase, 'POWER_OUT');
  assert.equal(snapBeforeBlackout.blackoutActive, false);
  ghost.skill1Cd = 0;
  assert.equal(exEngine.handleGhostSkill('g1', 1), true);
  const snapAfterBlackout = exEngine.buildSnapshotForPlayer('s1');
  assert.equal(snapAfterBlackout.blackoutActive, true, 'V2.2-01: Warden Skill 1 must set blackoutActive=true during POWER_OUT');
  assert.equal(
    snapAfterBlackout.players.find((p) => p.id === 'g1')?.ghostType,
    undefined,
    'V2.2-01 / WL-03: blackoutActive must never leak ghostType to survivors',
  );

  // V2.2-02 Anti-Regression: Campus AI Ghost has NO 1.12x hidden boost (speed <= 4.75 * 0.92 + 0.05 m/s)
  const aiPaceEngine = new GameEngine(
    [
      { id: 's1', nickname: '测速员', role: 'survivor' },
      { id: 'ai_g', nickname: '巡校鬼', role: 'ghost', isAi: true },
    ],
    'warden',
    'standard',
    779,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );
  const aiS = aiPaceEngine.players.get('s1')!;
  aiS.x = -54;
  aiS.z = 16;
  aiS.hidingSpotId = 'ch_d1_warden_w';
  const aiG = aiPaceEngine.players.get('ai_g')!;
  const ax0 = aiG.x;
  const az0 = aiG.z;
  for (let i = 0; i < 20; i++) aiPaceEngine.step(0.05); // 1.0s
  const aiDist = Math.hypot(aiG.x - ax0, aiG.z - az0);
  assert.ok(
    aiDist <= 4.75 * 0.92 + 0.08 && aiDist >= 3.5,
    `V2.2-02: Campus AI patrol speed must match unified 4.75*0.92=4.37 m/s (no 1.12x boost), got ${aiDist.toFixed(3)} m/s`,
  );
});

test('AC-61: Visual Semi-Blindbox reveals ghost 3D archetype only when close & undisguised/visible, while hiding ghostType', () => {
  // 1) Distant ghost (>34m) on abandoned_campus must NOT leak visualArchetype or ghostType
  const engine = new GameEngine(
    [
      { id: 's1', nickname: '阿明', role: 'survivor' },
      { id: 's2', nickname: '小红', role: 'survivor' },
      { id: 'g1', nickname: '伪人', role: 'ghost' },
    ],
    'mimic',
    'standard',
    909,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );

  const s1 = engine.players.get('s1')!;
  const g1 = engine.players.get('g1')!;

  // Far away (>34m): visualArchetype is undefined, ghostType is undefined
  s1.x = -20;
  s1.y = 0;
  s1.z = 26;
  g1.x = 35;
  g1.y = 0;
  g1.z = 26;
  const farSnap = engine.buildSnapshotForPlayer('s1');
  const farGhost = farSnap.players.find((p) => p.id === 'g1')!;
  assert.equal(farGhost.ghostType, undefined);
  assert.equal(farGhost.visualArchetype, undefined, 'Distant ghost (>34m) must not leak visualArchetype');

  // Close & undisguised (<=34m): visualArchetype is 'mimic', ghostType STILL undefined!
  g1.x = -8;
  g1.y = 0;
  g1.z = 26;
  const closeSnap = engine.buildSnapshotForPlayer('s1');
  const closeGhost = closeSnap.players.find((p) => p.id === 'g1')!;
  assert.equal(closeGhost.ghostType, undefined, 'WL-03: ghostType must remain hidden from survivors');
  assert.equal(closeGhost.visualArchetype, 'mimic', 'AC-61: Undisguised close ghost renders its true 3D model');

  // Close & disguised Mimic: visualArchetype MUST be 'survivor'
  g1.skill1Cd = 0;
  assert.equal(engine.handleGhostSkill('g1', 1), true);
  assert.ok(g1.disguiseAsPlayerId !== null);
  const disguisedSnap = engine.buildSnapshotForPlayer('s1');
  const disguisedGhost = disguisedSnap.players.find((p) => p.id === 'g1')!;
  assert.equal(disguisedGhost.ghostType, undefined);
  assert.equal(disguisedGhost.visualArchetype, 'survivor', 'AC-61: Disguised Mimic must appear as survivor');

  // Invisible Wraith close by: visualArchetype MUST be undefined
  const wraithEngine = new GameEngine(
    [
      { id: 's1', nickname: '阿明', role: 'survivor' },
      { id: 'g1', nickname: '水鬼', role: 'ghost' },
    ],
    'wraith',
    'standard',
    910,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );
  const ws1 = wraithEngine.players.get('s1')!;
  const wg1 = wraithEngine.players.get('g1')!;
  ws1.x = -10;
  ws1.z = 20;
  wg1.x = -5;
  wg1.z = 20;
  wg1.skill1Cd = 0;
  assert.equal(wraithEngine.handleGhostSkill('g1', 1), true);
  assert.equal(wg1.invisible, true);
  const invSnap = wraithEngine.buildSnapshotForPlayer('s1');
  const invGhost = invSnap.players.find((p) => p.id === 'g1')!;
  assert.equal(invGhost.ghostType, undefined);
  assert.equal(invGhost.visualArchetype, undefined, 'AC-61: Invisible Wraith must not leak visualArchetype');
});

test('AC-78 / AC-79 / AC-80 / AC-83: Pistol 10s stun/blind, wall LOS block, miss consumption, pickup hints, and 2x flashlight durability', () => {
  const hints: Array<{ playerId: string; itemName: string; description: string }> = [];
  const feedbacks: Array<{ playerId: string; hit: boolean }> = [];
  const engine = new GameEngine(
    [
      { id: 's1', nickname: '阿明', role: 'survivor' },
      { id: 's2', nickname: '小胖', role: 'survivor' },
      { id: 'g1', nickname: '伪人', role: 'ghost' },
    ],
    'mimic',
    'standard',
    920,
    {
      onToast: () => {},
      onJumpscare: () => {},
      onGameOver: () => {},
      onPickupHint: (playerId, itemName, description) => hints.push({ playerId, itemName, description }),
      onPistolFeedback: (playerId, hit) => feedbacks.push({ playerId, hit }),
    },
    'classic_dorm',
  );

  const s1 = engine.players.get('s1')!;
  const s2 = engine.players.get('s2')!;
  const g1 = engine.players.get('g1')!;

  // 1. AC-83: Flashlight durability is 2x original (0.8%/sec -> 10s drains 8.0%, 125s full runtime)
  s1.flashlightOn = true;
  s1.battery = 100;
  for (let i = 0; i < 200; i++) {
    engine.step(0.05);
  }
  assert.ok(Math.abs(s1.battery - 92.0) < 0.25, `Expected ~92.0% battery after 10s, got ${s1.battery}`);

  // 2. AC-80: Picking up both items AND objective pickups emits bottom purpose hint
  const itemPk = [...engine.pickups.values()].find((pk) => pk.kind === 'item')!;
  s1.x = itemPk.x;
  s1.y = itemPk.y;
  s1.z = itemPk.z;
  engine.handleInteractPress('s1');
  assert.equal(hints.length, 1);
  assert.equal(hints[0].playerId, 's1');
  assert.ok(hints[0].itemName.length > 0 && hints[0].description.length > 0);

  const fusePk = [...engine.pickups.values()].find((pk) => pk.kind === 'fuse')!;
  s1.x = fusePk.x;
  s1.y = fusePk.y;
  s1.z = fusePk.z;
  engine.handleInteractPress('s1');
  assert.equal(hints.length, 2);
  assert.equal(hints[1].itemName, '备用保险丝');

  const keyPk = engine.pickups.get('pickup_key')!;
  s1.x = keyPk.x;
  s1.y = keyPk.y;
  s1.z = keyPk.z;
  engine.handleInteractPress('s1');
  assert.equal(hints.length, 3);
  assert.equal(hints[2].itemName, '宿管大门钥匙');

  // 3. AC-79: Pistol hits disguised Mimic along open 1F corridor -> 10s stun + 10s blind + strips disguise
  s1.x = -6;
  s1.y = 0;
  s1.z = 0;
  g1.x = 6;
  g1.y = 0;
  g1.z = 0;
  g1.skill1Cd = 0;
  engine.handleGhostSkill('g1', 1); // Mimic disguises as survivor
  assert.ok(g1.disguiseAsPlayerId !== null);

  s1.inventory = ['pistol'];
  assert.equal(engine.handleFirePistol('s1', 0, -Math.PI / 2, 0), true);
  assert.equal(s1.inventory.length, 0);
  assert.equal(g1.stunnedTimer, 10.0);
  assert.equal(g1.disguiseAsPlayerId, null, 'Pistol hit strips Mimic disguise');
  assert.equal(engine.buildSnapshotForPlayer('g1').myBlindTimer, 10.0, 'WL-19: Ghost gets 10s white blind screen');
  assert.equal(feedbacks[feedbacks.length - 1]?.hit, true);

  // Ghost cannot move, attack, or use skills while stunned
  const gxBefore = g1.x;
  g1.input.moveForward = 1;
  g1.attackCd = 0;
  g1.skill2Cd = 0;
  assert.equal(engine.handleGhostAttack('g1'), false);
  assert.equal(engine.handleGhostSkill('g1', 2), false);
  engine.step(0.1);
  assert.equal(g1.x, gxBefore, 'Stunned ghost cannot move');
  g1.stunnedTimer = 0;

  // 4. AC-79: Pistol hits Minion -> 10s stun + blind
  s2.status = 'minion';
  s2.x = 4;
  s2.y = 0;
  s2.z = 0;
  g1.x = -18;
  g1.z = 0;
  s1.inventory = ['pistol'];
  assert.equal(engine.handleFirePistol('s1', 0, -Math.PI / 2, 0), true);
  assert.equal(s2.stunnedTimer, 10.0, 'Minion also gets 10s stun');
  assert.equal(engine.buildSnapshotForPlayer('s2').myBlindTimer, 10.0);

  // 5. AC-79: Shooting through closed wall does NOT hit, still consumes pistol & emits loud gunshot pulse
  s2.stunnedTimer = 0;
  engine.soundPulses = [];
  s1.x = -6;
  s1.z = 0; // central hallway
  g1.x = -6;
  g1.z = -7; // inside room behind north hallway wall (z = -2.0)
  s1.inventory = ['pistol'];
  assert.equal(engine.handleFirePistol('s1', 0, 0, 0), true); // yaw=0 faces -Z directly at wall
  assert.equal(s1.inventory.length, 0, 'Missed/blocked shot still consumes one-time pistol');
  assert.equal(g1.stunnedTimer, 0, 'Pistol cannot shoot through walls');
  assert.equal(feedbacks[feedbacks.length - 1]?.hit, false);
  assert.ok(
    engine.soundPulses.some((sp) => sp.kind === 'gunshot' && sp.visibleToGhost),
    'Missed/blocked shot still emits loud gunshot pulse visible to ghost',
  );

  // 6. AC-79 / V3.4-01: Closed door strictly blocks pistol shot
  const d102 = MAP_DATA.doors.find((d) => d.id === 'door_102')!;
  engine.doors.set('door_102', { id: 'door_102', state: 'closed', boltHp: 0 });
  s1.x = d102.x;
  s1.y = 0;
  s1.z = d102.z + 1.4;
  g1.x = d102.x;
  g1.y = 0;
  g1.z = d102.z - 2.0;
  s1.inventory = ['pistol'];
  assert.equal(engine.handleFirePistol('s1', 0, 0, 0), true);
  assert.equal(g1.stunnedTimer, 0, 'Closed door must block pistol shot');

  // 7. AC-79: Pistol hitting invisible Wraith breaks invisibility & applies 10s stun
  const wraithEngine = new GameEngine(
    [
      { id: 'ws1', nickname: '阿明', role: 'survivor' },
      { id: 'wg1', nickname: '水鬼', role: 'ghost' },
    ],
    'wraith',
    'standard',
    921,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'classic_dorm',
  );
  const ws1 = wraithEngine.players.get('ws1')!;
  const wg1 = wraithEngine.players.get('wg1')!;
  ws1.x = -5;
  ws1.y = 0;
  ws1.z = 0;
  wg1.x = 3;
  wg1.y = 0;
  wg1.z = 0;
  wg1.skill1Cd = 0;
  assert.equal(wraithEngine.handleGhostSkill('wg1', 1), true);
  assert.equal(wg1.invisible, true);
  ws1.inventory = ['pistol'];
  assert.equal(wraithEngine.handleFirePistol('ws1', 0, -Math.PI / 2, 0), true);
  assert.equal(wg1.stunnedTimer, 10.0, 'Pistol stuns invisible Wraith for 10s');
  assert.equal(wg1.invisible, false, 'Pistol hit breaks Wraith invisibility');
  assert.ok(wg1.postRevealDelay > 0);

  // 8. V3.4-01 Anti-Regression: Cross-level stair ray CANNOT shoot through solid 1F concrete floor slab
  const campusEngine = new GameEngine(
    [
      { id: 'cs1', nickname: '阿明', role: 'survivor' },
      { id: 'cg1', nickname: '宿管', role: 'ghost', isAi: true },
    ],
    'warden',
    'standard',
    922,
    { onToast: () => {}, onJumpscare: () => {}, onGameOver: () => {} },
    'abandoned_campus',
  );
  const cs1 = campusEngine.players.get('cs1')!;
  const cg1 = campusEngine.players.get('cg1')!;
  cs1.x = -3;
  cs1.y = -2.16;
  cs1.z = -38; // stair_teach_b1 midpoint
  cg1.x = 0;
  cg1.y = 0;
  cg1.z = -22; // 1F teaching lobby above concrete slab
  const dxSlab = cg1.x - cs1.x;
  const dySlab = cg1.y + 1.35 - (cs1.y + 1.55);
  const dzSlab = cg1.z - cs1.z;
  const yawSlab = Math.atan2(-dxSlab, -dzSlab);
  const pitchSlab = Math.atan2(dySlab, Math.hypot(dxSlab, dzSlab));
  cs1.inventory = ['pistol'];
  assert.equal(campusEngine.handleFirePistol('cs1', 0, yawSlab, pitchSlab), true);
  assert.equal(cg1.stunnedTimer, 0, 'V3.4-01: Pistol ray must be blocked by solid 1F floor slab');

  // 9. AC-79: AI patrolling ghost hit by pistol freezes completely for 10s (zero movement, zero catch)
  cs1.x = 0;
  cs1.y = 0;
  cs1.z = 26;
  cg1.x = 0;
  cg1.y = 0;
  cg1.z = 21;
  cs1.inventory = ['pistol'];
  assert.equal(campusEngine.handleFirePistol('cs1', 0, 0, 0), true);
  assert.equal(cg1.stunnedTimer, 10.0);
  // Place survivor right next to AI ghost and advance 5 seconds: AI ghost must stay frozen & not catch
  cs1.x = cg1.x;
  cs1.z = cg1.z + 1.0;
  const frozenX = cg1.x;
  const frozenZ = cg1.z;
  for (let i = 0; i < 100; i++) {
    campusEngine.step(0.05);
  }
  assert.equal(cg1.x, frozenX, 'AI ghost must not move while pistol-stunned');
  assert.equal(cg1.z, frozenZ, 'AI ghost must not move while pistol-stunned');
  assert.equal(cs1.status, 'alive', 'AI ghost must not catch adjacent survivor while pistol-stunned');
  assert.ok(cg1.stunnedTimer >= 4.9 && cg1.stunnedTimer <= 5.1);
});
