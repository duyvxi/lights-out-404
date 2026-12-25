import * as THREE from 'three';
import {
  resolveMimicDisguisedState,
  type CharacterArchetype,
  type CharacterPose,
  type MimicMorphOverride,
} from '../../shared/characterCatalog.js';
import type { CharacterTexturePack } from './characterTextures.js';

interface HumanoidLimbRig {
  bodyPivot: THREE.Group;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  survivorFlashlightSpot?: THREE.SpotLight;
  survivorFlashlightBeam?: THREE.Mesh;
  minionMistShards?: THREE.Object3D[];
}

export interface DetailedCharacterRig {
  archetype: CharacterArchetype;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot?: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  // Archetype-specific animated extras
  wardenKeyChain?: THREE.Group;
  wardenSparks?: THREE.Group;
  wardenLanternLight?: THREE.PointLight;
  mimicDisguiseGroup?: THREE.Group;
  mimicDisguiseRig?: HumanoidLimbRig;
  mimicRevealGroup?: THREE.Group;
  mimicClaws?: THREE.Object3D[];
  wraithShards?: THREE.Object3D[];
  wraithHairPanels?: THREE.Object3D[];
  wraithGownMaterials?: THREE.MeshStandardMaterial[];
  wraithAuraLight?: THREE.PointLight;
  blindEarLeft?: THREE.Group;
  blindEarRight?: THREE.Group;
  blindSonarRing?: THREE.Mesh;
  survivorFlashlightSpot?: THREE.SpotLight;
  survivorFlashlightBeam?: THREE.Mesh;
  minionMistShards?: THREE.Object3D[];
  meshCount: number;
  dispose: () => void;
}

export interface CharacterAnimationOptions {
  mimicOverride?: MimicMorphOverride;
  mimicDisguised?: boolean;
  flashlightOn?: boolean;
}

function makeStandard(
  params: THREE.MeshStandardMaterialParameters,
  createdMaterials: THREE.Material[],
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.86,
    metalness: 0.08,
    ...params,
  });
  createdMaterials.push(m);
  return m;
}

function makeBasic(
  params: THREE.MeshBasicMaterialParameters,
  createdMaterials: THREE.Material[],
): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial(params);
  createdMaterials.push(m);
  return m;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  createdGeos: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  createdGeos.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  seg: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  createdGeos: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
  createdGeos.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function createFaceMaterialArray(
  faceMat: THREE.Material,
  sideMat: THREE.Material,
): THREE.Material[] {
  // BoxGeometry face order: +X, -X, +Y, -Y, +Z (front facing +Z in showcase), -Z
  return [sideMat, sideMat, sideMat, sideMat, faceMat, sideMat];
}

function countMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) n++;
  });
  return n;
}

function buildSurvivorBody(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
  isCorruptedMinion: boolean,
): {
  bodyPivot: THREE.Group;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  survivorFlashlightSpot?: THREE.SpotLight;
  survivorFlashlightBeam?: THREE.Mesh;
  minionMistShards?: THREE.Object3D[];
} {
  const bodyPivot = new THREE.Group();
  const jacketMat = makeStandard(
    { map: isCorruptedMinion ? tex.minionJacket : tex.survivorJacket, roughness: 0.88 },
    createdMats,
  );
  const darkFabricMat = makeStandard(
    { color: isCorruptedMinion ? 0x1e1824 : 0x203744, roughness: 0.9 },
    createdMats,
  );
  const jeansMat = makeStandard(
    { map: tex.survivorJeans, color: isCorruptedMinion ? 0x554c5d : 0xffffff, roughness: 0.92 },
    createdMats,
  );
  const skinMat = makeStandard(
    { color: isCorruptedMinion ? 0x9aa4ac : 0xd6b599, roughness: 0.8 },
    createdMats,
  );
  const faceFrontMat = makeStandard(
    { map: isCorruptedMinion ? tex.minionFace : tex.survivorFace, roughness: 0.78 },
    createdMats,
  );
  const hairMat = makeStandard({ color: isCorruptedMinion ? 0x141218 : 0x1f1916, roughness: 0.92 }, createdMats);
  const shoeMat = makeStandard({ color: 0x1b1e24, roughness: 0.88 }, createdMats);
  const soleMat = makeStandard({ color: isCorruptedMinion ? 0x5c5860 : 0xc8c8c0, roughness: 0.9 }, createdMats);
  const packMat = makeStandard({ color: isCorruptedMinion ? 0x1b141d : 0x35393e, roughness: 0.9 }, createdMats);
  const metalMat = makeStandard({ map: tex.rustMetal, roughness: 0.45, metalness: 0.65 }, createdMats);

  // Pelvis / hips at y = 0.86
  addBox(bodyPivot, 0.36, 0.16, 0.22, jeansMat, 0, 0.86, 0, createdGeos);

  // Legs
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, 0.82, 0);
  bodyPivot.add(leftLegPivot);
  addBox(leftLegPivot, 0.14, 0.4, 0.16, jeansMat, 0, -0.2, 0, createdGeos);
  const leftShinPivot = new THREE.Group();
  leftShinPivot.position.set(0, -0.4, 0);
  leftLegPivot.add(leftShinPivot);
  addBox(leftShinPivot, 0.125, 0.36, 0.145, jeansMat, 0, -0.18, 0, createdGeos);
  addBox(leftShinPivot, 0.135, 0.08, 0.23, shoeMat, 0, -0.38, 0.04, createdGeos);
  addBox(leftShinPivot, 0.14, 0.025, 0.24, soleMat, 0, -0.415, 0.04, createdGeos);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, 0.82, 0);
  bodyPivot.add(rightLegPivot);
  addBox(rightLegPivot, 0.14, 0.4, 0.16, jeansMat, 0, -0.2, 0, createdGeos);
  const rightShinPivot = new THREE.Group();
  rightShinPivot.position.set(0, -0.4, 0);
  rightLegPivot.add(rightShinPivot);
  addBox(rightShinPivot, 0.125, 0.36, 0.145, jeansMat, 0, -0.18, 0, createdGeos);
  addBox(rightShinPivot, 0.135, 0.08, 0.23, shoeMat, 0, -0.38, 0.04, createdGeos);
  addBox(rightShinPivot, 0.14, 0.025, 0.24, soleMat, 0, -0.415, 0.04, createdGeos);

  // Torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.92, 0);
  bodyPivot.add(torsoPivot);
  addBox(torsoPivot, 0.42, 0.5, 0.24, jacketMat, 0, 0.25, 0, createdGeos);
  // Collar & folded hood on upper back
  addBox(torsoPivot, 0.24, 0.08, 0.24, darkFabricMat, 0, 0.51, -0.01, createdGeos);
  addBox(torsoPivot, 0.28, 0.13, 0.14, darkFabricMat, 0, 0.46, -0.14, createdGeos);

  // Dorm backpack on back (survivor) or torn straps/rot tendrils (minion)
  addBox(torsoPivot, 0.3, 0.36, 0.15, packMat, 0, 0.26, -0.18, createdGeos);
  addBox(torsoPivot, 0.24, 0.16, 0.06, darkFabricMat, 0, 0.18, -0.27, createdGeos);
  addBox(torsoPivot, 0.045, 0.38, 0.04, packMat, -0.13, 0.29, 0.13, createdGeos);
  addBox(torsoPivot, 0.045, 0.38, 0.04, packMat, 0.13, 0.29, 0.13, createdGeos);

  // Neck + Head
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.52, 0);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.06, 0.07, 0.1, 8, skinMat, 0, 0.04, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.1, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, skinMat);
  addBox(headPivot, 0.24, 0.26, 0.24, headMats, 0, 0.13, 0, createdGeos);

  // Layered retro hair crown + sideburns + fringe + back
  addBox(headPivot, 0.265, 0.09, 0.265, hairMat, 0, 0.245, -0.005, createdGeos);
  addBox(headPivot, 0.26, 0.18, 0.06, hairMat, 0, 0.16, -0.11, createdGeos);
  addBox(headPivot, 0.045, 0.13, 0.2, hairMat, -0.12, 0.18, -0.02, createdGeos);
  addBox(headPivot, 0.045, 0.13, 0.2, hairMat, 0.12, 0.18, -0.02, createdGeos);
  addBox(headPivot, 0.23, 0.055, 0.05, hairMat, -0.01, 0.22, 0.125, createdGeos);

  // Glowing corrupted eyes & shadow shards if minion
  let minionMistShards: THREE.Object3D[] | undefined;
  if (isCorruptedMinion) {
    const eyeGlow = makeBasic({ color: 0xff5a6e }, createdMats);
    addBox(headPivot, 0.036, 0.022, 0.02, eyeGlow, -0.052, 0.145, 0.122, createdGeos);
    addBox(headPivot, 0.036, 0.022, 0.02, eyeGlow, 0.052, 0.145, 0.122, createdGeos);
    const mistMat = makeBasic(
      { color: 0x260c18, transparent: true, opacity: 0.65, side: THREE.DoubleSide },
      createdMats,
    );
    minionMistShards = [];
    for (let i = 0; i < 4; i++) {
      const shard = addBox(torsoPivot, 0.08, 0.16, 0.02, mistMat, 0, 0.35, 0, createdGeos);
      minionMistShards.push(shard);
    }
  }

  // Left Arm
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.26, 0.44, 0);
  torsoPivot.add(leftArmPivot);
  addBox(leftArmPivot, 0.12, 0.28, 0.13, jacketMat, 0, -0.12, 0, createdGeos);
  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.26, 0);
  leftArmPivot.add(leftForearmPivot);
  addBox(leftForearmPivot, 0.105, 0.26, 0.11, darkFabricMat, 0, -0.12, 0, createdGeos);
  addBox(leftForearmPivot, 0.085, 0.1, 0.085, skinMat, 0, -0.28, 0.01, createdGeos);

  // Right Arm (holding real metal flashlight for survivor!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.26, 0.44, 0);
  torsoPivot.add(rightArmPivot);
  addBox(rightArmPivot, 0.12, 0.28, 0.13, jacketMat, 0, -0.12, 0, createdGeos);
  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.26, 0);
  rightArmPivot.add(rightForearmPivot);
  addBox(rightForearmPivot, 0.105, 0.26, 0.11, darkFabricMat, 0, -0.12, 0, createdGeos);
  addBox(rightForearmPivot, 0.085, 0.1, 0.085, skinMat, 0, -0.28, 0.01, createdGeos);

  let survivorFlashlightSpot: THREE.SpotLight | undefined;
  let survivorFlashlightBeam: THREE.Mesh | undefined;
  if (!isCorruptedMinion) {
    const flGroup = new THREE.Group();
    flGroup.position.set(0, -0.29, 0.05);
    // Align with forward-raised forearm (-1.1 rad) so the flashlight beam aims straight ahead (+Z)
    flGroup.rotation.x = Math.PI * 0.85;
    rightForearmPivot.add(flGroup);
    addCyl(flGroup, 0.024, 0.024, 0.18, 8, metalMat, 0, 0.03, 0, createdGeos);
    addCyl(flGroup, 0.038, 0.026, 0.055, 8, metalMat, 0, 0.13, 0, createdGeos);
    const lensMat = makeBasic({ color: 0xfff3c4 }, createdMats);
    addCyl(flGroup, 0.032, 0.032, 0.012, 8, lensMat, 0, 0.16, 0, createdGeos);

    // Translucent volumetric cone beam preview
    const coneGeo = new THREE.ConeGeometry(0.45, 2.2, 12, 1, true);
    createdGeos.push(coneGeo);
    const coneMat = makeBasic(
      {
        color: 0xfff0c4,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      },
      createdMats,
    );
    survivorFlashlightBeam = new THREE.Mesh(coneGeo, coneMat);
    survivorFlashlightBeam.position.set(0, 1.26, 0);
    survivorFlashlightBeam.rotation.x = Math.PI;
    flGroup.add(survivorFlashlightBeam);

    survivorFlashlightSpot = new THREE.SpotLight(0xfff1cc, 4.5, 8, Math.PI / 5, 0.5, 1.4);
    survivorFlashlightSpot.position.set(0, 0.16, 0);
    const flTarget = new THREE.Object3D();
    flTarget.position.set(0, 2.5, 0);
    flGroup.add(survivorFlashlightSpot, flTarget);
    survivorFlashlightSpot.target = flTarget;
  }

  return {
    bodyPivot,
    torsoPivot,
    neckPivot,
    headPivot,
    leftArmPivot,
    leftForearmPivot,
    rightArmPivot,
    rightForearmPivot,
    leftLegPivot,
    leftShinPivot,
    rightLegPivot,
    rightShinPivot,
    survivorFlashlightSpot,
    survivorFlashlightBeam,
    minionMistShards,
  };
}

