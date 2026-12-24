import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BATTERY_MAX,
  BATTERY_RESTORE_AMOUNT,
  DOOR_BOLT_HP,
  FINAL_GATE_DURATION,
  FLASH_BLIND_GHOST_DURATION,
  FLASH_STUN_MINION_DURATION,
  FUSE_REPAIR_DURATION,
  GHOST_DEFS,
  MAX_INVENTORY_SLOTS,
  MINION_MARK_DURATION,
  MINION_SLOW_DURATION,
  RESCUE_DURATION,
  TRAPPED_BLEED_DURATION,
  type GhostType,
} from '../shared/constants.js';
import { MAP_DATA } from '../shared/mapData.js';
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

  // 3) Alarm clock
  s1.inventory = ['alarm_clock'];
  assert.equal(engine.handleUseItem('s1', 0), true);
  assert.equal(engine.thrownAlarms.length, 1);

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
