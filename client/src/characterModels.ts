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
  // Archetype-specific realistic animated extras (ZERO fantasy glow / shards / crystals / LED eyes!)
  wardenKeyChain?: THREE.Group;
  wardenFlashlightSpot?: THREE.SpotLight;
  wardenFlashlightBeam?: THREE.Mesh;
  mimicDisguiseGroup?: THREE.Group;
  mimicDisguiseRig?: HumanoidLimbRig;
  mimicRevealGroup?: THREE.Group;
  mimicClaws?: THREE.Object3D[];
  wraithHairPanels?: THREE.Object3D[];
  wraithFingers?: THREE.Object3D[];
  blindFingers?: THREE.Object3D[];
  survivorFlashlightSpot?: THREE.SpotLight;
  survivorFlashlightBeam?: THREE.Mesh;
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

/**
 * Shared humanoid student builder for Survivor (preserved) and Uncanny Valley Minion
 * (identical roommate outfit & backpack, jaundiced waxy corpse face, ZERO glowing eyes, ZERO mist shards!).
 */
function buildSurvivorBody(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
  isCorruptedMinion: boolean,
): HumanoidLimbRig {
  const bodyPivot = new THREE.Group();
  const jacketMat = makeStandard(
    { map: isCorruptedMinion ? tex.minionJacket : tex.survivorJacket, roughness: 0.88 },
    createdMats,
  );
  const darkFabricMat = makeStandard(
    { color: isCorruptedMinion ? 0x1d2e38 : 0x203744, roughness: 0.9 },
    createdMats,
  );
  const jeansMat = makeStandard(
    { map: tex.survivorJeans, color: isCorruptedMinion ? 0xd2d6d0 : 0xffffff, roughness: 0.92 },
    createdMats,
  );
  const skinMat = makeStandard(
    { color: isCorruptedMinion ? 0xc6be98 : 0xd6b599, roughness: 0.8 },
    createdMats,
  );
  const faceFrontMat = makeStandard(
    { map: isCorruptedMinion ? tex.minionFace : tex.survivorFace, roughness: 0.78 },
    createdMats,
  );
  const hairMat = makeStandard({ color: isCorruptedMinion ? 0x181615 : 0x1f1916, roughness: 0.92 }, createdMats);
  const shoeMat = makeStandard({ color: 0x1b1e24, roughness: 0.88 }, createdMats);
  const soleMat = makeStandard({ color: isCorruptedMinion ? 0x9b9a90 : 0xc8c8c0, roughness: 0.9 }, createdMats);
  const packMat = makeStandard({ color: isCorruptedMinion ? 0x2d3238 : 0x35393e, roughness: 0.9 }, createdMats);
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

  // Torso (same familiar roommate windbreaker & backpack!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.92, 0);
  bodyPivot.add(torsoPivot);
  addBox(torsoPivot, 0.42, 0.5, 0.24, jacketMat, 0, 0.25, 0, createdGeos);
  addBox(torsoPivot, 0.24, 0.08, 0.24, darkFabricMat, 0, 0.51, -0.01, createdGeos);
  addBox(torsoPivot, 0.28, 0.13, 0.14, darkFabricMat, 0, 0.46, -0.14, createdGeos);

  // Campus backpack
  addBox(torsoPivot, 0.3, 0.36, 0.15, packMat, 0, 0.26, -0.18, createdGeos);
  addBox(torsoPivot, 0.24, 0.16, 0.06, darkFabricMat, 0, 0.18, -0.27, createdGeos);
  addBox(torsoPivot, 0.045, 0.38, 0.04, packMat, -0.13, 0.29, 0.13, createdGeos);
  addBox(torsoPivot, 0.045, 0.38, 0.04, packMat, 0.13, 0.29, 0.13, createdGeos);

  // Neck + Head
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.52, 0);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.058, 0.068, isCorruptedMinion ? 0.12 : 0.1, 8, skinMat, 0, 0.05, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, isCorruptedMinion ? 0.11 : 0.1, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, skinMat);
  addBox(headPivot, 0.24, 0.26, 0.24, headMats, 0, 0.13, 0, createdGeos);

  // Layered retro hair
  addBox(headPivot, 0.265, 0.09, 0.265, hairMat, 0, 0.245, -0.005, createdGeos);
  addBox(headPivot, 0.26, 0.18, 0.06, hairMat, 0, 0.16, -0.11, createdGeos);
  addBox(headPivot, 0.045, 0.13, 0.2, hairMat, -0.12, 0.18, -0.02, createdGeos);
  addBox(headPivot, 0.045, 0.13, 0.2, hairMat, 0.12, 0.18, -0.02, createdGeos);
  addBox(headPivot, 0.23, 0.055, 0.05, hairMat, -0.01, 0.22, 0.125, createdGeos);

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
  if (isCorruptedMinion) {
    // Stiff limp pale fingers hanging down
    for (let f = -1; f <= 1; f++) {
      addBox(leftForearmPivot, 0.016, 0.085, 0.016, skinMat, f * 0.022, -0.36, 0.01, createdGeos);
    }
  }

  // Right Arm
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.26, 0.44, 0);
  torsoPivot.add(rightArmPivot);
  addBox(rightArmPivot, 0.12, 0.28, 0.13, jacketMat, 0, -0.12, 0, createdGeos);
  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.26, 0);
  rightArmPivot.add(rightForearmPivot);
  addBox(rightForearmPivot, 0.105, 0.26, 0.11, darkFabricMat, 0, -0.12, 0, createdGeos);
  addBox(rightForearmPivot, 0.085, 0.1, 0.085, skinMat, 0, -0.28, 0.01, createdGeos);
  if (isCorruptedMinion) {
    for (let f = -1; f <= 1; f++) {
      addBox(rightForearmPivot, 0.016, 0.085, 0.016, skinMat, f * 0.022, -0.36, 0.01, createdGeos);
    }
  }

  let survivorFlashlightSpot: THREE.SpotLight | undefined;
  let survivorFlashlightBeam: THREE.Mesh | undefined;
  if (!isCorruptedMinion) {
    const flGroup = new THREE.Group();
    flGroup.position.set(0, -0.29, 0.05);
    flGroup.rotation.x = Math.PI * 0.85;
    rightForearmPivot.add(flGroup);
    addCyl(flGroup, 0.024, 0.024, 0.18, 8, metalMat, 0, 0.03, 0, createdGeos);
    addCyl(flGroup, 0.038, 0.026, 0.055, 8, metalMat, 0, 0.13, 0, createdGeos);
    const lensMat = makeBasic({ color: 0xfff3c4 }, createdMats);
    addCyl(flGroup, 0.032, 0.032, 0.012, 8, lensMat, 0, 0.16, 0, createdGeos);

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
  };
}

