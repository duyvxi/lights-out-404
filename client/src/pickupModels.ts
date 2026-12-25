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

    case 'alarm_clock': {
      // Retro crimson twin-bell mechanical alarm clock
      const redMetal = std(0xdc2626, 0x7f1d1d, 0.42, 0.45, 0.55);
      const chrome = std(0xd1d5db, 0x4b5563, 0.25, 0.25, 0.85);
      const dialMat = std(0xf8fafc, 0x94a3b8, 0.35, 0.8, 0.05);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 14), redMetal);
      body.rotation.x = Math.PI / 2;
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.098, 14), dialMat);
      dial.rotation.x = Math.PI / 2;
      const bellL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), chrome);
      bellL.position.set(-0.1, 0.14, 0);
      const bellR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), chrome);
      bellR.position.set(0.1, 0.14, 0);
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 6), chrome);
      legL.position.set(-0.08, -0.14, 0);
      legL.rotation.z = 0.35;
      const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 6), chrome);
      legR.position.set(0.08, -0.14, 0);
      legR.rotation.z = -0.35;
      g.add(body, dial, bellL, bellR, legL, legR);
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
