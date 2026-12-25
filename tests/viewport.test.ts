import assert from 'node:assert/strict';
import test from 'node:test';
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
