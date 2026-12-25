import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TOUCH_SETTINGS,
  TOUCH_CONTROL_METAS,
  clampTouchSettings,
  evaluateJoystickInput,
} from '../shared/touchLayout.js';
import { computeLandscapeLayout, mapTouchDeltaToViewport } from '../shared/viewport.js';

test('AC-35 / AC-36: computeLandscapeLayout enforces landscape on portrait mobile in match/summary only', () => {
  // Portrait phone (390x844) in match -> force rotated to 844x390 landscape
  const portraitMatch = computeLandscapeLayout(390, 844, true, true, true);
  assert.equal(portraitMatch.rotated, true);
  assert.equal(portraitMatch.isMobileLike, true);
  assert.equal(portraitMatch.logicalWidth, 844);
  assert.equal(portraitMatch.logicalHeight, 390);
  assert.ok(
    Math.abs(portraitMatch.logicalWidth / portraitMatch.logicalHeight - 844 / 390) < 0.01,
    'Logical landscape aspect ratio must match 844/390',
  );

  // Portrait phone (390x844) in lobby (enforce=false, WL-12) -> stay natural portrait for soft keyboard
  const portraitLobby = computeLandscapeLayout(390, 844, false, true, true);
  assert.equal(portraitLobby.rotated, false);
  assert.equal(portraitLobby.logicalWidth, 390);
  assert.equal(portraitLobby.logicalHeight, 844);

  // Native landscape phone (844x390) in match -> no double rotation!
  const nativeLandscape = computeLandscapeLayout(844, 390, true, true, true);
  assert.equal(nativeLandscape.rotated, false);
  assert.equal(nativeLandscape.isMobileLike, true);
  assert.equal(nativeLandscape.logicalWidth, 844);
  assert.equal(nativeLandscape.logicalHeight, 390);

  // Desktop wide viewport (1280x800) in match -> no rotation
  const desktop = computeLandscapeLayout(1280, 800, true, false, false);
  assert.equal(desktop.rotated, false);
  assert.equal(desktop.isMobileLike, false);
  assert.equal(desktop.logicalWidth, 1280);
  assert.equal(desktop.logicalHeight, 800);

  // Portrait touch tablet (768x1024) in match -> force landscape 1024x768
  const tabletPortrait = computeLandscapeLayout(768, 1024, true, true, true);
  assert.equal(tabletPortrait.rotated, true);
  assert.equal(tabletPortrait.logicalWidth, 1024);
  assert.equal(tabletPortrait.logicalHeight, 768);
});

test('AC-36: mapTouchDeltaToViewport accurately inverts 90deg clockwise CSS rotation', () => {
  // Unrotated identity mapping
  assert.deepEqual(mapTouchDeltaToViewport(12, -7, false), { dx: 12, dy: -7 });

  // Rotated 90deg CW (user holds phone CCW with notch on left, charging port on right):
  // 1) Drag finger visually RIGHT (towards charging port = physical screen +Y) -> local +X
  const visualRight = mapTouchDeltaToViewport(0, 20, true);
  assert.equal(visualRight.dx, 20);
  assert.equal(visualRight.dy, 0);

  // 2) Drag finger visually LEFT (towards notch = physical screen -Y) -> local -X
  const visualLeft = mapTouchDeltaToViewport(0, -18, true);
  assert.equal(visualLeft.dx, -18);
  assert.equal(visualLeft.dy, 0);

  // 3) Drag finger visually UP (push joystick forward / look up = physical screen +X) -> local -Y
  const visualUp = mapTouchDeltaToViewport(15, 0, true);
  assert.equal(visualUp.dx, 0);
  assert.equal(visualUp.dy, -15);

  // 4) Drag finger visually DOWN (pull joystick back / look down = physical screen -X) -> local +Y
  const visualDown = mapTouchDeltaToViewport(-25, 0, true);
  assert.equal(visualDown.dx, 0);
  assert.equal(visualDown.dy, 25);

  // 5) Diagonal vector preserves magnitude & orthogonality
  const diag = mapTouchDeltaToViewport(6, 8, true);
  assert.equal(diag.dx, 8);
  assert.equal(diag.dy, -6);
  assert.equal(Math.hypot(diag.dx, diag.dy), Math.hypot(6, 8));
});

