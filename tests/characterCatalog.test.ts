import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARACTER_ARCHETYPES,
  CHARACTER_CATALOG,
  CHARACTER_POSES,
  clampOrbitState,
  computeShowcaseRenderSize,
  createRemotePoseTracker,
  resolveMimicDisguisedState,
  stepRemoteCharacterPose,
} from '../shared/characterCatalog.js';

test('AC-47 / AC-52: Character catalog covers all 6 distinct archetypes with valid heights and features', () => {
  assert.deepEqual(CHARACTER_ARCHETYPES, ['warden', 'mimic', 'wraith', 'blind', 'survivor', 'minion']);
  assert.equal(CHARACTER_POSES.length, 4);

  const seenNames = new Set<string>();
  for (const id of CHARACTER_ARCHETYPES) {
    const entry = CHARACTER_CATALOG[id];
    assert.ok(entry, `Missing catalog entry for ${id}`);
    assert.equal(entry.id, id);
    assert.ok(entry.name.length >= 2);
    assert.ok(!seenNames.has(entry.name), `Duplicate name ${entry.name}`);
    seenNames.add(entry.name);
    assert.ok(entry.heightMeters >= 1.7 && entry.heightMeters <= 2.25, `Invalid height for ${id}`);
    assert.ok(entry.signatureFeatures.length >= 4, `Expected >=4 signature features for ${id}`);
    assert.ok(entry.defaultCameraDist >= 2.4 && entry.defaultCameraDist <= 4.5);
  }

  // Tall horror silhouettes tower clearly above the 1.72m survivor baseline, while grounded Wraith/Minion stay eerie human scale
  assert.ok(CHARACTER_CATALOG.warden.heightMeters > CHARACTER_CATALOG.survivor.heightMeters + 0.3);
  assert.ok(CHARACTER_CATALOG.mimic.heightMeters > CHARACTER_CATALOG.survivor.heightMeters + 0.25);
  assert.ok(CHARACTER_CATALOG.blind.heightMeters > CHARACTER_CATALOG.survivor.heightMeters + 0.18);
  assert.ok(CHARACTER_CATALOG.wraith.heightMeters >= 1.72 && CHARACTER_CATALOG.wraith.heightMeters <= 1.8);
  assert.equal(CHARACTER_CATALOG.minion.heightMeters, CHARACTER_CATALOG.survivor.heightMeters);
});

test('AC-50 / AC-52: Orbit camera clamp keeps polar angles safe and wraps azimuth', () => {
  const clampedHigh = clampOrbitState(Math.PI * 3.5, 99, 99);
  assert.ok(clampedHigh.azimuth >= -Math.PI && clampedHigh.azimuth <= Math.PI);
  assert.ok(clampedHigh.polar <= Math.PI * 0.48 + 1e-9);
  assert.equal(clampedHigh.distance, 8.5);

  const clampedLow = clampOrbitState(-Math.PI * 3.5, -5, 0.2);
  assert.ok(clampedLow.azimuth >= -Math.PI && clampedLow.azimuth <= Math.PI);
  assert.equal(clampedLow.polar, 0.28);
  assert.equal(clampedLow.distance, 1.6);
});

test('AC-50 / AC-52: PS1 crisp pixel fidelity renders significantly sharper than legacy 0.62x blur', () => {
  const mobileCrisp = computeShowcaseRenderSize(844, 390, 'crisp_ps1', 3);
  const mobileLegacy = computeShowcaseRenderSize(844, 390, 'legacy_blur', 3);

  assert.equal(mobileLegacy.pixelScale, 0.62);
  assert.equal(mobileLegacy.effectiveDpr, 1);
  assert.equal(mobileLegacy.width, 523);
  assert.equal(mobileLegacy.height, 241);

  assert.equal(mobileCrisp.pixelScale, 0.95);
  assert.equal(mobileCrisp.effectiveDpr, 1.5);
  assert.ok(mobileCrisp.width > mobileLegacy.width * 2, 'Crisp PS1 width should be >2x legacy on Retina phone');
  assert.ok(mobileCrisp.height > mobileLegacy.height * 2, 'Crisp PS1 height should be >2x legacy on Retina phone');

  // Desktop 1x DPR still improves sharply over 0.62x
  const deskCrisp = computeShowcaseRenderSize(936, 800, 'crisp_ps1', 1);
  const deskLegacy = computeShowcaseRenderSize(936, 800, 'legacy_blur', 1);
  assert.ok(deskCrisp.width > deskLegacy.width * 1.45);
});