/**
 * WARDEN (V3.1.1 Uncanny Valley Redesign):
 * Tall, gaunt, rigor-mortis-stiff old Chinese dorm warden (~2.08m).
 * Bloated corpse-pale elder face with wide unblinking bloodshot eyes, tiny pinpoint pupils,
 * ear-to-ear frozen smile, crooked peaked cap, pale gaunt long fingers carrying rusted keys,
 * iron breaker rod & ONE realistic dim pale-white old metal flashlight (WL-15).
 * ZERO glowing red eyes, ZERO electric sparks, ZERO red aura lights!
 */
function buildWarden(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const coatMat = makeStandard({ map: tex.wardenCoat, roughness: 0.92 }, createdMats);
  const darkPantsMat = makeStandard({ color: 0x181f29, roughness: 0.94 }, createdMats);
  const shoeMat = makeStandard({ color: 0x161414, roughness: 0.85 }, createdMats);
  const paleSkinMat = makeStandard({ color: 0xc8c0b2, roughness: 0.82 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.wardenFace, roughness: 0.8 }, createdMats);
  const capMat = makeStandard({ map: tex.wardenCap, roughness: 0.88 }, createdMats);
  const rustMat = makeStandard({ map: tex.rustMetal, roughness: 0.62, metalness: 0.55 }, createdMats);
  const shirtMat = makeStandard({ color: 0x9b9584, roughness: 0.9 }, createdMats);
  const redBandMat = makeStandard({ color: 0x6b2222, roughness: 0.88 }, createdMats);
  const hairMat = makeStandard({ color: 0x4c4a46, roughness: 0.94 }, createdMats); // Thinning grey elder hair

  // Tall, gaunt pelvis at y = 1.02
  addBox(bodyPivot, 0.39, 0.17, 0.24, darkPantsMat, 0, 1.02, 0, createdGeos);

  // Stiff tall gaunt legs
  const makeWardenLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.12, 0.98, 0);
    bodyPivot.add(legPivot);
    addBox(legPivot, 0.145, 0.5, 0.16, darkPantsMat, 0, -0.25, 0, createdGeos);
    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.5, 0);
    legPivot.add(shinPivot);
    addBox(shinPivot, 0.125, 0.43, 0.135, darkPantsMat, 0, -0.215, 0, createdGeos);
    addBox(shinPivot, 0.135, 0.08, 0.27, shoeMat, 0, -0.44, 0.05, createdGeos);
    return { legPivot, shinPivot };
  };
  const leftLeg = makeWardenLeg(-1);
  const rightLeg = makeWardenLeg(1);

  // Narrower, unnaturally tall & rigid torso (no bulky superhero boss shoulders!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.1, 0);
  bodyPivot.add(torsoPivot);

  addBox(torsoPivot, 0.44, 0.62, 0.25, coatMat, 0, 0.31, 0, createdGeos);
  // Stiff slightly sloped narrow shoulders
  addBox(torsoPivot, 0.5, 0.12, 0.25, coatMat, 0, 0.58, 0, createdGeos);
  // Faded old shirt collar & lapel flaps
  addBox(torsoPivot, 0.22, 0.08, 0.22, shirtMat, 0, 0.65, 0.01, createdGeos);
  addBox(torsoPivot, 0.08, 0.22, 0.03, coatMat, -0.1, 0.52, 0.13, createdGeos);
  addBox(torsoPivot, 0.08, 0.22, 0.03, coatMat, 0.1, 0.52, 0.13, createdGeos);
  // Hanging faded coat skirt panels
  addBox(torsoPivot, 0.21, 0.34, 0.04, coatMat, -0.12, -0.12, 0.12, createdGeos);
  addBox(torsoPivot, 0.21, 0.34, 0.04, coatMat, 0.12, -0.12, 0.12, createdGeos);
  addBox(torsoPivot, 0.43, 0.36, 0.04, coatMat, 0, -0.13, -0.12, createdGeos);
  // Worn dark belt & dull buckle
  addBox(torsoPivot, 0.46, 0.06, 0.27, shoeMat, 0, 0.04, 0, createdGeos);
  addBox(torsoPivot, 0.07, 0.075, 0.03, rustMat, 0, 0.04, 0.145, createdGeos);

  // Slightly elongated stiff neck with subtle unnatural tilt
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.65, 0.02);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.06, 0.072, 0.15, 8, paleSkinMat, 0, 0.07, 0, createdGeos);

  // Bloated pale elder head with staring bloodshot eyes & ear-to-ear rigid grin!
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.13, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, paleSkinMat);
  addBox(headPivot, 0.26, 0.31, 0.25, headMats, 0, 0.155, 0, createdGeos);
  // Thinning grey elder hair around temples & back under cap
  addBox(headPivot, 0.27, 0.12, 0.05, hairMat, 0, 0.18, -0.12, createdGeos);
  addBox(headPivot, 0.035, 0.11, 0.16, hairMat, -0.135, 0.19, -0.02, createdGeos);
  addBox(headPivot, 0.035, 0.11, 0.16, hairMat, 0.135, 0.19, -0.02, createdGeos);
  // Subtle protruding pale ears
  addBox(headPivot, 0.03, 0.08, 0.04, paleSkinMat, -0.14, 0.15, 0.01, createdGeos);
  addBox(headPivot, 0.03, 0.08, 0.04, paleSkinMat, 0.14, 0.15, 0.01, createdGeos);

  // Slightly crooked weathered dorm security peaked cap (total height ~2.08m)
  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.3, 0);
  capGroup.rotation.z = -0.09;
  capGroup.rotation.x = -0.04;
  headPivot.add(capGroup);
  addCyl(capGroup, 0.175, 0.148, 0.095, 10, capMat, 0, 0.05, -0.01, createdGeos);
  addBox(capGroup, 0.25, 0.022, 0.14, shoeMat, 0, 0.005, 0.13, createdGeos);
  addBox(capGroup, 0.045, 0.045, 0.018, redBandMat, 0, 0.055, 0.15, createdGeos);

  // Left Gaunt Arm + Faded Red Dorm Patrol Armband + Pale Long Fingers + Rusted Iron Keys
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.28, 0.56, 0);
  torsoPivot.add(leftArmPivot);
  addBox(leftArmPivot, 0.12, 0.39, 0.13, coatMat, 0, -0.18, 0, createdGeos);
  addBox(leftArmPivot, 0.132, 0.09, 0.142, redBandMat, 0, -0.14, 0, createdGeos);
  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.37, 0);
  leftArmPivot.add(leftForearmPivot);
  addBox(leftForearmPivot, 0.105, 0.34, 0.11, coatMat, 0, -0.15, 0, createdGeos);
  // Gaunt pale hand & 4 long thin fingers
  addBox(leftForearmPivot, 0.085, 0.1, 0.055, paleSkinMat, 0, -0.35, 0.01, createdGeos);
  for (let f = 0; f < 4; f++) {
    addBox(leftForearmPivot, 0.015, 0.11, 0.015, paleSkinMat, (f - 1.5) * 0.021, -0.44, 0.02, createdGeos).rotation.x = 0.22;
  }

  // Heavy realistic rusted keyring & iron chain links
  const wardenKeyChain = new THREE.Group();
  wardenKeyChain.position.set(0, -0.42, 0.04);
  leftForearmPivot.add(wardenKeyChain);
  const ringGeo = new THREE.TorusGeometry(0.058, 0.012, 6, 12);
  createdGeos.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, rustMat);
  ringMesh.position.y = -0.05;
  wardenKeyChain.add(ringMesh);
  for (let i = 0; i < 5; i++) {
    const angle = (i - 2) * 0.22;
    const keyShaft = addBox(
      wardenKeyChain,
      0.015,
      0.14 + (i % 2) * 0.035,
      0.012,
      rustMat,
      Math.sin(angle) * 0.05,
      -0.16,
      Math.cos(angle) * 0.025,
      createdGeos,
    );
    keyShaft.rotation.z = angle * 0.55;
  }
  for (let c = 0; c < 4; c++) {
    const link = addBox(wardenKeyChain, 0.028, 0.075, 0.016, rustMat, -0.035, -0.14 - c * 0.08, -0.015, createdGeos);
    link.rotation.y = c % 2 === 0 ? 0 : Math.PI / 2;
  }

  // Right Gaunt Arm + Heavy Rusted Iron Breaker Rod + Realistic Old Pale-White Metal Flashlight (WL-15)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.28, 0.56, 0);
  torsoPivot.add(rightArmPivot);
  addBox(rightArmPivot, 0.12, 0.39, 0.13, coatMat, 0, -0.18, 0, createdGeos);
  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.37, 0);
  rightArmPivot.add(rightForearmPivot);
  addBox(rightForearmPivot, 0.105, 0.34, 0.11, coatMat, 0, -0.15, 0, createdGeos);
  addBox(rightForearmPivot, 0.085, 0.1, 0.055, paleSkinMat, 0, -0.35, 0.01, createdGeos);
  for (let f = 0; f < 4; f++) {
    addBox(rightForearmPivot, 0.015, 0.1, 0.015, paleSkinMat, (f - 1.5) * 0.021, -0.42, 0.025, createdGeos).rotation.x = 0.5;
  }

  // Realistic vintage iron flashlight (dim cold-white light, zero red RPG lantern, zero sparks!)
  const toolGroup = new THREE.Group();
  toolGroup.position.set(0, -0.37, 0.08);
  rightForearmPivot.add(toolGroup);
  addCyl(toolGroup, 0.026, 0.028, 0.24, 8, rustMat, 0, 0, 0.06, createdGeos).rotation.x = Math.PI / 2;
  addCyl(toolGroup, 0.044, 0.03, 0.06, 8, rustMat, 0, 0, 0.19, createdGeos).rotation.x = Math.PI / 2;
  const paleLensMat = makeStandard(
    { color: 0xdce4ee, emissive: 0xcbd5e1, emissiveIntensity: 0.45, roughness: 0.3 },
    createdMats,
  );
  const lens = addCyl(toolGroup, 0.038, 0.038, 0.012, 8, paleLensMat, 0, 0, 0.222, createdGeos);
  lens.rotation.x = Math.PI / 2;

  // Heavy rusted iron breaker rod / crowbar clamped beneath hand
  addCyl(toolGroup, 0.015, 0.016, 0.62, 6, rustMat, 0.025, -0.05, 0.18, createdGeos).rotation.x = Math.PI * 0.44;
  addBox(toolGroup, 0.028, 0.07, 0.08, rustMat, 0.025, -0.09, 0.48, createdGeos);

  // Subtle realistic dim pale-white beam (WL-15: only realistic prop light among monsters)
  const beamGeo = new THREE.ConeGeometry(0.38, 1.85, 12, 1, true);
  createdGeos.push(beamGeo);
  const beamMat = makeBasic(
    {
      color: 0xdce6f2,
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
    },
    createdMats,
  );
  const wardenFlashlightBeam = new THREE.Mesh(beamGeo, beamMat);
  wardenFlashlightBeam.position.set(0, 0, 1.15);
  wardenFlashlightBeam.rotation.x = -Math.PI / 2;
  toolGroup.add(wardenFlashlightBeam);

  const wardenFlashlightSpot = new THREE.SpotLight(0xe5eef8, 2.8, 7.0, Math.PI / 5.5, 0.6, 1.5);
  wardenFlashlightSpot.position.set(0, 0, 0.23);
  const flTarget = new THREE.Object3D();
  flTarget.position.set(0, -0.1, 3.0);
  toolGroup.add(wardenFlashlightSpot, flTarget);
  wardenFlashlightSpot.target = flTarget;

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
    leftLegPivot: leftLeg.legPivot,
    leftShinPivot: leftLeg.shinPivot,
    rightLegPivot: rightLeg.legPivot,
    rightShinPivot: rightLeg.shinPivot,
    wardenKeyChain,
    wardenFlashlightSpot,
    wardenFlashlightBeam,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

