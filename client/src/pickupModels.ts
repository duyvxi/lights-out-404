import * as THREE from 'three';
import type { ItemType } from '../../shared/constants.js';
import type { WorldPickupSnapshot } from '../../shared/protocol.js';

/**
 * AC-64: Detailed multi-part 3D models for all 9 collectible world pickups
 * (6 survivor items + fuse + exit gate key + password note).
 * Uses subtle emissive highlights so pickups stay discoverable when flashlight sweeps dark rooms.
 */
export function createPickupVisual(
  kind: WorldPickupSnapshot['kind'],
  itemType?: ItemType,
): THREE.Group {
  const g = new THREE.Group();

  const std = (color: number, emissive = 0x000000, emissiveIntensity = 0.28, roughness = 0.65, metalness = 0.25) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness, metalness });

  // 1. Gate Key (vintage brass skeleton key: bow ring + shaft + double bit teeth)
  if (kind === 'key') {
    const brass = std(0xf5c542, 0x854d0e, 0.55, 0.35, 0.72);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.026, 6, 12), brass);
    bow.position.set(0, 0.14, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8), brass);
    shaft.position.set(0, -0.04, 0);
    const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, 0.024), brass);
    tooth1.position.set(0.05, -0.14, 0);
    const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.028, 0.024), brass);
    tooth2.position.set(0.04, -0.08, 0);
    g.add(bow, shaft, tooth1, tooth2);
    return g;
  }

  // 2. Password Note (folded dorm security cipher memo with red clip & dark lines)
  if (kind === 'password') {
    const paper = std(0xe2edf5, 0x38bdf8, 0.38, 0.85, 0.05);
    const ink = std(0x1e293b, 0x000000, 0, 0.9, 0);
    const clip = std(0xef4444, 0x7f1d1d, 0.4, 0.4, 0.5);
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.024), paper);
    sheet.rotation.z = -0.12;
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.022, 0.03), ink);
    line1.position.set(0, 0.07, 0);
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.03), ink);
    line2.position.set(-0.015, 0, 0);
    const line3 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.03), ink);
    line3.position.set(0, -0.07, 0);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.032), clip);
    badge.position.set(0.09, 0.14, 0);
    g.add(sheet, line1, line2, line3, badge);
    return g;
  }

  // 3. Fuse Cartridge (ceramic & copper industrial fuse with glowing amber indicator)
  if (kind === 'fuse') {
    const capMat = std(0xd97706, 0x92400e, 0.35, 0.32, 0.78);
    const coreMat = std(0xf97316, 0xea580c, 0.65, 0.4, 0.15);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 10), coreMat);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 10), capMat);
    capTop.position.y = 0.15;
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 10), capMat);
    capBot.position.y = -0.15;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 12), capMat);
    ring.rotation.x = Math.PI / 2;
    g.add(body, capTop, capBot, ring);
    return g;
  }

  // 4~9. All 6 Survivor Items
  switch (itemType) {
    case 'flash_bulb': {
      // Tactical strobe flashlight with bright xenon bezel
      const bodyMat = std(0x272d34, 0x111827, 0.1, 0.55, 0.55);
      const stripeMat = std(0xfacc15, 0xca8a04, 0.45, 0.5, 0.2);
      const lensMat = std(0xfef9c3, 0xfef08a, 0.85, 0.2, 0.1);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.26, 8), bodyMat);
      handle.rotation.z = Math.PI / 3;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.06, 0.1, 8), bodyMat);
      head.position.set(0.13, 0.08, 0);
      head.rotation.z = -Math.PI / 6;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), stripeMat);
      stripe.rotation.z = Math.PI / 3;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.02, 8), lensMat);
      lens.position.set(0.17, 0.11, 0);
      lens.rotation.z = -Math.PI / 6;
      g.add(handle, head, stripe, lens);
      return g;
    }

    case 'pistol': {
      // Retro blued-steel service pistol with wood grip, barrel, slide, sights & trigger guard
      const steel = std(0x2d343e, 0x0f172a, 0.25, 0.36, 0.78);
      const slideMat = std(0x475569, 0x1e293b, 0.32, 0.3, 0.85);
      const gripWood = std(0x6b3f23, 0x2e170a, 0.22, 0.78, 0.1);
      const sightMat = std(0xf87171, 0xdc2626, 0.65, 0.3, 0.2);

      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.085, 0.068), slideMat);
      slide.position.set(0.03, 0.06, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 8), steel);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(0.21, 0.068, 0);
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.048, 0.058), steel);
      receiver.position.set(0.01, 0.005, 0);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.165, 0.056), gripWood);
      grip.position.set(-0.085, -0.085, 0);
      grip.rotation.z = 0.22;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.022), steel);
      guard.position.set(0.015, -0.045, 0);
      const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.018), sightMat);
      frontSight.position.set(0.175, 0.112, 0);
      g.add(slide, barrel, receiver, grip, guard, frontSight);
      return g;
    }

    case 'energy_drink': {
      // Sleek metallic energy drink can with green/lime band
      const canMat = std(0x16a34a, 0x15803d, 0.45, 0.32, 0.65);
      const bandMat = std(0x86efac, 0x22c55e, 0.55, 0.4, 0.3);
      const rimMat = std(0xd4d8dc, 0x475569, 0.2, 0.25, 0.85);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 10), canMat);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.08, 10), bandMat);
      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.03, 10), rimMat);
      topRim.position.y = 0.15;
      const botRim = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.066, 0.025, 10), rimMat);
      botRim.position.y = -0.15;
      g.add(can, band, topRim, botRim);
      return g;
    }

    case 'door_bolt': {
      // Heavy forged iron slide-bolt latch bar with amber caution stripe
      const iron = std(0x475569, 0x1e293b, 0.25, 0.5, 0.72);
      const warn = std(0xf59e0b, 0xb45309, 0.45, 0.5, 0.3);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.04), iron);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.38, 8), warn);
      bar.rotation.z = Math.PI / 2;
      bar.position.z = 0.035;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.04), warn);
      handle.position.set(0.11, 0.04, 0.055);
      g.add(plate, bar, handle);
      return g;
    }

    case 'talisman': {
      // Yellow Daoist paper talisman strip with cinnabar red strokes & red string
      const paper = std(0xfacc15, 0xa16207, 0.5, 0.85, 0.05);
      const cinnabar = std(0xdc2626, 0x991b1b, 0.5, 0.75, 0.05);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.018), paper);
      const strokeV = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.25, 0.024), cinnabar);
      const strokeH1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.024), cinnabar);
      strokeH1.position.y = 0.08;
      const strokeH2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.024), cinnabar);
      strokeH2.position.y = -0.02;
      const strokeH3 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.024), cinnabar);
      strokeH3.position.y = -0.1;
      g.add(strip, strokeV, strokeH1, strokeH2, strokeH3);
      return g;
    }

    case 'battery':
    default: {
      // Chunky copper-top dry cell battery
      const blackCell = std(0x1f2429, 0x0f172a, 0.15, 0.55, 0.45);
      const copperTop = std(0xd97706, 0xb45309, 0.48, 0.35, 0.75);
      const silverNub = std(0xe2e8f0, 0x64748b, 0.35, 0.25, 0.85);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.19, 10), blackCell);
      body.position.y = -0.04;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.09, 10), copperTop);
      top.position.y = 0.095;
      const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.035, 8), silverNub);
      nub.position.y = 0.155;
      g.add(body, top, nub);
      return g;
    }
  }
}