test('AC-48 / AC-52 / F-V3.1-02: Mimic disguise <-> reveal morph boundaries work in manual, skill auto-cycle & non-mimic modes', () => {
  // Non-mimic archetypes must NEVER disguise regardless of override or pose
  for (const other of CHARACTER_ARCHETYPES.filter((a) => a !== 'mimic')) {
    assert.equal(resolveMimicDisguisedState(other, 'skill', 4.0, 'disguise'), false);
    assert.equal(resolveMimicDisguisedState(other, 'idle', 4.0, 'auto'), false);
  }

  // Manual override takes strict precedence even during 'skill' pose
  assert.equal(resolveMimicDisguisedState('mimic', 'skill', 0.5, 'disguise'), true);
  assert.equal(resolveMimicDisguisedState('mimic', 'skill', 3.5, 'reveal'), false);
  assert.equal(resolveMimicDisguisedState('mimic', 'walk', 0, 'disguise'), true);
  assert.equal(resolveMimicDisguisedState('mimic', 'chase', 0, 'reveal'), false);

  // Auto mode shows reveal form in idle/walk/chase
  assert.equal(resolveMimicDisguisedState('mimic', 'idle', 3.5, 'auto'), false);
  assert.equal(resolveMimicDisguisedState('mimic', 'walk', 3.5, 'auto'), false);
  assert.equal(resolveMimicDisguisedState('mimic', 'chase', 3.5, 'auto'), false);

  // Auto mode in 'skill' pose cycles across sin(t * 1.35) < -0.15 boundary
  // At t = 0.5 -> sin(0.675) > 0 => revealed (false)
  assert.equal(resolveMimicDisguisedState('mimic', 'skill', 0.5, 'auto'), false);
  // At t = 3.5 -> sin(4.725) ~= -1.0 < -0.15 => disguised (true)
  assert.equal(resolveMimicDisguisedState('mimic', 'skill', 3.5, 'auto'), true);
});

test('AC-62 / V3.2-02: stepRemoteCharacterPose eliminates 60Hz/20Hz velocity spikes and pose flickering', () => {
  // Simulate 60Hz render loop receiving 20Hz (every 3 frames) position updates for a 4.0 m/s walking survivor
  const walkTracker = createRemotePoseTracker();
  let x = 0;
  const posesWalk: string[] = [];
  for (let frame = 0; frame < 60; frame++) {
    const t = frame / 60;
    if (frame > 0 && frame % 3 === 0) {
      x += 4.0 * 0.05; // 20Hz snapshot step = 0.20m
    }
    const res = stepRemoteCharacterPose(walkTracker, x, 0, false, t);
    if (frame >= 6) posesWalk.push(res.pose);
  }
  assert.ok(
    posesWalk.every((p) => p === 'walk'),
    `4.0 m/s walker at 60Hz/20Hz must remain stably in 'walk', got: ${[...new Set(posesWalk)].join(',')}`,
  );

  // Simulate 60Hz render + 20Hz updates for 4.37 m/s AI patrolling ghost -> must stay stably in 'walk' (zero 20Hz flicker!)
  const patrolTracker = createRemotePoseTracker();
  let px = 0;
  const posesPatrol: string[] = [];
  for (let frame = 0; frame < 60; frame++) {
    const t = frame / 60;
    if (frame > 0 && frame % 3 === 0) {
      px += 4.37 * 0.05;
    }
    const res = stepRemoteCharacterPose(patrolTracker, px, 0, false, t);
    if (frame >= 6) posesPatrol.push(res.pose);
  }
  assert.ok(
    posesPatrol.every((p) => p === 'walk'),
    `4.37 m/s AI patrol at 60Hz/20Hz must remain stably in 'walk', got: ${[...new Set(posesPatrol)].join(',')}`,
  );

  // Simulate 6.0 m/s sprinting survivor -> smoothly enters and holds 'chase', then decays back to 'idle' when stopped
  const sprintTracker = createRemotePoseTracker();
  let sx = 0;
  let lastPose = 'idle';
  for (let frame = 0; frame < 30; frame++) {
    const t = frame / 60;
    if (frame > 0 && frame % 3 === 0) sx += 6.0 * 0.05;
    lastPose = stepRemoteCharacterPose(sprintTracker, sx, 0, true, t).pose;
  }
  assert.equal(lastPose, 'chase');

  // Stop moving for 0.6s -> must cleanly decay back to 'idle'
  for (let frame = 30; frame < 70; frame++) {
    lastPose = stepRemoteCharacterPose(sprintTracker, sx, 0, false, frame / 60).pose;
  }
  assert.equal(lastPose, 'idle');
});