test('AC-42: Joystick 1.2R sprint threshold & custom touch layout bounds + default zero overlap', () => {
  const R = 46; // 92px wheel -> radius 46px
  for (const ratio of [0.5, 1.0, 1.19, 1.2]) {
    const r = evaluateJoystickInput(0, -R * ratio, R, 1.2);
    assert.equal(r.sprint, false, `dist=${ratio}R must NOT trigger sprint`);
  }
  for (const ratio of [1.21, 1.5]) {
    const r = evaluateJoystickInput(0, -R * ratio, R, 1.2);
    assert.equal(r.sprint, true, `dist=${ratio}R MUST trigger sprint`);
    assert.ok(Math.abs(r.knobY) <= R * 1.35 + 0.01, 'Visual knob offset must cap at 1.35R');
  }

  // Clamping out-of-range settings + V3.2 AC-66 brightness & graphics quality migration/clamping
  const clamped = clampTouchSettings({
    lookSensitivity: 9.9,
    brightnessOffset: 2.5,
    graphicsQuality: 'invalid_mode',
    controls: {
      joystick: { xPct: -50, yPct: 200, scale: 5, opacity: 0.05 },
    },
  });
  assert.equal(clamped.lookSensitivity, 2.0);
  assert.equal(clamped.brightnessOffset, 0.4);
  assert.equal(clamped.graphicsQuality, 'crisp_ps1');
  assert.equal(clamped.controls.joystick.xPct, 6);
  assert.equal(clamped.controls.joystick.yPct, 92);
  assert.equal(clamped.controls.joystick.scale, 1.6);
  assert.equal(clamped.controls.joystick.opacity, 0.35);

  const lowBright = clampTouchSettings({ brightnessOffset: -1.5, graphicsQuality: 'classic_retro' });
  assert.equal(lowBright.brightnessOffset, -0.25);
  assert.equal(lowBright.graphicsQuality, 'classic_retro');

  // Legacy v1/v2 saved settings migrate cleanly to v3 defaults (including minimap layout)
  const legacyMigrated = clampTouchSettings({ version: 2, lookSensitivity: 1.25 });
  assert.equal(legacyMigrated.brightnessOffset, 0);
  assert.equal(legacyMigrated.graphicsQuality, 'crisp_ps1');
  assert.equal(legacyMigrated.lookSensitivity, 1.25);
  assert.deepEqual(legacyMigrated.controls.minimap, DEFAULT_TOUCH_SETTINGS.controls.minimap);

  // Verify default layout on 844x390 landscape has zero pairwise overlap within each role
  const W = 844;
  const H = 390;
  for (const role of ['survivor', 'ghost'] as const) {
    const metas = TOUCH_CONTROL_METAS.filter((m) => m.roleScope === 'both' || m.roleScope === role);
    const rects = metas.map((m) => {
      const cfg = DEFAULT_TOUCH_SETTINGS.controls[m.id];
      const cx = (cfg.xPct / 100) * W;
      const cy = (cfg.yPct / 100) * H;
      const hw = (m.baseWidth * cfg.scale) / 2;
      const hh = (m.baseHeight * cfg.scale) / 2;
      return { id: m.id, left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
    });
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i];
      assert.ok(a.left >= 0 && a.right <= W && a.top >= 0 && a.bottom <= H, `${role}:${a.id} must stay inside 844x390`);
      for (let j = i + 1; j < rects.length; j++) {
        const b = rects[j];
        const overlap = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        assert.equal(overlap, false, `${role}: default controls ${a.id} and ${b.id} must not overlap`);
      }
    }
  }

  // V3.4 (AC-78): v3 saved settings migrate smoothly to v4 with tc-fire fire button populated
  const migrated = clampTouchSettings({
    version: 3,
    lookSensitivity: 1.2,
    controls: {
      joystick: { xPct: 14, yPct: 72, scale: 1.1, opacity: 0.9 },
    },
  });
  assert.equal(migrated.version, 4);
  assert.equal(migrated.controls.joystick.xPct, 14);
  assert.equal(migrated.controls['tc-fire'].xPct, 65);
  assert.equal(migrated.controls['tc-fire'].yPct, 71);
});
