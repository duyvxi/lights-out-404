import * as THREE from 'three';
import {
  createRemotePoseTracker,
  stepRemoteCharacterPose,
  type CharacterArchetype,
  type RemotePoseTracker,
} from '../../shared/characterCatalog.js';
import type { PublicPlayerSnapshot } from '../../shared/protocol.js';
import {
  createDetailedCharacterRig,
  updateDetailedCharacterRig,
  type DetailedCharacterRig,
} from './characterModels.js';
import type { CharacterTexturePack } from './characterTextures.js';

export interface CharacterVisual {
  group: THREE.Group;
  rig: DetailedCharacterRig;
  archetype: CharacterArchetype;
  poseTracker: RemotePoseTracker;
  lastRenderSec: number;
  dispose: () => void;
}

export function createCharacterVisual(
  initialArchetype: CharacterArchetype,
  texPack: CharacterTexturePack,
): CharacterVisual {
  const group = new THREE.Group();
  const rig = createDetailedCharacterRig(initialArchetype, texPack);
  // Showcase models face +Z; in-game forward (yaw = 0) faces -Z!
  rig.root.rotation.y = Math.PI;
  group.add(rig.root);

  const vis: CharacterVisual = {
    group,
    rig,
    archetype: initialArchetype,
    poseTracker: createRemotePoseTracker(),
    lastRenderSec: 0,
    dispose: () => {
      vis.rig.dispose();
    },
  };
  return vis;
}

export function updateCharacterVisual(
  vis: CharacterVisual,
  snap: PublicPlayerSnapshot,
  timeSec: number,
  isSelf: boolean,
  texPack: CharacterTexturePack,
): void {
  if (isSelf || snap.status === 'escaped' || snap.hidingSpotId || snap.invisible) {
    vis.group.visible = false;
    vis.poseTracker.initialized = false;
    return;
  }

  // AC-61 Visual Semi-Blindbox:
  // Survivors only receive visualArchetype for an undisguised ghost within sight range;
  // distant ghosts without visualArchetype stay hidden in mist instead of leaking/swapping generic boxes.
  const targetArchetype: CharacterArchetype | null =
    snap.visualArchetype ??
    (snap.role === 'survivor' ? (snap.status === 'minion' ? 'minion' : 'survivor') : null);

  if (!targetArchetype) {
    vis.group.visible = false;
    vis.poseTracker.initialized = false;
    return;
  }

  // Dynamically swap rig on Mimic disguise <-> reveal or Survivor -> Minion conversion
  if (vis.archetype !== targetArchetype) {
    vis.group.remove(vis.rig.root);
    vis.rig.dispose();
    vis.rig = createDetailedCharacterRig(targetArchetype, texPack);
    vis.rig.root.rotation.y = Math.PI;
    vis.group.add(vis.rig.root);
    vis.archetype = targetArchetype;
  }

  vis.group.visible = true;

  // V3.2-02: True snapshot-rate speed & hysteresis pose evaluation (zero 60Hz/20Hz twitching!)
  const { pose, teleported } = stepRemoteCharacterPose(
    vis.poseTracker,
    snap.x,
    snap.z,
    snap.sprinting,
    timeSec,
  );

  const frameDt = vis.lastRenderSec > 0 ? Math.max(0.004, Math.min(0.1, timeSec - vis.lastRenderSec)) : 0.016;
  vis.lastRenderSec = timeSec;

  if (teleported) {
    vis.group.position.set(snap.x, snap.y, snap.z);
  } else {
    const lerpAlpha = Math.min(1, frameDt * 16);
    vis.group.position.x += (snap.x - vis.group.position.x) * lerpAlpha;
    vis.group.position.y += (snap.y - vis.group.position.y) * lerpAlpha;
    vis.group.position.z += (snap.z - vis.group.position.z) * lerpAlpha;
  }
  vis.group.rotation.y = snap.yaw;

  // P2-02 / WL-15: Warden keeps his dim realistic pale old flashlight illuminated during patrol
  const effectiveFlashlight = vis.archetype === 'warden' ? true : snap.flashlightOn;
  updateDetailedCharacterRig(vis.rig, pose, timeSec, {
    mimicOverride: 'reveal',
    flashlightOn: effectiveFlashlight,
  });

  // Crouch compression for crouching survivors
  vis.rig.root.scale.y = snap.crouching ? 0.72 : 1.0;
}