/**
 * 404 MIMIC (PRESERVED INTACT — User praised its strong Uncanny Valley effect!)
 */
function buildMimic(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disguiseBuilt = buildSurvivorBody(tex, createdGeos, createdMats, false);
  const mimicDisguiseGroup = disguiseBuilt.bodyPivot;
  mimicDisguiseGroup.visible = false;
  bodyPivot.add(mimicDisguiseGroup);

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

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.12, 0);
  mimicRevealGroup.add(torsoPivot);
  addBox(torsoPivot, 0.36, 0.58, 0.21, uniformMat, 0, 0.29, 0, createdGeos);
  addBox(torsoPivot, 0.44, 0.13, 0.22, uniformMat, 0, 0.54, 0, createdGeos);
  addBox(torsoPivot, 0.12, 0.2, 0.03, uniformMat, -0.14, -0.06, 0.1, createdGeos);
  addBox(torsoPivot, 0.1, 0.24, 0.03, uniformMat, 0.13, -0.08, 0.1, createdGeos);

  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.6, 0.02);
  neckPivot.rotation.z = 0.68;
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.052, 0.068, 0.2, 8, paleFleshMat, 0, 0.09, 0, createdGeos);
  addCyl(neckPivot, 0.014, 0.018, 0.2, 6, gumMat, -0.045, 0.09, 0.025, createdGeos);
  addCyl(neckPivot, 0.014, 0.018, 0.2, 6, gumMat, 0.045, 0.09, 0.025, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.18, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, paleFleshMat);
  addBox(headPivot, 0.23, 0.26, 0.24, headMats, 0, 0.15, 0, createdGeos);
  addBox(headPivot, 0.245, 0.07, 0.25, darkHairMat, 0, 0.275, -0.01, createdGeos);
  addBox(headPivot, 0.23, 0.14, 0.05, darkHairMat, 0, 0.18, -0.12, createdGeos);
  const eerieEye = makeBasic({ color: 0xfef08a }, createdMats);
  addBox(headPivot, 0.022, 0.022, 0.016, eerieEye, -0.055, 0.2, 0.124, createdGeos);
  addBox(headPivot, 0.018, 0.018, 0.016, eerieEye, 0.052, 0.17, 0.124, createdGeos);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.06, 0.02);
  headPivot.add(jawPivot);
  addBox(jawPivot, 0.18, 0.09, 0.18, paleFleshMat, 0, -0.05, 0.02, createdGeos);
  addBox(jawPivot, 0.15, 0.06, 0.14, gumMat, 0, -0.01, 0.04, createdGeos);
  for (let t = -2; t <= 2; t++) {
    addBox(jawPivot, 0.016, 0.036, 0.016, toothMat, t * 0.03, 0.015, 0.1, createdGeos);
  }

  const mimicClaws: THREE.Object3D[] = [];
  const makeMimicArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.25, 0.54, 0);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.095, 0.48, 0.1, uniformMat, 0, -0.22, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.46, 0);
    armPivot.add(forearmPivot);
    addBox(forearmPivot, 0.08, 0.16, 0.085, uniformMat, 0, -0.07, 0, createdGeos);
    addBox(forearmPivot, 0.068, 0.36, 0.072, paleFleshMat, 0, -0.32, 0, createdGeos);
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