export interface FirstPersonPistolRig {
  root: THREE.Group;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
}

/**
 * AC-78: Retro PS1-style first-person held pistol viewmodel mounted to the player camera (points along -Z).
 */
export function createFirstPersonPistolRig(): FirstPersonPistolRig {
  const root = new THREE.Group();

  const slideMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.36, metalness: 0.78 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.5, metalness: 0.65 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x5c341c, roughness: 0.82, metalness: 0.08 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.9, metalness: 0.04 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc9a389, roughness: 0.86, metalness: 0.02 });
  const sightMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

  // Forearm & gripping hand
  const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.24), sleeveMat);
  forearm.position.set(0.02, -0.14, 0.19);
  forearm.rotation.x = 0.16;
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.09), skinMat);
  hand.position.set(0, -0.085, 0.055);
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.06), skinMat);
  thumb.position.set(-0.038, -0.045, 0.04);

  // Pistol body oriented along -Z (pointing straight ahead)
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.27), slideMat);
  slide.position.set(0, 0.015, -0.055);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.036, 0.21), frameMat);
  frame.position.set(0, -0.028, -0.03);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 8), frameMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.21);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.135, 0.068), gripMat);
  grip.position.set(0, -0.092, 0.052);
  grip.rotation.x = 0.24;
  const triggerGuard = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.042, 0.064), frameMat);
  triggerGuard.position.set(0, -0.062, -0.015);
  const rearSightL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.014), slideMat);
  rearSightL.position.set(-0.017, 0.055, 0.065);
  const rearSightR = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 0.014), slideMat);
  rearSightR.position.set(0.017, 0.055, 0.065);
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.016, 0.014), sightMat);
  frontSight.position.set(0, 0.056, -0.178);

  // Emissive muzzle flash burst + point light (hidden unless firing)
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), flashMat);
  muzzleFlash.scale.set(0.95, 0.95, 2.2);
  muzzleFlash.position.set(0, 0.022, -0.29);
  muzzleFlash.visible = false;

  const muzzleLight = new THREE.PointLight(0xffb74d, 0, 12, 1.5);
  muzzleLight.position.set(0, 0.02, -0.32);

  root.add(
    forearm,
    hand,
    thumb,
    slide,
    frame,
    barrel,
    grip,
    triggerGuard,
    rearSightL,
    rearSightR,
    frontSight,
    muzzleFlash,
    muzzleLight,
  );
  root.visible = false;
  return { root, muzzleFlash, muzzleLight };
}

export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else {
        obj.material.dispose();
      }
    }
  });
}
