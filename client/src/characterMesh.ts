import * as THREE from 'three';
import type { PublicPlayerSnapshot } from '../../shared/protocol.js';

export interface CharacterVisual {
  group: THREE.Group;
  flashlight: THREE.SpotLight;
  flashlightTarget: THREE.Object3D;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  eyeLeft: THREE.Mesh;
  eyeRight: THREE.Mesh;
  lanternLight: THREE.PointLight;
  modeKey: string;
}

export function createCharacterVisual(): CharacterVisual {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x3b4d5e });
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.02, 0.34), bodyMat);
  bodyMesh.position.y = 0.82;
  group.add(bodyMesh);

  const legGeo = new THREE.BoxGeometry(0.2, 0.56, 0.22);
  const legMat = new THREE.MeshLambertMaterial({ color: 0x1e2228 });
  const leftLeg = new THREE.Mesh(legGeo, legMat);
  leftLeg.position.set(-0.14, 0.28, 0);
  const rightLeg = new THREE.Mesh(legGeo, legMat);
  rightLeg.position.set(0.14, 0.28, 0);
  group.add(leftLeg, rightLeg);

  const headMat = new THREE.MeshLambertMaterial({ color: 0xd6bfa6 });
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.36), headMat);
  headMesh.position.y = 1.54;
  group.add(headMesh);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff1f2d });
  const eyeGeo = new THREE.BoxGeometry(0.06, 0.05, 0.04);
  const eyeLeft = new THREE.Mesh(eyeGeo, eyeMat);
  eyeLeft.position.set(-0.08, 1.58, -0.19);
  const eyeRight = new THREE.Mesh(eyeGeo, eyeMat);
  eyeRight.position.set(0.08, 1.58, -0.19);
  eyeLeft.visible = false;
  eyeRight.visible = false;
  group.add(eyeLeft, eyeRight);

  const flashlight = new THREE.SpotLight(0xfff1cc, 4.5, 13, Math.PI / 5.5, 0.55, 1.4);
  flashlight.position.set(0.18, 1.25, -0.2);
  const flashlightTarget = new THREE.Object3D();
  flashlightTarget.position.set(0.18, 1.1, -6);
  group.add(flashlight, flashlightTarget);
  flashlight.target = flashlightTarget;

  const lanternLight = new THREE.PointLight(0xff2222, 0, 7.5);
  lanternLight.position.set(0, 1.35, -0.3);
  group.add(lanternLight);

  return {
    group,
    flashlight,
    flashlightTarget,
    bodyMesh,
    headMesh,
    eyeLeft,
    eyeRight,
    lanternLight,
    modeKey: 'survivor',
  };
}

export function updateCharacterVisual(
  vis: CharacterVisual,
  snap: PublicPlayerSnapshot,
  timeSec: number,
  isSelf: boolean,
): void {
  if (isSelf || snap.status === 'escaped' || snap.hidingSpotId) {
    vis.group.visible = false;
    return;
  }

  // Invisible wraith is hidden from survivors
  if (snap.invisible) {
    vis.group.visible = false;
    return;
  }

  vis.group.visible = true;
  const bob = snap.sprinting ? Math.sin(timeSec * 14) * 0.06 : Math.sin(timeSec * 6) * 0.02;
  vis.group.position.set(snap.x, snap.y + bob, snap.z);
  vis.group.rotation.y = snap.yaw;

  const visualMode =
    snap.role === 'ghost'
      ? snap.disguiseAsPlayerId
        ? 'disguised_survivor'
        : 'ghost'
      : snap.status === 'minion'
        ? 'minion'
        : 'survivor';

  if (vis.modeKey !== visualMode) {
    vis.modeKey = visualMode;
    const bodyMat = vis.bodyMesh.material as THREE.MeshLambertMaterial;
    const headMat = vis.headMesh.material as THREE.MeshLambertMaterial;
    const eyeMat = vis.eyeLeft.material as THREE.MeshBasicMaterial;

    if (visualMode === 'ghost') {
      vis.group.scale.set(1.12, 1.18, 1.12);
      bodyMat.color.setHex(0x161216);
      headMat.color.setHex(0xd4cfc8);
      eyeMat.color.setHex(0xff1e2d);
      vis.eyeLeft.visible = true;
      vis.eyeRight.visible = true;
      vis.lanternLight.intensity = 2.6;
    } else if (visualMode === 'minion') {
      vis.group.scale.set(0.98, 1.0, 0.98);
      bodyMat.color.setHex(0x2b242c);
      headMat.color.setHex(0xc8d0d6);
      eyeMat.color.setHex(0xff7782);
      vis.eyeLeft.visible = true;
      vis.eyeRight.visible = true;
      vis.lanternLight.intensity = 0.9;
    } else {
      vis.group.scale.set(1, 1, 1);
      bodyMat.color.setHex(0x3a4f62);
      headMat.color.setHex(0xd6bfa6);
      vis.eyeLeft.visible = false;
      vis.eyeRight.visible = false;
      vis.lanternLight.intensity = 0;
    }
  }

  // Crouch visual scaling
  vis.bodyMesh.scale.y = snap.crouching ? 0.68 : 1;
  vis.headMesh.position.y = snap.crouching ? 1.18 : 1.54;
  vis.flashlight.visible = snap.flashlightOn && (visualMode === 'survivor' || visualMode === 'disguised_survivor');
}