/**
 * WRAITH (V3.1.1 Uncanny Valley Redesign):
 * Grounded barefoot waterlogged washroom apparition (~1.74m).
 * Thick clumped wet black hair COMPLETELY masks the entire upper half of the face (ZERO eyes!).
 * Only the bloated dead-white lower face with an impossibly wide, torn upward frozen grin peeks out underneath!
 * ZERO floating, ZERO spinning crystals, ZERO floor magic circle, ZERO glowing blue lights!
 */
function buildWraith(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  // Grounded barefoot on floor (y = 0) — NO floating!
  root.add(bodyPivot);

  const gownMat = makeStandard({ map: tex.wraithGown, roughness: 0.88, side: THREE.DoubleSide }, createdMats);
  const bloatedSkinMat = makeStandard({ color: 0xc5cfcd, roughness: 0.72 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.wraithFace, roughness: 0.72 }, createdMats);
  const hairMat = makeStandard(
    { map: tex.wraithHair, transparent: true, alphaTest: 0.28, side: THREE.DoubleSide, roughness: 0.65 },
    createdMats,
  );
  const hairCrownMat = makeStandard({ color: 0x090b0e, roughness: 0.7 }, createdMats);
  const gumMat = makeStandard({ color: 0x421822, roughness: 0.65 }, createdMats);
  const toothMat = makeStandard({ color: 0xe4eae6, roughness: 0.5 }, createdMats);

  // Grounded bare pale drowned legs & feet (visible below wet clingy hem)
  const makeBarefootLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.095, 0.82, 0);
    bodyPivot.add(legPivot);
    addBox(legPivot, 0.1, 0.4, 0.11, bloatedSkinMat, 0, -0.2, 0, createdGeos);
    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.4, 0);
    legPivot.add(shinPivot);
    addBox(shinPivot, 0.085, 0.37, 0.095, bloatedSkinMat, 0, -0.185, 0, createdGeos);
    // Bare pale waterlogged foot + 3 curled toes touching floor
    addBox(shinPivot, 0.09, 0.045, 0.21, bloatedSkinMat, 0, -0.395, 0.045, createdGeos);
    for (let t = -1; t <= 1; t++) {
      addBox(shinPivot, 0.02, 0.024, 0.05, bloatedSkinMat, t * 0.026, -0.405, 0.16, createdGeos);
    }
    return { legPivot, shinPivot };
  };
  const leftLeg = makeBarefootLeg(-1);
  const rightLeg = makeBarefootLeg(1);

  // Slightly hunched slender torso in soaking-wet clinging dorm nightgown
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.86, 0);
  bodyPivot.add(torsoPivot);

  addCyl(torsoPivot, 0.15, 0.21, 0.56, 10, gownMat, 0, 0.28, 0, createdGeos);
  // Clinging narrow hunched shoulders
  addBox(torsoPivot, 0.38, 0.1, 0.18, gownMat, 0, 0.52, 0.01, createdGeos);
  // Clinging drenched skirt hanging down to ankles
  addCyl(torsoPivot, 0.2, 0.26, 0.68, 10, gownMat, 0, -0.32, 0, createdGeos);
  // 6 wet ragged hem folds clinging around shins
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const strip = addBox(
      torsoPivot,
      0.11,
      0.24,
      0.018,
      gownMat,
      Math.cos(a) * 0.22,
      -0.68,
      Math.sin(a) * 0.22,
      createdGeos,
    );
    strip.rotation.y = -a + Math.PI / 2;
  }

  // Pale thin neck + bloated dead-white lower face with extreme rigid grin hidden under dense wet hair!
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.57, 0.02);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.046, 0.056, 0.12, 8, bloatedSkinMat, 0, 0.055, 0, createdGeos);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.11, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, bloatedSkinMat);
  addBox(headPivot, 0.23, 0.26, 0.23, headMats, 0, 0.13, 0, createdGeos);

  // Subtle hinged grinning jaw so the frozen smile can creak slightly wider when chasing/twitching
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.05, 0.02);
  headPivot.add(jawPivot);
  addBox(jawPivot, 0.18, 0.06, 0.17, bloatedSkinMat, 0, -0.035, 0.02, createdGeos);
  addBox(jawPivot, 0.16, 0.045, 0.13, gumMat, 0, -0.005, 0.04, createdGeos);
  for (let t = -2; t <= 2; t++) {
    addBox(jawPivot, 0.016, 0.028, 0.014, toothMat, t * 0.03, 0.012, 0.1, createdGeos);
  }

  // Dense wet black hair crown + 10 heavy clumped curtains COMPLETELY masking upper face (0 eyes visible!)
  addBox(headPivot, 0.255, 0.085, 0.255, hairCrownMat, 0, 0.245, -0.005, createdGeos);
  const wraithHairPanels: THREE.Object3D[] = [];
  const hairSpecs: Array<{ w: number; h: number; x: number; y: number; z: number; ry: number; rx: number }> = [
    // Solid overlapping front wet bangs covering forehead, eyes, and nose bridge completely, stopping just above the huge grin!
    { w: 0.24, h: 0.165, x: 0, y: 0.185, z: 0.124, ry: 0, rx: -0.04 },
    { w: 0.11, h: 0.21, x: -0.085, y: 0.155, z: 0.128, ry: -0.1, rx: -0.03 },
    { w: 0.11, h: 0.21, x: 0.085, y: 0.155, z: 0.128, ry: 0.1, rx: -0.03 },
    { w: 0.09, h: 0.18, x: -0.02, y: 0.17, z: 0.131, ry: 0.02, rx: -0.04 },
    { w: 0.09, h: 0.18, x: 0.03, y: 0.168, z: 0.13, ry: -0.02, rx: -0.04 },
    // Side framing wet locks hanging down past shoulders
    { w: 0.23, h: 0.72, x: -0.132, y: -0.08, z: 0, ry: -Math.PI / 2, rx: 0 },
    { w: 0.23, h: 0.72, x: 0.132, y: -0.08, z: 0, ry: Math.PI / 2, rx: 0 },
    // Heavy drenched back hair reaching past waist
    { w: 0.29, h: 0.98, x: 0, y: -0.22, z: -0.124, ry: Math.PI, rx: 0.06 },
    { w: 0.18, h: 0.86, x: -0.095, y: -0.17, z: -0.102, ry: Math.PI - 0.34, rx: 0.05 },
    { w: 0.18, h: 0.86, x: 0.095, y: -0.17, z: -0.102, ry: Math.PI + 0.34, rx: 0.05 },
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

  // Clinging wet-sleeve arms + bloated pale hands with 4 unnaturally backward-bent fingers each
  const wraithFingers: THREE.Object3D[] = [];
  const makeWraithArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.21, 0.5, 0.01);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.1, 0.3, 0.11, gownMat, 0, -0.14, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.28, 0);
    armPivot.add(forearmPivot);
    addBox(forearmPivot, 0.105, 0.22, 0.12, gownMat, 0, -0.1, 0, createdGeos);
    addBox(forearmPivot, 0.068, 0.11, 0.05, bloatedSkinMat, 0, -0.25, 0.01, createdGeos);
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Group();
      finger.position.set((f - 1.5) * 0.019, -0.31, 0.01);
      finger.rotation.z = (f - 1.5) * 0.1;
      finger.rotation.x = -0.38; // Hyper-extended backward-bent drowned fingers!
      forearmPivot.add(finger);
      addBox(finger, 0.014, 0.115, 0.014, bloatedSkinMat, 0, -0.055, 0, createdGeos);
      wraithFingers.push(finger);
    }
    return { armPivot, forearmPivot };
  };
  const leftArm = makeWraithArm(-1);
  const rightArm = makeWraithArm(1);

  return {
    archetype: 'wraith',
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
    wraithHairPanels,
    wraithFingers,
    meshCount: countMeshes(root),
    dispose: () => {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

/**
 * BLIND (V3.1.1 Uncanny Valley Redesign):
 * Starving, unsettlingly gaunt deformed humanoid (~1.94m) wearing a tattered dirty Chinese school PE tracksuit.
 * Smooth pale human skin fused completely shut over deeply sunken eyeless orbits (NO eyes, NO alien bat ears,
 * NO bone spikes, NO red sonar ring!).
 * Overly long thin pale neck cocking violently sideways to listen, human ears, mouth torn ear-to-ear
 * (clamped into a dark razor slit at rest, ripping wide open with tight human teeth during chase/skill),
 * subtle reverse-angled marionette elbows & knees!
 */
function buildBlind(
  tex: CharacterTexturePack,
  createdGeos: THREE.BufferGeometry[],
  createdMats: THREE.Material[],
): DetailedCharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const uniformMat = makeStandard({ map: tex.blindUniform, roughness: 0.92 }, createdMats);
  const pantsMat = makeStandard({ map: tex.survivorJeans, color: 0x626066, roughness: 0.94 }, createdMats);
  const skinMat = makeStandard({ map: tex.blindSkin, roughness: 0.82 }, createdMats);
  const faceFrontMat = makeStandard({ map: tex.blindFace, roughness: 0.8 }, createdMats);
  const hairMat = makeStandard({ color: 0x1a1716, roughness: 0.94 }, createdMats);
  const gumMat = makeStandard({ color: 0x4d1018, roughness: 0.68 }, createdMats);
  const toothMat = makeStandard({ color: 0xdfd8c4, roughness: 0.55 }, createdMats);
  const shoeMat = makeStandard({ color: 0x262628, roughness: 0.92 }, createdMats);
  const soleMat = makeStandard({ color: 0x7b7870, roughness: 0.94 }, createdMats);

  // Gaunt narrow pelvis at y = 0.98
  addBox(bodyPivot, 0.3, 0.15, 0.18, pantsMat, 0, 0.98, 0, createdGeos);

  // Starving thin elongated legs with subtle unnerving knee angle & exposed pale bony ankles
  const makeGauntLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.1, 0.95, 0);
    bodyPivot.add(legPivot);
    addBox(legPivot, 0.105, 0.48, 0.11, pantsMat, 0, -0.24, 0, createdGeos);
    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.48, 0);
    legPivot.add(shinPivot);
    // Slightly too-short tattered pant cuff exposing gaunt pale ankle
    addBox(shinPivot, 0.09, 0.32, 0.095, pantsMat, 0, -0.16, 0, createdGeos);
    addBox(shinPivot, 0.068, 0.13, 0.072, skinMat, 0, -0.37, 0, createdGeos);
    // Scuffed old campus sneaker
    addBox(shinPivot, 0.105, 0.065, 0.23, shoeMat, 0, -0.44, 0.045, createdGeos);
    addBox(shinPivot, 0.11, 0.02, 0.24, soleMat, 0, -0.47, 0.045, createdGeos);
    return { legPivot, shinPivot };
  };
  const leftLeg = makeGauntLeg(-1);
  const rightLeg = makeGauntLeg(1);

  // Starving narrow hunched torso in torn dirty school PE tracksuit
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.04, 0);
  bodyPivot.add(torsoPivot);

  addBox(torsoPivot, 0.34, 0.54, 0.19, uniformMat, 0, 0.27, 0, createdGeos);
  // Narrow bony hunched shoulder blades poking against thin cloth
  addBox(torsoPivot, 0.4, 0.11, 0.2, uniformMat, 0, 0.51, 0.01, createdGeos);
  addBox(torsoPivot, 0.1, 0.16, 0.05, uniformMat, -0.09, 0.44, -0.11, createdGeos);
  addBox(torsoPivot, 0.1, 0.16, 0.05, uniformMat, 0.09, 0.44, -0.11, createdGeos);
  // Torn hanging shirt collar & hem tatters
  addBox(torsoPivot, 0.18, 0.06, 0.18, uniformMat, 0, 0.57, 0, createdGeos);
  addBox(torsoPivot, 0.11, 0.16, 0.025, uniformMat, -0.12, -0.05, 0.09, createdGeos);
  addBox(torsoPivot, 0.1, 0.19, 0.025, uniformMat, 0.11, -0.06, 0.09, createdGeos);

  // Unnaturally long thin pale neck (0.21m) with stretched tendons, cocking violently sideways to listen!
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.57, 0.02);
  torsoPivot.add(neckPivot);
  addCyl(neckPivot, 0.046, 0.058, 0.21, 8, skinMat, 0, 0.1, 0, createdGeos);
  addCyl(neckPivot, 0.012, 0.016, 0.2, 6, skinMat, -0.038, 0.1, 0.022, createdGeos);
  addCyl(neckPivot, 0.012, 0.016, 0.2, 6, skinMat, 0.038, 0.1, 0.022, createdGeos);

  // Smooth EYELESS pale human head + sculpted brow shadow ridges + realistic human ears + wide-splitting jaw!
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.19, 0);
  neckPivot.add(headPivot);
  const headMats = createFaceMaterialArray(faceFrontMat, skinMat);
  addBox(headPivot, 0.22, 0.26, 0.23, headMats, 0, 0.14, 0, createdGeos);
  // Subtle protruding orbital brow & cheekbone shadow ridges accentuating the hollow eyeless sockets
  addBox(headPivot, 0.21, 0.03, 0.025, skinMat, 0, 0.215, 0.118, createdGeos);
  addBox(headPivot, 0.065, 0.035, 0.022, skinMat, -0.072, 0.125, 0.115, createdGeos);
  addBox(headPivot, 0.065, 0.035, 0.022, skinMat, 0.072, 0.125, 0.115, createdGeos);
  // Slightly cupped human-flesh ears (NO alien horns or bone spikes!)
  addBox(headPivot, 0.032, 0.088, 0.042, skinMat, -0.122, 0.15, 0, createdGeos).rotation.y = 0.22;
  addBox(headPivot, 0.032, 0.088, 0.042, skinMat, 0.122, 0.15, 0, createdGeos).rotation.y = -0.22;
  // Sparse disheveled matted human hair patches
  addBox(headPivot, 0.23, 0.055, 0.235, hairMat, 0, 0.27, -0.01, createdGeos);
  addBox(headPivot, 0.22, 0.12, 0.045, hairMat, 0, 0.19, -0.115, createdGeos);
  addBox(headPivot, 0.04, 0.09, 0.13, hairMat, -0.11, 0.21, -0.04, createdGeos);

  // Separate hinged wide-splitting human jaw (tight slit at rest, snaps wide open on chase/skill!)
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.055, 0.02);
  headPivot.add(jawPivot);
  addBox(jawPivot, 0.19, 0.075, 0.18, skinMat, 0, -0.04, 0.02, createdGeos);
  addBox(jawPivot, 0.165, 0.055, 0.14, gumMat, 0, -0.005, 0.04, createdGeos);
  for (let t = -2.5; t <= 2.5; t += 1) {
    addBox(jawPivot, 0.014, 0.032, 0.014, toothMat, t * 0.027, 0.016, 0.1, createdGeos);
  }

  // Starving thin elongated arms with slightly inverted marionette elbow feel & long gaunt human fingers
  const blindFingers: THREE.Object3D[] = [];
  const makeGauntArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.225, 0.5, 0.01);
    torsoPivot.add(armPivot);
    addBox(armPivot, 0.085, 0.42, 0.09, uniformMat, 0, -0.2, 0, createdGeos);
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.4, 0);
    armPivot.add(forearmPivot);
    // Torn rolled sleeve exposing bony pale human forearm
    addBox(forearmPivot, 0.078, 0.14, 0.082, uniformMat, 0, -0.06, 0, createdGeos);
    addBox(forearmPivot, 0.06, 0.3, 0.064, skinMat, 0, -0.26, 0, createdGeos);
    addBox(forearmPivot, 0.075, 0.095, 0.042, skinMat, 0, -0.44, 0.01, createdGeos);
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Group();
      finger.position.set((f - 1.5) * 0.02, -0.49, 0.01);
      finger.rotation.z = (f - 1.5) * 0.1;
      forearmPivot.add(finger);
      addBox(finger, 0.013, 0.135 + (f === 1 || f === 2 ? 0.025 : 0), 0.013, skinMat, 0, -0.065, 0, createdGeos);
      blindFingers.push(finger);
    }
    return { armPivot, forearmPivot };
  };
  const leftArm = makeGauntArm(-1);
  const rightArm = makeGauntArm(1);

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
    blindFingers,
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