function buildWarden(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const coatMat = makeStandard({ map: tex.wardenCoat, roughness: 0.9 }, createdMats);
  const darkClothMat = makeStandard({ color: 0x141c28, roughness: 0.94 }, createdMats);
  const bootMat = makeStandard({ color: 0x171413, roughness: 0.82 }, createdMats);
  const skinMat = makeStandard({ color: 0x9b968a, roughness: 0.85 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.wardenFace, roughness: 0.85 }, createdMats);
  const capMat = makeStandard({ map: tex.wardenCap, roughness: 0.85 }, createdMats);
  const rustMat = makeStandard({ map: tex.rustMetal, roughness: 0.55, metalness: 0.68 }, createdMats);
  const sealMat = makeStandard({ map: tex.talismanPaper, roughness: 0.92, side: THREE.DoubleSide }, createdMats);
  const redBandMat = makeStandard({ color: 0x8b1e1e, roughness: 0.85 }, createdMats);
  const eyeGlowMat = makeBasic({ color: 0xff1e28 }, createdMats);
  const sparkMat = makeBasic({ color: 0xfde047 }, createdMats);

  // Heavy pelvis & thick boots (total ~2.15m tall!)
  addBox(bodyPivot, 0.52, 0.22, 0.32, darkClothMat, 0, 0.98, 0, createdGeos);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.15, 0.94, 0);
  bodyPivot.add(leftLegPivot);
  addBox(leftLegPivot, 0.19, 0.48, 0.22, darkClothMat, 0, -0.24, 0, createdGeos);
  const leftShinPivot = new THREE.Group();
  leftShinPivot.position.set(0, -0.48, 0);
  leftLegPivot.add(leftShinPivot);
  addBox(leftShinPivot, 0.17, 0.4, 0.19, darkClothMat, 0, -0.2, 0, createdGeos);
  addBox(leftShinPivot, 0.19, 0.12, 0.3, bootMat, 0, -0.42, 0.05, createdGeos);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.15, 0.94, 0);
  bodyPivot.add(rightLegPivot);
  addBox(rightLegPivot, 0.19, 0.48, 0.22, darkClothMat, 0, -0.24, 0, createdGeos);
  const rightShinPivot = new THREE.Group();
  rightShinPivot.position.set(0, -0.48, 0);
  rightLegPivot.add(rightShinPivot);
  addBox(rightShinPivot, 0.17, 0.4, 0.19, darkClothMat, 0, -0.2, 0, createdGeos);
  addBox(rightShinPivot, 0.19, 0.12, 0.3, bootMat, 0, -0.42, 0.05, createdGeos);

  // Hunched massive winter-coat torso + flared lower coat panels
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.06, 0);
  torsoPivot.rotation.x = 0.14; // Hulking forward hunch
  bodyPivot.add(torsoPivot);

  addBox(torsoPivot, 0.62, 0.68, 0.38, coatMat, 0, 0.34, 0, createdGeos);
  // Broad hunched shoulder hump
  addBox(torsoPivot, 0.68, 0.2, 0.36, coatMat, 0, 0.6, -0.05, createdGeos);
  // Heavy thick wool collar
  addBox(torsoPivot, 0.38, 0.13, 0.32, darkClothMat, 0, 0.71, -0.02, createdGeos);
  // Long overcoat tails hanging past hips
  addBox(torsoPivot, 0.28, 0.42, 0.06, coatMat, -0.17, -0.14, 0.17, createdGeos);
  addBox(torsoPivot, 0.28, 0.42, 0.06, coatMat, 0.17, -0.14, 0.17, createdGeos);
  addBox(torsoPivot, 0.58, 0.46, 0.06, coatMat, 0, -0.16, -0.17, createdGeos);
  // Leather belt & rusted buckle
  addBox(torsoPivot, 0.64, 0.08, 0.4, bootMat, 0, 0.04, 0, createdGeos);
  addBox(torsoPivot, 0.1, 0.1, 0.04, rustMat, 0, 0.04, 0.21, createdGeos);

  // Neck + Head + Yellow Seal Paper + Tilted Peaked Cap
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.71, 0.06);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.085, 0.1, 0.12, 8, skinMat, 0, 0.04, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.1, 0.02);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, skinMat);
  addBox(headPivot, 0.28, 0.32, 0.28, headMats, 0, 0.16, 0, createdGeos);
  // Recessed glowing crimson eyes inside sunken sockets
  addBox(headPivot, 0.042, 0.024, 0.02, eyeGlowMat, -0.062, 0.185, 0.142, createdGeos);
  addBox(headPivot, 0.042, 0.024, 0.02, eyeGlowMat, 0.062, 0.185, 0.142, createdGeos);
  // Yellowed dorm seal / attendance paper diagonally stuck across cheek & forehead
  const slip = addBox(headPivot, 0.11, 0.24, 0.012, sealMat, 0.075, 0.17, 0.15, createdGeos);
  slip.rotation.z = -0.24;
  slip.rotation.y = 0.12;

  // Crooked peaked warden cap (brings total height to ~2.15m!)
  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.32, 0);
  capGroup.rotation.z = -0.14;
  capGroup.rotation.x = -0.08;
  headPivot.add(capGroup);
  addCyl(capGroup, 0.19, 0.16, 0.11, 10, capMat, 0, 0.055, -0.01, createdGeos);
  addBox(capGroup, 0.28, 0.028, 0.16, bootMat, 0, 0.005, 0.14, createdGeos);
  addBox(capGroup, 0.06, 0.06, 0.02, redBandMat, 0, 0.065, 0.165, createdGeos);

  // Left Arm + Red Patrol Armband + Dangling Rusted Iron Keyring & Chain
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.36, 0.56, 0);
  torsoPivot.add(leftArmPivot);
  addBox(leftArmPivot, 0.17, 0.38, 0.18, coatMat, 0, -0.16, 0, createdGeos);
  addBox(leftArmPivot, 0.185, 0.11, 0.195, redBandMat, 0, -0.14, 0, createdGeos);
  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.34, 0);
  leftArmPivot.add(leftForearmPivot);
  addBox(leftForearmPivot, 0.15, 0.34, 0.155, coatMat, 0, -0.15, 0, createdGeos);
  addBox(leftForearmPivot, 0.12, 0.13, 0.12, skinMat, 0, -0.34, 0.02, createdGeos);

  // Hanging iron chain + 5 rusty keys
  const wardenKeyChain = new THREE.Group();
  wardenKeyChain.position.set(0, -0.37, 0.05);
  leftForearmPivot.add(wardenKeyChain);
  const ringGeo = new THREE.TorusGeometry(0.065, 0.014, 6, 12);
  createdGeos.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, rustMat);
  ringMesh.position.y = -0.06;
  wardenKeyChain.add(ringMesh);
  for (let i = 0; i < 5; i++) {
    const angle = (i - 2) * 0.24;
    const keyShaft = addBox(
      wardenKeyChain,
      0.018,
      0.16 + (i % 2) * 0.04,
      0.014,
      rustMat,
      Math.sin(angle) * 0.06,
      -0.18,
      Math.cos(angle) * 0.03,
      createdGeos,
    );
    keyShaft.rotation.z = angle * 0.6;
  }
  // Extra chain links dragging lower
  for (let c = 0; c < 4; c++) {
    const link = addBox(wardenKeyChain, 0.032, 0.08, 0.02, rustMat, -0.04, -0.15 - c * 0.085, -0.02, createdGeos);
    link.rotation.y = c % 2 === 0 ? 0 : Math.PI / 2;
  }

  // Right Arm + Heavy Red Patrol Flashlight & Sparking Breaker Knife
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.36, 0.56, 0);
  torsoPivot.add(rightArmPivot);
  addBox(rightArmPivot, 0.17, 0.38, 0.18, coatMat, 0, -0.16, 0, createdGeos);
  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.34, 0);
  rightArmPivot.add(rightForearmPivot);
  addBox(rightForearmPivot, 0.15, 0.34, 0.155, coatMat, 0, -0.15, 0, createdGeos);
  addBox(rightForearmPivot, 0.12, 0.13, 0.12, skinMat, 0, -0.34, 0.02, createdGeos);

  // Heavy Breaker Knife / Patrol Flashlight combo weapon
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, -0.36, 0.1);
  rightForearmPivot.add(weaponGroup);
  addCyl(weaponGroup, 0.032, 0.035, 0.26, 8, rustMat, 0, 0, 0.08, createdGeos).rotation.x = Math.PI / 2;
  addCyl(weaponGroup, 0.055, 0.036, 0.07, 8, rustMat, 0, 0, 0.22, createdGeos).rotation.x = Math.PI / 2;
  const redLens = addCyl(weaponGroup, 0.046, 0.046, 0.015, 8, eyeGlowMat, 0, 0, 0.26, createdGeos);
  redLens.rotation.x = Math.PI / 2;
  // Jagged copper-rust breaker blade jutting beneath lantern
  addBox(weaponGroup, 0.022, 0.12, 0.34, rustMat, 0, -0.08, 0.22, createdGeos);

  const wardenLanternLight = new THREE.PointLight(0xff2828, 1.8, 4.5);
  wardenLanternLight.position.set(0, 0, 0.32);
  weaponGroup.add(wardenLanternLight);

  // Electric sparks cluster (flares intensely on skill!)
  const wardenSparks = new THREE.Group();
  wardenSparks.position.set(0, -0.06, 0.34);
  weaponGroup.add(wardenSparks);
  for (let s = 0; s < 6; s++) {
    addBox(wardenSparks, 0.025, 0.025, 0.09, sparkMat, 0, 0, 0, createdGeos);
  }

  return {
    archetype: 'warden',
    root,
    bodyPivot,
    torsoPivot,
    neckPivot,
    headPivot,
    leftArmPivot,
    leftForearmPivot,
    rightArmPivot,
    rightForearmPivot,
    leftLegPivot,
    leftShinPivot,
    rightLegPivot,
    rightShinPivot,
    wardenKeyChain,
    wardenSparks,
    wardenLanternLight,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

function buildMimic(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // 1. Disguise Group: Normal roommate (hidden by default in showcase unless toggled or during skill)
  const disguiseBuilt = buildSurvivorBody(tex, createdGeos, createdMats, false);
  const mimicDisguiseGroup = disguiseBuilt.bodyPivot;
  mimicDisguiseGroup.visible = false;
  bodyPivot.add(mimicDisguiseGroup);

  // 2. Reveal Horror Group: Towering 2.05m gaunt stretched Mimic with 45-deg crooked neck & knee-length spider claws
  const mimicRevealGroup = new THREE.Group();
  bodyPivot.add(mimicRevealGroup);

  const uniformMat = makeStandard({ map: tex.mimicUniform, roughness: 0.9 }, createdMats);
  const darkPantsMat = makeStandard({ map: tex.survivorJeans, color: 0x5c555c, roughness: 0.92 }, createdMats);
  const paleFleshMat = makeStandard({ color: 0xc2b6a4, roughness: 0.78 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.mimicFace, roughness: 0.8 }, createdMats);
  const darkHairMat = makeStandard({ color: 0x161414, roughness: 0.94 }, createdMats);
  const gumMat = makeStandard({ color: 0x450b12, roughness: 0.65 }, createdMats);
  const toothMat = makeStandard({ color: 0xdfd8c2, roughness: 0.55 }, createdMats);
  const clawMat = makeStandard({ color: 0x3b2c2a, roughness: 0.65 }, createdMats);
  const shoeMat = makeStandard({ color: 0x1c1b1d, roughness: 0.9 }, createdMats);

  // Pelvis high at y = 1.06 (elongated uncanny legs)
  addBox(mimicRevealGroup, 0.32, 0.16, 0.2, darkPantsMat, 0, 1.06, 0, createdGeos);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, 1.02, 0);
  mimicRevealGroup.add(leftLegPivot);
  addBox(leftLegPivot, 0.11, 0.52, 0.12, darkPantsMat, 0, -0.26, 0, createdGeos);
  const leftShinPivot = new THREE.Group();
  leftShinPivot.position.set(0, -0.52, 0);
  leftLegPivot.add(leftShinPivot);
  addBox(leftShinPivot, 0.095, 0.46, 0.1, darkPantsMat, 0, -0.23, 0, createdGeos);
  addBox(leftShinPivot, 0.11, 0.06, 0.24, shoeMat, 0, -0.48, 0.05, createdGeos);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, 1.02, 0);
  mimicRevealGroup.add(rightLegPivot);
  addBox(rightLegPivot, 0.11, 0.52, 0.12, darkPantsMat, 0, -0.26, 0, createdGeos);
  const rightShinPivot = new THREE.Group();
  rightShinPivot.position.set(0, -0.52, 0);
  rightLegPivot.add(rightShinPivot);
  addBox(rightShinPivot, 0.095, 0.46, 0.1, darkPantsMat, 0, -0.23, 0, createdGeos);
  addBox(rightShinPivot, 0.11, 0.06, 0.24, shoeMat, 0, -0.48, 0.05, createdGeos);

  // Gaunt stretched torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.12, 0);
  mimicRevealGroup.add(torsoPivot);
  addBox(torsoPivot, 0.36, 0.58, 0.21, uniformMat, 0, 0.29, 0, createdGeos);
  addBox(torsoPivot, 0.44, 0.13, 0.22, uniformMat, 0, 0.54, 0, createdGeos);
  // Torn hanging jacket tatters
  addBox(torsoPivot, 0.12, 0.2, 0.03, uniformMat, -0.14, -0.06, 0.1, createdGeos);
  addBox(torsoPivot, 0.1, 0.24, 0.03, uniformMat, 0.13, -0.08, 0.1, createdGeos);

  // Uncanny elongated neck bent 45° sideways!
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.6, 0.02);
  neckPivot.rotation.z = 0.68; // ~39–45 deg broken-neck tilt
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.052, 0.068, 0.2, 8, paleFleshMat, 0, 0.09, 0, createdGeos);
  // Stretched side neck tendons
  addCyl(neckPivot, 0.014, 0.018, 0.2, 6, gumMat, -0.045, 0.09, 0.025, createdGeos);
  addCyl(neckPivot, 0.014, 0.018, 0.2, 6, gumMat, 0.045, 0.09, 0.025, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.18, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, paleFleshMat);
  // Elongated uncanny skull
  addBox(headPivot, 0.23, 0.26, 0.24, headMats, 0, 0.15, 0, createdGeos);
  // Disheveled matted hair tufts
  addBox(headPivot, 0.245, 0.07, 0.25, darkHairMat, 0, 0.275, -0.01, createdGeos);
  addBox(headPivot, 0.23, 0.14, 0.05, darkHairMat, 0, 0.18, -0.12, createdGeos);
  // Asymmetric eerie eye highlight dots
  const eerieEye = makeBasic({ color: 0xfef08a }, createdMats);
  addBox(headPivot, 0.022, 0.022, 0.016, eerieEye, -0.055, 0.2, 0.124, createdGeos);
  addBox(headPivot, 0.018, 0.018, 0.016, eerieEye, 0.052, 0.17, 0.124, createdGeos);

  // Separate Hinged Split Lower Jaw with jagged teeth
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.06, 0.02);
  headPivot.add(jawPivot);
  addBox(jawPivot, 0.18, 0.09, 0.18, paleFleshMat, 0, -0.05, 0.02, createdGeos);
  addBox(jawPivot, 0.15, 0.06, 0.14, gumMat, 0, -0.01, 0.04, createdGeos);
  for (let t = -2; t <= 2; t++) {
    addBox(jawPivot, 0.016, 0.036, 0.016, toothMat, t * 0.03, 0.015, 0.1, createdGeos);
  }

  // Arms extending PAST THE KNEES with multi-finger spider claws!
  const mimicClaws: THREE.Object3D[] = [];
  const makeMimicArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.25, 0.54, 0);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.095, 0.48, 0.1, uniformMat, 0, -0.22, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.46, 0);
    armPivot.add(forearmPivot);
    // Exposed stretched pale forearm past torn cuff
    addBox(forearmPivot, 0.08, 0.16, 0.085, uniformMat, 0, -0.07, 0, createdGeos);
    addBox(forearmPivot, 0.068, 0.36, 0.072, paleFleshMat, 0, -0.32, 0, createdGeos);
    // Broad pale palm + 4 spider-long claw fingers
    addBox(forearmPivot, 0.085, 0.11, 0.045, paleFleshMat, 0, -0.54, 0.01, createdGeos);
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Group();
      finger.position.set((f - 1.5) * 0.024, -0.59, 0.01);
      finger.rotation.z = (f - 1.5) * 0.14;
      forearmPivot.add(finger);
      addBox(finger, 0.014, 0.16 + (f === 1 || f === 2 ? 0.04 : 0), 0.014, paleFleshMat, 0, -0.08, 0, createdGeos);
      addBox(finger, 0.012, 0.07, 0.012, clawMat, 0, -0.19, 0.015, createdGeos).rotation.x = 0.4;
      mimicClaws.push(finger);
    }
    return { armPivot, forearmPivot };
  };

  const leftBuilt = makeMimicArm(-1);
  const rightBuilt = makeMimicArm(1);

  return {
    archetype: 'mimic',
    root,
    bodyPivot,
    torsoPivot,
    neckPivot,
    headPivot,
    jawPivot,
    leftArmPivot: leftBuilt.armPivot,
    leftForearmPivot: leftBuilt.forearmPivot,
    rightArmPivot: rightBuilt.armPivot,
    rightForearmPivot: rightBuilt.forearmPivot,
    leftLegPivot,
    leftShinPivot,
    rightLegPivot,
    rightShinPivot,
    mimicDisguiseGroup,
    mimicDisguiseRig: disguiseBuilt,
    mimicRevealGroup,
    mimicClaws,
    meshCount: countMeshes(mimicRevealGroup),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

function buildWraith(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.24; // Floating above ground!
  root.add(bodyPivot);

  const gownMat = makeStandard(
    { map: tex.wraithGown, roughness: 0.85, transparent: true, opacity: 0.96, side: THREE.DoubleSide },
    createdMats,
  );
  const paleSkinMat = makeStandard(
    { color: 0xb0c2c7, roughness: 0.72, transparent: true, opacity: 0.96 },
    createdMats,
  );
  const faceFrontMat = makeStandard(
    { map: tex.wraithFace, roughness: 0.72, transparent: true, opacity: 0.96 },
    createdMats,
  );
  const hairMat = makeStandard(
    { map: tex.wraithHair, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.7 },
    createdMats,
  );
  const ghostEyeMat = makeBasic({ color: 0xbef8ff }, createdMats);
  const mirrorMat = makeStandard(
    {
      color: 0xa5f3fc,
      emissive: 0x164e63,
      emissiveIntensity: 0.8,
      roughness: 0.15,
      metalness: 0.85,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    },
    createdMats,
  );

  // Subtle dangling legs (hidden inside torn floating gown hem, no shoes touching ground)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.08, 0.56, 0);
  bodyPivot.add(leftLegPivot);
  addBox(leftLegPivot, 0.08, 0.34, 0.08, paleSkinMat, 0, -0.17, -0.02, createdGeos);
  const leftShinPivot = new THREE.Group();
  leftLegPivot.add(leftShinPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.08, 0.56, 0);
  bodyPivot.add(rightLegPivot);
  addBox(rightLegPivot, 0.08, 0.34, 0.08, paleSkinMat, 0, -0.17, 0.02, createdGeos);
  const rightShinPivot = new THREE.Group();
  rightLegPivot.add(rightShinPivot);

  // Floating gown torso + 6 fluttering skirt drapery strips
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.68, 0);
  bodyPivot.add(torsoPivot);
  addCyl(torsoPivot, 0.16, 0.26, 0.66, 8, gownMat, 0, 0.28, 0, createdGeos);
  addCyl(torsoPivot, 0.24, 0.34, 0.58, 8, gownMat, 0, -0.26, 0, createdGeos);
  // Tattered floating skirt strips hanging below
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const strip = addBox(
      torsoPivot,
      0.13,
      0.34,
      0.02,
      gownMat,
      Math.cos(a) * 0.26,
      -0.62,
      Math.sin(a) * 0.26,
      createdGeos,
    );
    strip.rotation.y = -a + Math.PI / 2;
  }

  // Slender neck + drowned pale head + 8-layer wet black hair curtains framing cold pale eyes!
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.62, 0.02);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.045, 0.055, 0.12, 8, paleSkinMat, 0, 0.05, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.11, 0);
  headPivot.rotation.x = 0.18; // Eerie downcast stare
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, paleSkinMat);
  addBox(headPivot, 0.22, 0.26, 0.22, headMats, 0, 0.13, 0, createdGeos);
  // Cold pale cyan-white eyes peering between hair gaps
  addBox(headPivot, 0.032, 0.022, 0.018, ghostEyeMat, -0.048, 0.145, 0.113, createdGeos);
  addBox(headPivot, 0.032, 0.022, 0.018, ghostEyeMat, 0.048, 0.145, 0.113, createdGeos);

  // Hair crown + 8 hanging wet hair curtain panels
  const crownGeo = new THREE.BoxGeometry(0.25, 0.08, 0.25);
  createdGeos.push(crownGeo);
  const crown = new THREE.Mesh(crownGeo, makeStandard({ color: 0x0b0e12, roughness: 0.7 }, createdMats));
  crown.position.set(0, 0.245, -0.005);
  headPivot.add(crown);

  const wraithHairPanels: THREE.Object3D[] = [];
  const hairSpecs: Array<{ w: number; h: number; x: number; y: number; z: number; ry: number; rx: number }> = [
    // Front parted strands framing eyes
    { w: 0.075, h: 0.42, x: -0.085, y: 0.04, z: 0.125, ry: -0.12, rx: -0.04 },
    { w: 0.075, h: 0.42, x: 0.085, y: 0.04, z: 0.125, ry: 0.12, rx: -0.04 },
    { w: 0.045, h: 0.34, x: 0, y: 0.07, z: 0.128, ry: 0, rx: -0.03 },
    // Side hanging curtains
    { w: 0.22, h: 0.72, x: -0.135, y: -0.1, z: 0, ry: -Math.PI / 2, rx: 0 },
    { w: 0.22, h: 0.72, x: 0.135, y: -0.1, z: 0, ry: Math.PI / 2, rx: 0 },
    // Long sweeping back hair curtains reaching below waist
    { w: 0.28, h: 1.02, x: 0, y: -0.24, z: -0.125, ry: Math.PI, rx: 0.08 },
    { w: 0.18, h: 0.9, x: -0.1, y: -0.19, z: -0.1, ry: Math.PI - 0.35, rx: 0.06 },
    { w: 0.18, h: 0.9, x: 0.1, y: -0.19, z: -0.1, ry: Math.PI + 0.35, rx: 0.06 },
  ];
  for (const hs of hairSpecs) {
    const panelGeo = new THREE.PlaneGeometry(hs.w, hs.h);
    createdGeos.push(panelGeo);
    const panel = new THREE.Mesh(panelGeo, hairMat);
    panel.position.set(hs.x, hs.y, hs.z);
    panel.rotation.set(hs.rx, hs.ry, 0);
    headPivot.add(panel);
    wraithHairPanels.push(panel);
  }

  // Slender drenched wide-sleeve arms reaching forward
  const makeWraithArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.2, 0.54, 0.02);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.11, 0.3, 0.14, gownMat, 0, -0.14, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.28, 0);
    armPivot.add(forearmPivot);
    // Wide dripping sleeve cuff
    addBox(forearmPivot, 0.13, 0.24, 0.19, gownMat, 0, -0.1, -0.02, createdGeos);
    // Slender pale forearm & curled reaching fingers
    addBox(forearmPivot, 0.055, 0.14, 0.055, paleSkinMat, 0, -0.24, 0.02, createdGeos);
    for (let f = -1; f <= 1; f++) {
      addBox(forearmPivot, 0.014, 0.09, 0.014, paleSkinMat, f * 0.02, -0.34, 0.03, createdGeos).rotation.x = 0.35;
    }
    return { armPivot, forearmPivot };
  };
  const leftArm = makeWraithArm(-1);
  const rightArm = makeWraithArm(1);

  // 5 Orbiting Translucent Haunted Mirror Shards
  const wraithShards: THREE.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const shardGeo = new THREE.OctahedronGeometry(0.11, 0);
    shardGeo.scale(0.65, 1.45, 0.14);
    createdGeos.push(shardGeo);
    const shard = new THREE.Mesh(shardGeo, mirrorMat);
    bodyPivot.add(shard);
    wraithShards.push(shard);
  }

  // Ground cold mist ring
  const mistRingGeo = new THREE.RingGeometry(0.24, 0.52, 20);
  createdGeos.push(mistRingGeo);
  const mistRingMat = makeBasic(
    { color: 0x38bdf8, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false },
    createdMats,
  );
  const mistRing = new THREE.Mesh(mistRingGeo, mistRingMat);
  mistRing.rotation.x = -Math.PI / 2;
  mistRing.position.y = 0.02;
  root.add(mistRing);

  const wraithAuraLight = new THREE.PointLight(0x38bdf8, 1.4, 4.2);
  wraithAuraLight.position.set(0, 1.15, 0.25);
  bodyPivot.add(wraithAuraLight);

  return {
    archetype: 'wraith',
    root,
    bodyPivot,
    torsoPivot,
    neckPivot,
    headPivot,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
    leftLegPivot,
    leftShinPivot,
    rightLegPivot,
    rightShinPivot,
    wraithShards,
    wraithHairPanels,
    wraithGownMaterials: [gownMat, paleSkinMat, faceFrontMat],
    wraithAuraLight,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

function buildBlind(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = makeStandard({ map: tex.blindSkin, roughness: 0.84 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.blindFace, roughness: 0.8 }, createdMats);
  const boneMat = makeStandard({ color: 0xcfc7b4, roughness: 0.65 }, createdMats);
  const goreMat = makeStandard({ color: 0x6b0f18, roughness: 0.55 }, createdMats);
  const earInnerMat = makeStandard({ color: 0x3d1016, roughness: 0.72 }, createdMats);
  const clawMat = makeStandard({ color: 0x2b0c0e, roughness: 0.5 }, createdMats);

  // Pelvis & bent predatory legs
  addBox(bodyPivot, 0.36, 0.18, 0.24, skinMat, 0, 0.92, -0.06, createdGeos);

  const makePredatorLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.14, 0.9, -0.06);
    bodyPivot.add(legPivot);
    const thigh = addBox(legPivot, 0.13, 0.48, 0.15, skinMat, 0, -0.22, 0.05, createdGeos);
    thigh.rotation.x = -0.22;
    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.44, 0.1);
    legPivot.add(shinPivot);
    const shin = addBox(shinPivot, 0.105, 0.46, 0.12, skinMat, 0, -0.22, -0.04, createdGeos);
    shin.rotation.x = 0.2;
    addBox(shinPivot, 0.12, 0.06, 0.24, skinMat, 0, -0.44, 0.04, createdGeos);
    // 3 clawed toes
    for (let t = -1; t <= 1; t++) {
      addBox(shinPivot, 0.022, 0.03, 0.09, clawMat, t * 0.038, -0.45, 0.17, createdGeos);
    }
    return { legPivot, shinPivot };
  };
  const leftLeg = makePredatorLeg(-1);
  const rightLeg = makePredatorLeg(1);

  // Forward-hunched torso + 7 protruding grey-white spine vertebrae along the back!
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.98, -0.04);
  torsoPivot.rotation.x = 0.34; // Stalking predatory hunch
  bodyPivot.add(torsoPivot);

  addBox(torsoPivot, 0.42, 0.56, 0.26, skinMat, 0, 0.28, 0, createdGeos);
  // Ribcage ridge definition
  addBox(torsoPivot, 0.46, 0.24, 0.28, skinMat, 0, 0.46, 0.02, createdGeos);
  for (let v = 0; v < 7; v++) {
    const vy = 0.08 + v * 0.085;
    const size = 0.055 + (v === 3 || v === 4 ? 0.025 : 0);
    const vert = addBox(torsoPivot, 0.05, 0.045, size + 0.06, boneMat, 0, vy, -0.15 - (v > 2 && v < 6 ? 0.02 : 0), createdGeos);
    vert.rotation.x = -0.35;
  }
  // Dried blood stripe along spine base
  addBox(torsoPivot, 0.1, 0.54, 0.02, goreMat, 0, 0.32, -0.135, createdGeos);

  // Neck + Eyeless Stitched Head + Giant Bone-Spined Acoustic Ears + Split Hinged Jaw
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.58, 0.06);
  neckPivot.rotation.x = -0.22; // Craning forward
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.07, 0.085, 0.16, 8, skinMat, 0, 0.07, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.15, 0.04);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, skinMat);
  addBox(headPivot, 0.26, 0.28, 0.28, headMats, 0, 0.14, 0, createdGeos);
  // Cranial ridge crest
  addBox(headPivot, 0.07, 0.08, 0.26, boneMat, 0, 0.29, -0.02, createdGeos);

  // Hinged bloody lower jaw with protruding fangs
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.05, 0.03);
  headPivot.add(jawPivot);
  addBox(jawPivot, 0.18, 0.1, 0.2, skinMat, 0, -0.05, 0.04, createdGeos);
  addBox(jawPivot, 0.14, 0.07, 0.16, goreMat, 0, -0.01, 0.06, createdGeos);
  for (let t = -2; t <= 2; t++) {
    addBox(jawPivot, 0.018, 0.045, 0.018, boneMat, t * 0.032, 0.025, 0.13, createdGeos);
  }

  // MASSIVE Bone-Spined Acoustic Ears on both sides of head!
  const makeAcousticEar = (side: -1 | 1) => {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.14, 0.17, -0.02);
    headPivot.add(earGroup);
    // Outer fleshy flared ear funnel
    const pinna = addBox(earGroup, 0.22, 0.32, 0.07, skinMat, side * 0.11, 0.06, -0.02, createdGeos);
    pinna.rotation.z = side * -0.32;
    pinna.rotation.y = side * -0.35;
    // Inner dark crimson acoustic dish
    const dish = addBox(earGroup, 0.15, 0.24, 0.04, earInnerMat, side * 0.11, 0.06, 0.015, createdGeos);
    dish.rotation.z = side * -0.32;
    dish.rotation.y = side * -0.35;
    // 3 protruding bone radar spines radiating from ear rim
    for (let sp = 0; sp < 3; sp++) {
      const spine = addCyl(
        earGroup,
        0.008,
        0.024,
        0.18 + (sp === 1 ? 0.06 : 0),
        5,
        boneMat,
        side * (0.21 + sp * 0.01),
        0.18 - sp * 0.1,
        -0.04,
        createdGeos,
      );
      spine.rotation.z = side * (-1.1 + sp * 0.35);
    }
    return earGroup;
  };
  const blindEarLeft = makeAcousticEar(-1);
  const blindEarRight = makeAcousticEar(1);

  // Expanding sonar pulse ring (visible during skill!)
  const sonarGeo = new THREE.RingGeometry(0.18, 0.24, 24);
  createdGeos.push(sonarGeo);
  const sonarMat = makeBasic(
    { color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false },
    createdMats,
  );
  const blindSonarRing = new THREE.Mesh(sonarGeo, sonarMat);
  blindSonarRing.position.set(0, 0.14, 0.22);
  headPivot.add(blindSonarRing);

  // Long muscular-gaunt clawed forelimbs
  const makeBlindArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.27, 0.5, 0.04);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.11, 0.42, 0.12, skinMat, 0, -0.2, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.4, 0);
    armPivot.add(forearmPivot);
    addBox(forearmPivot, 0.09, 0.42, 0.1, skinMat, 0, -0.2, 0.02, createdGeos);
    // 3 bloody curved hunting claws
    for (let c = -1; c <= 1; c++) {
      const claw = addBox(forearmPivot, 0.02, 0.18, 0.022, clawMat, c * 0.032, -0.46, 0.04, createdGeos);
      claw.rotation.x = 0.42;
      addBox(forearmPivot, 0.024, 0.06, 0.026, goreMat, c * 0.032, -0.52, 0.065, createdGeos);
    }
    return { armPivot, forearmPivot };
  };
  const leftArm = makeBlindArm(-1);
  const rightArm = makeBlindArm(1);

  return {
    archetype: 'blind',
    root,
    bodyPivot,
    torsoPivot,
    neckPivot,
    headPivot,
    jawPivot,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
    leftLegPivot: leftLeg.legPivot,
    leftShinPivot: leftLeg.shinPivot,
    rightLegPivot: rightLeg.legPivot,
    rightShinPivot: rightLeg.shinPivot,
    blindEarLeft,
    blindEarRight,
    blindSonarRing,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

export function createDetailedCharacterRig(
  archetype: CharacterArchetype,
  tex: CharacterTexturePack,
): DetailedCharacterRig {
  const createdGeos: THREE.BufferGeometry[] = [];
  const createdMats: THREE.Material[] = [];

  if (archetype === 'warden') return buildWarden(tex, createdGeos, createdMats);
  if (archetype === 'mimic') return buildMimic(tex, createdGeos, createdMats);
  if (archetype === 'wraith') return buildWraith(tex, createdGeos, createdMats);
  if (archetype === 'blind') return buildBlind(tex, createdGeos, createdMats);

  const root = new THREE.Group();
  const built = buildSurvivorBody(tex, createdGeos, createdMats, archetype === 'minion');
  root.add(built.bodyPivot);

  return {
    archetype,
    root,
    ...built,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

export function updateDetailedCharacterRig(
  rig: DetailedCharacterRig,
  pose: CharacterPose,
  timeSec: number,
  options: CharacterAnimationOptions = {},
): void {
  const speed = pose === 'chase' ? 11.5 : pose === 'walk' ? 5.8 : pose === 'skill' ? 7.2 : 2.1;
  const stride = pose === 'chase' ? 0.72 : pose === 'walk' ? 0.46 : 0;
  const phase = timeSec * speed;

  // Reset shared baseline transforms
  rig.bodyPivot.position.y = rig.archetype === 'wraith' ? 0.24 : 0;
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.torsoPivot.rotation.set(0, 0, 0);
  rig.neckPivot.rotation.set(0, 0, 0);
  rig.headPivot.rotation.set(0, 0, 0);
  rig.leftLegPivot.rotation.set(0, 0, 0);
  rig.rightLegPivot.rotation.set(0, 0, 0);
  rig.leftShinPivot.rotation.set(0, 0, 0);
  rig.rightShinPivot.rotation.set(0, 0, 0);
  rig.leftArmPivot.rotation.set(0, 0, 0);
  rig.rightArmPivot.rotation.set(0, 0, 0);
  rig.leftForearmPivot.rotation.set(0, 0, 0);
  rig.rightForearmPivot.rotation.set(0, 0, 0);

  if (rig.archetype === 'warden') {
    const bob = stride > 0 ? Math.abs(Math.sin(phase)) * 0.065 : Math.sin(timeSec * 1.8) * 0.015;
    rig.bodyPivot.position.y = bob;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.28 : 0.14 + Math.sin(timeSec * 1.8) * 0.03;
    rig.torsoPivot.rotation.z = stride > 0 ? Math.sin(phase) * 0.06 : 0;
    rig.headPivot.rotation.y = Math.sin(timeSec * 1.1) * 0.14;

    rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
    rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.65;
    rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.65;

    if (pose === 'skill') {
      // Raise sparking breaker weapon high + slam stomp
      const slam = Math.sin(timeSec * 4.5);
      rig.rightArmPivot.rotation.x = -2.1 + slam * 0.55;
      rig.rightForearmPivot.rotation.x = -0.35;
      rig.leftArmPivot.rotation.x = -0.45 + slam * 0.2;
      rig.torsoPivot.rotation.x = 0.06 - slam * 0.12;
    } else if (pose === 'chase') {
      rig.rightArmPivot.rotation.x = -1.05 + Math.sin(phase) * 0.35;
      rig.rightForearmPivot.rotation.x = -0.45;
      rig.leftArmPivot.rotation.x = -0.35 - Math.sin(phase) * 0.45;
    } else {
      rig.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.7;
      rig.rightArmPivot.rotation.x = -0.45 + Math.sin(phase) * stride * 0.4;
      rig.rightForearmPivot.rotation.x = -0.35;
    }

    if (rig.wardenKeyChain) {
      rig.wardenKeyChain.rotation.z = Math.sin(phase + 0.5) * (stride > 0 ? 0.42 : 0.08);
      rig.wardenKeyChain.rotation.x = Math.cos(phase) * (stride > 0 ? 0.28 : 0.05);
    }
    if (rig.wardenSparks) {
      const sparkActive = pose === 'skill' || pose === 'chase' || Math.sin(timeSec * 17) > 0.72;
      rig.wardenSparks.visible = sparkActive;
      if (sparkActive) {
        const sAmp = pose === 'skill' ? 0.18 : 0.09;
        rig.wardenSparks.children.forEach((child, idx) => {
          const a = timeSec * 22 + idx * 1.1;
          child.position.set(Math.cos(a) * sAmp, Math.sin(a * 1.4) * sAmp, Math.sin(a * 0.7) * sAmp);
          child.rotation.set(a, a * 0.8, 0);
        });
      }
    }
    if (rig.wardenLanternLight) {
      rig.wardenLanternLight.intensity = pose === 'skill' ? 3.2 + Math.sin(timeSec * 26) * 1.4 : 1.8;
    }
    return;
  }

  if (rig.archetype === 'mimic') {
    const effectiveOverride: MimicMorphOverride =
      options.mimicOverride ??
      (options.mimicDisguised === true ? 'disguise' : options.mimicDisguised === false ? 'reveal' : 'auto');
    const isDisguised = resolveMimicDisguisedState('mimic', pose, timeSec, effectiveOverride);
    if (rig.mimicDisguiseGroup && rig.mimicRevealGroup) {
      rig.mimicDisguiseGroup.visible = isDisguised;
      rig.mimicRevealGroup.visible = !isDisguised;
      if (isDisguised && rig.mimicDisguiseRig) {
        animateHumanoidRig(rig.mimicDisguiseRig, false, pose, timeSec, phase, stride, options.flashlightOn ?? true);
        return;
      }
    }

    const twitch = Math.sin(timeSec * 29) > 0.82 ? (Math.sin(timeSec * 73) * 0.16) : 0;
    rig.bodyPivot.position.y = stride > 0 ? Math.abs(Math.sin(phase)) * 0.055 : 0;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.26 : 0.08;
    rig.torsoPivot.rotation.z = Math.sin(timeSec * 2.1) * 0.05 + twitch * 0.3;

    // 45° uncanny crooked neck + erratic head twitches
    rig.neckPivot.rotation.z = 0.68 + Math.sin(timeSec * 2.8) * 0.08 + twitch;
    rig.headPivot.rotation.y = Math.sin(timeSec * 1.7) * 0.22;
    if (rig.jawPivot) {
      const jawOpen = pose === 'chase' || pose === 'skill' ? 0.58 + Math.sin(timeSec * 14) * 0.14 : 0.2 + Math.sin(timeSec * 3) * 0.08;
      rig.jawPivot.rotation.x = jawOpen;
    }

    rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
    rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.6;
    rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.6;

    if (pose === 'chase' || pose === 'skill') {
      rig.leftArmPivot.rotation.x = -1.15 + Math.sin(phase) * 0.35;
      rig.rightArmPivot.rotation.x = -1.15 - Math.sin(phase) * 0.35;
      rig.leftArmPivot.rotation.z = -0.18;
      rig.rightArmPivot.rotation.z = 0.18;
      rig.leftForearmPivot.rotation.x = -0.35;
      rig.rightForearmPivot.rotation.x = -0.35;
    } else {
      rig.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.8 + 0.08;
      rig.rightArmPivot.rotation.x = Math.sin(phase) * stride * 0.8 + 0.08;
      rig.leftArmPivot.rotation.z = -0.08;
      rig.rightArmPivot.rotation.z = 0.08;
    }

    if (rig.mimicClaws) {
      rig.mimicClaws.forEach((claw, i) => {
        claw.rotation.x = 0.2 + Math.sin(timeSec * 8 + i * 1.3) * 0.22;
      });
    }
    return;
  }

  if (rig.archetype === 'wraith') {
    const hoverAmp = pose === 'skill' ? 0.14 : stride > 0 ? 0.1 : 0.07;
    const hoverBase = pose === 'skill' ? 0.36 : 0.24;
    rig.bodyPivot.position.y = hoverBase + Math.sin(timeSec * (stride > 0 ? 3.8 : 2.4)) * hoverAmp;
    rig.torsoPivot.rotation.x =
      pose === 'chase' ? 0.34 : pose === 'walk' ? 0.2 + Math.sin(timeSec * 3.4) * 0.04 : 0.09 + Math.sin(timeSec * 1.9) * 0.03;
    rig.torsoPivot.rotation.z = Math.sin(timeSec * (stride > 0 ? 2.8 : 1.6)) * (stride > 0 ? 0.11 : 0.06);
    rig.headPivot.rotation.x = pose === 'chase' ? -0.15 : pose === 'walk' ? 0.08 : 0.18;
    rig.headPivot.rotation.z = Math.sin(timeSec * 2.2) * 0.12;

    // Ghostly outstretched beckoning arms
    const reach = pose === 'chase' ? -1.35 : pose === 'skill' ? -0.95 : pose === 'walk' ? -0.82 : -0.52;
    rig.leftArmPivot.rotation.x = reach + Math.sin(timeSec * 3.1) * 0.12;
    rig.rightArmPivot.rotation.x = reach - Math.sin(timeSec * 3.1) * 0.12;
    rig.leftArmPivot.rotation.z = -0.14 - Math.sin(timeSec * 2.2) * 0.06;
    rig.rightArmPivot.rotation.z = 0.14 + Math.sin(timeSec * 2.2) * 0.06;
    rig.leftForearmPivot.rotation.x = -0.25;
    rig.rightForearmPivot.rotation.x = -0.25;

    // Orbiting haunted mirror shards
    if (rig.wraithShards) {
      const orbitSpeed = pose === 'skill' ? 2.6 : pose === 'chase' ? 1.8 : 0.85;
      const orbitRadius = pose === 'skill' ? 0.88 : 0.62;
      rig.wraithShards.forEach((shard, idx) => {
        const a = timeSec * orbitSpeed + (idx / rig.wraithShards!.length) * Math.PI * 2;
        shard.position.set(
          Math.cos(a) * orbitRadius,
          0.78 + Math.sin(timeSec * 2.6 + idx * 1.4) * 0.24,
          Math.sin(a) * orbitRadius,
        );
        shard.rotation.y = -a + timeSec * 1.2;
        shard.rotation.z = Math.sin(timeSec * 2 + idx) * 0.3;
      });
    }

    // Spectral stealth shimmer during skill
    if (rig.wraithGownMaterials) {
      const op = pose === 'skill' ? 0.34 + Math.abs(Math.sin(timeSec * 7.5)) * 0.36 : 0.96;
      for (const mat of rig.wraithGownMaterials) {
        mat.opacity = op;
      }
    }
    if (rig.wraithAuraLight) {
      rig.wraithAuraLight.intensity = pose === 'skill' ? 2.6 : 1.4;
    }
    return;
  }

  if (rig.archetype === 'blind') {
    const bob = stride > 0 ? Math.abs(Math.sin(phase)) * 0.08 : Math.sin(timeSec * 2.6) * 0.025;
    rig.bodyPivot.position.y = (pose === 'skill' ? -0.1 : 0) + bob;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.56 : pose === 'skill' ? 0.22 : 0.34;
    // Preserve forward-craning predator neck posture
    rig.neckPivot.rotation.x = pose === 'chase' ? -0.34 : -0.22;

    // Ears actively twitch & scan for footsteps!
    const earTwitch = Math.sin(timeSec * 11) * 0.16 + Math.sin(timeSec * 23) * 0.08;
    if (rig.blindEarLeft) rig.blindEarLeft.rotation.y = -0.15 + earTwitch;
    if (rig.blindEarRight) rig.blindEarRight.rotation.y = 0.15 - earTwitch;

    // Head sweeps to triangulate sound; opens jaw wide in chase/skill shriek!
    rig.headPivot.rotation.y = pose === 'skill' ? Math.sin(timeSec * 18) * 0.1 : Math.sin(timeSec * 2.5) * 0.32;
    rig.headPivot.rotation.x = pose === 'skill' ? -0.32 : -0.05;
    if (rig.jawPivot) {
      rig.jawPivot.rotation.x =
        pose === 'skill'
          ? 0.72 + Math.sin(timeSec * 24) * 0.12
          : pose === 'chase'
            ? 0.52 + Math.sin(timeSec * 12) * 0.1
            : 0.14 + Math.sin(timeSec * 3.5) * 0.06;
    }

    // Sonar pulse ring expands during skill
    if (rig.blindSonarRing) {
      const mat = rig.blindSonarRing.material as THREE.MeshBasicMaterial;
      if (pose === 'skill') {
        const pulseT = (timeSec * 1.4) % 1;
        rig.blindSonarRing.scale.setScalar(0.8 + pulseT * 4.2);
        mat.opacity = (1 - pulseT) * 0.78;
      } else {
        mat.opacity = 0;
      }
    }

    rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
    rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.7;
    rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.7;

    if (pose === 'chase') {
      rig.leftArmPivot.rotation.x = -1.25 + Math.sin(phase) * 0.55;
      rig.rightArmPivot.rotation.x = -1.25 - Math.sin(phase) * 0.55;
      rig.leftForearmPivot.rotation.x = -0.5;
      rig.rightForearmPivot.rotation.x = -0.5;
    } else if (pose === 'skill') {
      rig.leftArmPivot.rotation.x = -0.85;
      rig.rightArmPivot.rotation.x = -0.85;
      rig.leftArmPivot.rotation.z = -0.45;
      rig.rightArmPivot.rotation.z = 0.45;
    } else {
      rig.leftArmPivot.rotation.x = -0.45 - Math.sin(phase) * stride * 0.55;
      rig.rightArmPivot.rotation.x = -0.45 + Math.sin(phase) * stride * 0.55;
      rig.leftForearmPivot.rotation.x = -0.4;
      rig.rightForearmPivot.rotation.x = -0.4;
    }
    return;
  }

  // Survivor & Minion animation
  animateHumanoidRig(
    rig,
    rig.archetype === 'minion',
    pose,
    timeSec,
    phase,
    stride,
    options.flashlightOn ?? true,
  );
}

function animateHumanoidRig(
  rig: HumanoidLimbRig,
  isMinion: boolean,
  pose: CharacterPose,
  timeSec: number,
  phase: number,
  stride: number,
  flashlightOn: boolean,
): void {
  rig.bodyPivot.position.y = 0;
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.torsoPivot.rotation.set(0, 0, 0);
  rig.neckPivot.rotation.set(0, 0, 0);
  rig.headPivot.rotation.set(0, 0, 0);
  rig.leftLegPivot.rotation.set(0, 0, 0);
  rig.rightLegPivot.rotation.set(0, 0, 0);
  rig.leftShinPivot.rotation.set(0, 0, 0);
  rig.rightShinPivot.rotation.set(0, 0, 0);
  rig.leftArmPivot.rotation.set(0, 0, 0);
  rig.rightArmPivot.rotation.set(0, 0, 0);
  rig.leftForearmPivot.rotation.set(0, 0, 0);
  rig.rightForearmPivot.rotation.set(0, 0, 0);

  const bob = stride > 0 ? Math.abs(Math.sin(phase)) * 0.05 : Math.sin(timeSec * 2.2) * 0.012;
  rig.bodyPivot.position.y = bob;
  rig.torsoPivot.rotation.x = pose === 'chase' ? 0.16 : isMinion ? 0.12 : 0.02;

  if (isMinion) {
    rig.headPivot.rotation.z = 0.3 + Math.sin(timeSec * 9) * 0.05;
    rig.headPivot.rotation.y = Math.sin(timeSec * 2.4) * 0.15;
    rig.leftArmPivot.rotation.x =
      pose === 'chase' || pose === 'skill' ? -1.15 : -0.35 - Math.sin(phase) * stride * 0.6;
    rig.rightArmPivot.rotation.x =
      pose === 'chase' || pose === 'skill' ? -1.15 : -0.35 + Math.sin(phase) * stride * 0.6;
    if (rig.minionMistShards) {
      rig.minionMistShards.forEach((s, i) => {
        const a = timeSec * 1.8 + (i * Math.PI) / 2;
        s.position.set(Math.cos(a) * 0.34, 0.36 + Math.sin(timeSec * 3 + i) * 0.1, Math.sin(a) * 0.28);
        s.rotation.y = a;
      });
    }
  } else {
    rig.headPivot.rotation.y = pose === 'skill' ? Math.sin(timeSec * 2.2) * 0.35 : Math.sin(timeSec * 1.1) * 0.08;
    rig.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.75;
    // Right arm holds flashlight forward smoothly
    rig.rightArmPivot.rotation.x = pose === 'skill' ? -0.92 : -0.62 + Math.sin(phase) * stride * 0.2;
    rig.rightForearmPivot.rotation.x = -0.48;
    if (rig.survivorFlashlightSpot) rig.survivorFlashlightSpot.visible = flashlightOn;
    if (rig.survivorFlashlightBeam) rig.survivorFlashlightBeam.visible = flashlightOn;
  }

  rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
  rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
  rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.65;
  rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.65;
}