/**
 * Helper for jerky, halting rigor-mortis step cadence (pauses briefly at step apex).
 */
function rigorStepWave(phase: number): number {
  const s = Math.sin(phase);
  // Steepens transition & holds near extremes for eerie stiff halting stride
  return Math.sign(s) * Math.pow(Math.abs(s), 0.58);
}

export function updateDetailedCharacterRig(
  rig: DetailedCharacterRig,
  pose: CharacterPose,
  timeSec: number,
  options: CharacterAnimationOptions = {},
): void {
  const speed = pose === 'chase' ? 11.2 : pose === 'walk' ? 5.2 : pose === 'skill' ? 6.8 : 2.0;
  const stride = pose === 'chase' ? 0.68 : pose === 'walk' ? 0.44 : 0;
  const phase = timeSec * speed;

  // Reset shared baseline transforms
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

  if (rig.archetype === 'warden') {
    // Rigor-mortis stiff elder gait: eerily straight immobile torso + halting jerky legs + rare head nerve twitch!
    const jerkStep = stride > 0 ? rigorStepWave(phase) : 0;
    const nerveTwitch = Math.sin(timeSec * 19.3) > 0.9 ? Math.sin(timeSec * 67) * 0.14 : 0;
    rig.bodyPivot.position.y = stride > 0 ? Math.abs(jerkStep) * 0.045 : 0;
    // Unnaturally straight stiff back (barely tilts, like a waxwork corpse walking)
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.08 : 0.02;
    rig.torsoPivot.rotation.z = stride > 0 ? jerkStep * 0.035 : 0;
    // Slight unnatural neck tilt + staring dead forward + sudden nerve twitch
    rig.neckPivot.rotation.z = -0.14 + nerveTwitch;
    rig.headPivot.rotation.x = -0.05; // Slight chin-up unblinking stare
    rig.headPivot.rotation.y = Math.sin(timeSec * 0.85) * 0.09 + nerveTwitch * 0.6;

    rig.leftLegPivot.rotation.x = jerkStep * stride;
    rig.rightLegPivot.rotation.x = -jerkStep * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -jerkStep) * stride * 0.35; // Stiff knees
    rig.rightShinPivot.rotation.x = Math.max(0, jerkStep) * stride * 0.35;

    if (pose === 'skill') {
      // Stiff mechanical raise of iron breaker rod + flashlight
      const raise = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
      rig.rightArmPivot.rotation.x = -0.8 - raise * 1.15;
      rig.rightForearmPivot.rotation.x = -0.28;
      rig.leftArmPivot.rotation.x = -0.12;
      rig.leftArmPivot.rotation.z = -0.06;
    } else if (pose === 'chase') {
      rig.rightArmPivot.rotation.x = -0.95 + jerkStep * 0.2;
      rig.rightForearmPivot.rotation.x = -0.32;
      // Left arm hangs eerily stiff while dragging keys
      rig.leftArmPivot.rotation.x = -0.15 - jerkStep * 0.2;
    } else {
      // Arms hang unnaturally stiff while walking (rigor mortis!)
      rig.leftArmPivot.rotation.x = -jerkStep * stride * 0.18;
      rig.rightArmPivot.rotation.x = -0.42 + jerkStep * stride * 0.12;
      rig.rightForearmPivot.rotation.x = -0.35;
    }

    if (rig.wardenKeyChain) {
      rig.wardenKeyChain.rotation.z = jerkStep * (stride > 0 ? 0.32 : 0.04);
      rig.wardenKeyChain.rotation.x = Math.cos(phase) * (stride > 0 ? 0.18 : 0.03);
    }
    const flOn = options.flashlightOn ?? true;
    if (rig.wardenFlashlightSpot) rig.wardenFlashlightSpot.visible = flOn;
    if (rig.wardenFlashlightBeam) rig.wardenFlashlightBeam.visible = flOn;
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

    const twitch = Math.sin(timeSec * 29) > 0.82 ? Math.sin(timeSec * 73) * 0.16 : 0;
    rig.bodyPivot.position.y = stride > 0 ? Math.abs(Math.sin(phase)) * 0.055 : 0;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.26 : 0.08;
    rig.torsoPivot.rotation.z = Math.sin(timeSec * 2.1) * 0.05 + twitch * 0.3;

    rig.neckPivot.rotation.z = 0.68 + Math.sin(timeSec * 2.8) * 0.08 + twitch;
    rig.headPivot.rotation.y = Math.sin(timeSec * 1.7) * 0.22;
    if (rig.jawPivot) {
      const jawOpen =
        pose === 'chase' || pose === 'skill'
          ? 0.58 + Math.sin(timeSec * 14) * 0.14
          : 0.2 + Math.sin(timeSec * 3) * 0.08;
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
    // Grounded barefoot creepy shuffle + sudden violent neck/shoulder spasm twitches!
    const shuffle = stride > 0 ? rigorStepWave(phase * 0.85) : 0;
    const spasmTrigger = Math.sin(timeSec * 13.7) > 0.84;
    const spasm = spasmTrigger ? Math.sin(timeSec * 79) * 0.28 : 0;

    rig.bodyPivot.position.y = stride > 0 ? Math.abs(shuffle) * 0.025 : 0;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.28 : pose === 'skill' ? 0.2 : 0.12;
    rig.torsoPivot.rotation.z = -0.07 + (stride > 0 ? shuffle * 0.06 : 0) + spasm * 0.35;

    // Eerie tilted head with wet hair masking upper face; snaps sharply on spasm!
    rig.neckPivot.rotation.z = 0.28 + spasm * 1.15;
    rig.headPivot.rotation.x = pose === 'chase' ? -0.1 : 0.08; // Lifts chin slightly so the frozen grin gleams!
    rig.headPivot.rotation.y = Math.sin(timeSec * 1.1) * 0.1 + spasm * 0.5;

    if (rig.jawPivot) {
      // Frozen grin creaks wider when chasing or during skill spasm
      rig.jawPivot.rotation.x =
        pose === 'chase' || pose === 'skill'
          ? 0.28 + (spasmTrigger ? 0.18 : 0) + Math.sin(timeSec * 7) * 0.05
          : 0.05 + (spasmTrigger ? 0.14 : 0);
    }

    // Slow dragging barefoot steps
    const dragStride = stride * 0.65;
    rig.leftLegPivot.rotation.x = shuffle * dragStride;
    rig.rightLegPivot.rotation.x = -shuffle * dragStride;
    rig.leftShinPivot.rotation.x = Math.max(0, -shuffle) * dragStride * 0.45;
    rig.rightShinPivot.rotation.x = Math.max(0, shuffle) * dragStride * 0.45;

    if (pose === 'chase') {
      rig.leftArmPivot.rotation.x = -1.18 + Math.sin(phase) * 0.16;
      rig.rightArmPivot.rotation.x = -1.18 - Math.sin(phase) * 0.16;
      rig.leftArmPivot.rotation.z = -0.1;
      rig.rightArmPivot.rotation.z = 0.1;
      rig.leftForearmPivot.rotation.x = -0.18;
      rig.rightForearmPivot.rotation.x = -0.18;
    } else if (pose === 'skill') {
      rig.leftArmPivot.rotation.x = -0.78 + spasm * 0.5;
      rig.rightArmPivot.rotation.x = -0.92 - spasm * 0.5;
      rig.leftArmPivot.rotation.z = -0.22;
      rig.rightArmPivot.rotation.z = 0.22;
    } else {
      // Arms hang awkwardly slightly forward with dead stiffness
      rig.leftArmPivot.rotation.x = -0.18 - shuffle * dragStride * 0.25;
      rig.rightArmPivot.rotation.x = -0.18 + shuffle * dragStride * 0.25;
      rig.leftArmPivot.rotation.z = -0.06;
      rig.rightArmPivot.rotation.z = 0.06;
    }

    if (rig.wraithFingers) {
      rig.wraithFingers.forEach((f, idx) => {
        f.rotation.x = -0.38 + Math.sin(timeSec * 6.5 + idx * 1.4) * (spasmTrigger ? 0.25 : 0.08);
      });
    }
    return;
  }

  if (rig.archetype === 'blind') {
    // Uncanny blind listener: eerily still shivering + sudden sharp ear-cocking head snaps + jaw rips wide open on chase/skill!
    const shiver = Math.sin(timeSec * 37) * 0.015;
    // Discrete listening head-cock snapshots (snaps left/right and holds still like listening for footsteps!)
    const listenStep = Math.sin(timeSec * 1.25);
    const listenHold = Math.sign(listenStep) * Math.pow(Math.abs(listenStep), 0.35);

    rig.bodyPivot.position.y = stride > 0 ? Math.abs(Math.sin(phase)) * 0.065 : 0;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.34 : pose === 'skill' ? 0.18 : 0.14;
    rig.torsoPivot.rotation.z = shiver;

    if (pose === 'skill') {
      // Snaps head violently upright & rips jaw wide open shrieking!
      const shriekShake = Math.sin(timeSec * 42) * 0.09;
      rig.neckPivot.rotation.z = shriekShake;
      rig.neckPivot.rotation.x = -0.32;
      rig.headPivot.rotation.x = -0.24;
      rig.headPivot.rotation.y = shriekShake * 1.4;
    } else if (pose === 'chase') {
      rig.neckPivot.rotation.z = 0.22 * Math.sin(timeSec * 6);
      rig.neckPivot.rotation.x = -0.24;
      rig.headPivot.rotation.y = Math.sin(timeSec * 8) * 0.16;
    } else {
      // Unnatural 42-deg sideways listening tilt on elongated neck!
      rig.neckPivot.rotation.z = listenHold * 0.56 + shiver * 2;
      rig.neckPivot.rotation.x = -0.1;
      rig.headPivot.rotation.y = listenHold * 0.32;
    }

    if (rig.jawPivot) {
      // Clamped into sinister thin slit at rest; rips unnaturally wide open on chase/skill!
      rig.jawPivot.rotation.x =
        pose === 'skill'
          ? 0.68 + Math.sin(timeSec * 28) * 0.1
          : pose === 'chase'
            ? 0.48 + Math.sin(timeSec * 14) * 0.08
            : 0.02 + Math.max(0, Math.sin(timeSec * 9)) * 0.03;
    }

    // Lanky marionette stride with slightly inverted elbow bend
    rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
    rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.65;
    rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.65;

    if (pose === 'chase') {
      rig.leftArmPivot.rotation.x = -1.25 + Math.sin(phase) * 0.45;
      rig.rightArmPivot.rotation.x = -1.25 - Math.sin(phase) * 0.45;
      rig.leftForearmPivot.rotation.x = -0.25;
      rig.rightForearmPivot.rotation.x = -0.25;
    } else if (pose === 'skill') {
      rig.leftArmPivot.rotation.x = -0.55;
      rig.rightArmPivot.rotation.x = -0.55;
      rig.leftArmPivot.rotation.z = -0.42;
      rig.rightArmPivot.rotation.z = 0.42;
      // Subtle reverse-elbow marionette hyper-extension (+0.16 rad backward!)
      rig.leftForearmPivot.rotation.x = 0.16;
      rig.rightForearmPivot.rotation.x = 0.16;
    } else {
      rig.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.45 + 0.06;
      rig.rightArmPivot.rotation.x = Math.sin(phase) * stride * 0.45 + 0.06;
      rig.leftArmPivot.rotation.z = -0.09;
      rig.rightArmPivot.rotation.z = 0.09;
      // Subtle eerie hyper-extended marionette elbow bend
      rig.leftForearmPivot.rotation.x = 0.12;
      rig.rightForearmPivot.rotation.x = 0.12;
    }

    if (rig.blindFingers) {
      rig.blindFingers.forEach((f, i) => {
        f.rotation.x = 0.14 + Math.sin(timeSec * 12 + i * 1.7) * 0.16;
      });
    }
    return;
  }

  // Survivor (preserved) & Minion (Uncanny Valley roommate double!)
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

  if (isMinion) {
    // UNCANNY VALLEY ROOMMATE DOUBLE:
    // Frozen stiff torso, 30-deg locked crooked neck with occasional sudden snap-straight twitch,
    // and DEAD-LIMP HANGING ARMS that DO NOT SWING while walking!
    const stiffStep = stride > 0 ? rigorStepWave(phase) : 0;
    const snapStraight = Math.sin(timeSec * 7.3) > 0.92;
    const microTwitch = snapStraight ? -0.44 : Math.sin(timeSec * 31) > 0.9 ? 0.08 : 0;

    rig.bodyPivot.position.y = stride > 0 ? Math.abs(stiffStep) * 0.028 : 0;
    rig.torsoPivot.rotation.x = pose === 'chase' ? 0.14 : 0.03;
    // Locked 30° crooked neck (~0.52 rad) that occasionally twitches upright for a split second!
    rig.neckPivot.rotation.z = 0.52 + microTwitch;
    rig.headPivot.rotation.x = 0.1; // Eyes staring upward from under lowered brows!
    rig.headPivot.rotation.y = snapStraight ? 0 : Math.sin(timeSec * 0.9) * 0.06;

    if (pose === 'chase' || pose === 'skill') {
      // Stiff puppet-like lunge arms
      rig.leftArmPivot.rotation.x = -1.12;
      rig.rightArmPivot.rotation.x = -1.12;
      rig.leftArmPivot.rotation.z = -0.14;
      rig.rightArmPivot.rotation.z = 0.14;
    } else {
      // DEAD-LIMP hanging arms with ZERO natural human walking swing!
      rig.leftArmPivot.rotation.x = 0.04;
      rig.rightArmPivot.rotation.x = 0.04;
      rig.leftArmPivot.rotation.z = -0.03;
      rig.rightArmPivot.rotation.z = 0.03;
    }

    rig.leftLegPivot.rotation.x = stiffStep * stride;
    rig.rightLegPivot.rotation.x = -stiffStep * stride;
    rig.leftShinPivot.rotation.x = Math.max(0, -stiffStep) * stride * 0.42;
    rig.rightShinPivot.rotation.x = Math.max(0, stiffStep) * stride * 0.42;
    return;
  }

  // Normal Survivor (preserved!)
  const bob = stride > 0 ? Math.abs(Math.sin(phase)) * 0.05 : Math.sin(timeSec * 2.2) * 0.012;
  rig.bodyPivot.position.y = bob;
  rig.torsoPivot.rotation.x = pose === 'chase' ? 0.16 : 0.02;
  rig.headPivot.rotation.y = pose === 'skill' ? Math.sin(timeSec * 2.2) * 0.35 : Math.sin(timeSec * 1.1) * 0.08;
  rig.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.75;
  rig.rightArmPivot.rotation.x = pose === 'skill' ? -0.92 : -0.62 + Math.sin(phase) * stride * 0.2;
  rig.rightForearmPivot.rotation.x = -0.48;
  if (rig.survivorFlashlightSpot) rig.survivorFlashlightSpot.visible = flashlightOn;
  if (rig.survivorFlashlightBeam) rig.survivorFlashlightBeam.visible = flashlightOn;

  rig.leftLegPivot.rotation.x = Math.sin(phase) * stride;
  rig.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
  rig.leftShinPivot.rotation.x = Math.max(0, -Math.sin(phase)) * stride * 0.65;
  rig.rightShinPivot.rotation.x = Math.max(0, Math.sin(phase)) * stride * 0.65;
}
