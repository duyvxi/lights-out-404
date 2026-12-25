import * as THREE from 'three';
import { DEFAULT_MAP_ID, FLOOR_HEIGHT, type MapId } from '../../shared/constants.js';
import { getMapData, type DormMapData, type WallMaterial } from '../../shared/mapData.js';
import type { GameStateSnapshot } from '../../shared/protocol.js';
import { createCharacterVisual, updateCharacterVisual, type CharacterVisual } from './characterMesh.js';
import { createRetroTexturePack, createSignpostTexture, type TexturePack } from './textures.js';

interface DoorMeshEntry {
  pivot: THREE.Group;
  boltBar: THREE.Mesh;
  isBlastShutter: boolean;
  baseY: number;
}

interface ExitGateMeshEntry {
  mesh: THREE.Mesh;
  closedCenterY: number;
}

export class DormSceneRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly playerFlashlight: THREE.SpotLight;
  readonly playerAmbient: THREE.PointLight;

  private tex: TexturePack;
  private currentMapId: MapId = DEFAULT_MAP_ID;
  private currentMap: DormMapData = getMapData(DEFAULT_MAP_ID);
  private worldGroup = new THREE.Group();

  private doorMeshes = new Map<string, DoorMeshEntry>();
  private panelLights = new Map<string, THREE.PointLight>();
  private pickupMeshes = new Map<string, THREE.Mesh>();
  private characterMeshes = new Map<string, CharacterVisual>();
  private radarMeshes: THREE.Mesh[] = [];
  private corridorLights: THREE.PointLight[] = [];
  private streetLights: THREE.PointLight[] = [];
  private beaconLights: THREE.PointLight[] = [];
  private spectralNodeRings: THREE.Mesh[] = [];
  private exitShutterMeshes: ExitGateMeshEntry[] = [];
  private fog: THREE.FogExp2;
  private hemiLight: THREE.HemisphereLight;
  private duskSunLight: THREE.DirectionalLight;
  private pixelScale = 0.62; // WL-01: intentional retro VHS resolution scaling

  constructor(canvas: HTMLCanvasElement, initialMapId: MapId = DEFAULT_MAP_ID) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6e5662);
    this.fog = new THREE.FogExp2(0x6e5662, 0.015);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 140);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.resize();

    // AC-43: Bright, clear dusk lighting (warm sunset sky + soft directional sun)
    this.hemiLight = new THREE.HemisphereLight(0xffe3c4, 0x6c6578, 1.55);
    this.scene.add(this.hemiLight);

    this.duskSunLight = new THREE.DirectionalLight(0xffbe86, 1.35);
    this.duskSunLight.position.set(-45, 36, 42);
    this.scene.add(this.duskSunLight);

    this.playerFlashlight = new THREE.SpotLight(0xfff4dc, 10.5, 32, Math.PI / 4.6, 0.45, 1.0);
    this.playerFlashlight.position.set(0.14, -0.1, 0);
    const target = new THREE.Object3D();
    target.position.set(0, -0.05, -8);
    this.camera.add(this.playerFlashlight, target);
    this.playerFlashlight.target = target;

    this.playerAmbient = new THREE.PointLight(0xfff1dc, 1.45, 18);
    this.camera.add(this.playerAmbient);
    this.scene.add(this.camera);

    this.tex = createRetroTexturePack();
    this.scene.add(this.worldGroup);
    this.loadMap(initialMapId);
  }

  resize(targetWidth?: number, targetHeight?: number): void {
    const parent = this.renderer.domElement.parentElement;
    const cssW = Math.max(
      1,
      Math.round(targetWidth ?? (parent && parent.clientWidth > 0 ? parent.clientWidth : window.innerWidth)),
    );
    const cssH = Math.max(
      1,
      Math.round(targetHeight ?? (parent && parent.clientHeight > 0 ? parent.clientHeight : window.innerHeight)),
    );
    const w = Math.max(320, Math.floor(cssW * this.pixelScale));
    const h = Math.max(180, Math.floor(cssH * this.pixelScale));
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  loadMap(mapId: MapId): void {
    if (this.worldGroup.children.length > 0 && this.currentMapId === mapId) {
      return;
    }
    this.currentMapId = mapId;
    this.currentMap = getMapData(mapId);

    // Clear previous map geometry cleanly
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.doorMeshes.clear();
    this.panelLights.clear();
    this.corridorLights = [];
    this.streetLights = [];
    this.beaconLights = [];
    this.spectralNodeRings = [];
    this.exitShutterMeshes = [];

    for (const m of this.pickupMeshes.values()) this.scene.remove(m);
    this.pickupMeshes.clear();
    for (const v of this.characterMeshes.values()) this.scene.remove(v.group);
    this.characterMeshes.clear();

    const bgHex = this.currentMap.isOutdoorCampus ? 0x6e5662 : 0x3e3a46;
    this.scene.background = new THREE.Color(bgHex);
    this.fog.color.setHex(bgHex);

    this.buildMapGeometry(this.currentMap);
  }

  private buildMapGeometry(map: DormMapData): void {
    const wallMat: Record<WallMaterial, THREE.Material> = {
      concrete: new THREE.MeshLambertMaterial({ map: this.tex.concreteWall }),
      tile: new THREE.MeshLambertMaterial({ map: this.tex.washroomTile }),
      dark_wood: new THREE.MeshLambertMaterial({ map: this.tex.darkWood }),
      iron: new THREE.MeshLambertMaterial({ map: this.tex.rustyIron }),
      blood_404: new THREE.MeshLambertMaterial({ map: this.tex.blood404Wall }),
      stair_wall: new THREE.MeshLambertMaterial({ map: this.tex.stairConcrete }),
      campus_wall: new THREE.MeshLambertMaterial({ map: this.tex.campusWall }),
      teaching_wall: new THREE.MeshLambertMaterial({ map: this.tex.teachingWall }),
      blackboard: new THREE.MeshLambertMaterial({ map: this.tex.blackboard }),
      canteen_tile: new THREE.MeshLambertMaterial({ map: this.tex.canteenTile }),
      boiler_rust: new THREE.MeshLambertMaterial({ map: this.tex.boilerRust }),
      glass_bridge: new THREE.MeshLambertMaterial({
        map: this.tex.glassBridge,
        transparent: true,
        opacity: 0.56,
      }),
      wood_desk: new THREE.MeshLambertMaterial({ map: this.tex.woodDesk }),
      hedge: new THREE.MeshLambertMaterial({ map: this.tex.hedge }),
    };

    const slabMat = {
      dorm_floor: new THREE.MeshLambertMaterial({ map: this.tex.dormFloor }),
      asphalt: new THREE.MeshLambertMaterial({ map: this.tex.asphalt }),
      ceiling: new THREE.MeshLambertMaterial({ map: this.tex.ceiling }),
      tile_floor: new THREE.MeshLambertMaterial({ map: this.tex.tileFloor }),
      boiler_floor: new THREE.MeshLambertMaterial({ map: this.tex.boilerFloor }),
      glass_floor: new THREE.MeshLambertMaterial({ map: this.tex.glassFloor }),
      teaching_floor: new THREE.MeshLambertMaterial({ map: this.tex.teachingFloor }),
    };

    // 1. Floor Slabs
    for (const s of map.floorSlabs) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s.maxX - s.minX, s.thickness, s.maxZ - s.minZ),
        slabMat[s.material],
      );
      m.position.set((s.minX + s.maxX) / 2, s.y - s.thickness / 2, (s.minZ + s.maxZ) / 2);
      this.worldGroup.add(m);
    }

    // 2. Ceiling Slabs
    for (const s of map.ceilingSlabs) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s.maxX - s.minX, s.thickness, s.maxZ - s.minZ),
        slabMat[s.material],
      );
      m.position.set((s.minX + s.maxX) / 2, s.y + s.thickness / 2, (s.minZ + s.maxZ) / 2);
      this.worldGroup.add(m);
    }

    // 3. Walls & Obstacles (desks, tables, half-height bathhouse dividers, perimeter walls)
    for (const w of map.walls) {
      const width = w.maxX - w.minX;
      const height = w.yMax - w.yMin;
      const depth = w.maxZ - w.minZ;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat[w.material]);
      mesh.position.set((w.minX + w.maxX) / 2, (w.yMin + w.yMax) / 2, (w.minZ + w.maxZ) / 2);
      this.worldGroup.add(mesh);
    }

    // 4. Multi-Floor 3D Stair Steps (supports X or Z axis, going UP or DOWN!)
    const stepMat = wallMat.stair_wall;
    const stepCount = 16;
    for (const ramp of map.stairs) {
      const baseMinY = Math.min(ramp.yStart, ramp.yEnd);
      const ySpan = Math.abs(ramp.yEnd - ramp.yStart);
      if (ramp.axis === 'Z') {
        const rw = ramp.maxX - ramp.minX;
        const cx = (ramp.minX + ramp.maxX) / 2;
        const stepLen = Math.abs(ramp.endCoord - ramp.startCoord) / stepCount;
        for (let i = 0; i < stepCount; i++) {
          const t = (i + 0.5) / stepCount;
          const zCenter = ramp.startCoord + (ramp.endCoord - ramp.startCoord) * t;
          const topY = ramp.yStart + (ramp.yEnd - ramp.yStart) * t;
          const h = Math.max(0.18, topY - baseMinY + 0.14);
          const step = new THREE.Mesh(new THREE.BoxGeometry(rw, h, stepLen + 0.05), stepMat);
          step.position.set(cx, baseMinY + h / 2 - 0.14, zCenter);
          this.worldGroup.add(step);
        }
      } else {
        const rd = ramp.maxZ - ramp.minZ;
        const cz = (ramp.minZ + ramp.maxZ) / 2;
        const stepLen = Math.abs(ramp.endCoord - ramp.startCoord) / stepCount;
        for (let i = 0; i < stepCount; i++) {
          const t = (i + 0.5) / stepCount;
          const xCenter = ramp.startCoord + (ramp.endCoord - ramp.startCoord) * t;
          const topY = ramp.yStart + (ramp.yEnd - ramp.yStart) * t;
          const h = Math.max(0.18, topY - baseMinY + 0.14);
          const step = new THREE.Mesh(new THREE.BoxGeometry(stepLen + 0.05, h, rd), stepMat);
          step.position.set(xCenter, baseMinY + h / 2 - 0.14, cz);
          this.worldGroup.add(step);
        }
      }
      void ySpan;
    }

    // 5. Doors & B1 Vertical Blast Shutters (handles EW & NS orientations!)
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const blastStripeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (const d of map.doors) {
      const baseY = d.floor * FLOOR_HEIGHT;
      const pivot = new THREE.Group();
      const isNS = d.orientation === 'NS';

      if (d.isBlastShutter) {
        // V2-05: Anchor blast shutter at B1 ceiling (baseY + 2.85 <= -0.75m) and roll up by scaling Y,
        // guaranteeing the open shutter NEVER protrudes upward through the 1F courtyard ground!
        const ceilingY = baseY + 2.85;
        pivot.position.set(d.x, ceilingY, d.z);
        const geo = isNS
          ? new THREE.BoxGeometry(0.24, 2.85, d.width)
          : new THREE.BoxGeometry(d.width, 2.85, 0.24);
        const leaf = new THREE.Mesh(geo, wallMat.iron);
        leaf.position.set(0, -1.425, 0);
        pivot.add(leaf);

        const stripeGeo = isNS
          ? new THREE.BoxGeometry(0.3, 0.22, d.width * 0.85)
          : new THREE.BoxGeometry(d.width * 0.85, 0.22, 0.3);
        const boltBar = new THREE.Mesh(stripeGeo, blastStripeMat);
        boltBar.position.set(0, -1.425, 0);
        pivot.add(boltBar);

        this.worldGroup.add(pivot);
        this.doorMeshes.set(d.id, { pivot, boltBar, isBlastShutter: true, baseY: ceilingY });
      } else {
        if (isNS) {
          pivot.position.set(d.x, baseY, d.z - d.width / 2);
        } else {
          pivot.position.set(d.x - d.width / 2, baseY, d.z);
        }
        const leafMat = d.isCellDoor
          ? wallMat.iron
          : d.roomId.includes('404')
            ? wallMat.blood_404
            : wallMat.dark_wood;
        const leafGeo = isNS
          ? new THREE.BoxGeometry(0.14, 2.38, d.width)
          : new THREE.BoxGeometry(d.width, 2.38, 0.14);
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.set(isNS ? 0 : d.width / 2, 1.19, isNS ? d.width / 2 : 0);
        pivot.add(leaf);

        const boltGeo = isNS
          ? new THREE.BoxGeometry(0.24, 0.12, d.width * 0.8)
          : new THREE.BoxGeometry(d.width * 0.8, 0.12, 0.24);
        const boltBar = new THREE.Mesh(boltGeo, boltMat);
        boltBar.position.set(isNS ? 0 : d.width / 2, 1.15, isNS ? d.width / 2 : 0);
        boltBar.visible = false;
        pivot.add(boltBar);

        this.worldGroup.add(pivot);
        this.doorMeshes.set(d.id, { pivot, boltBar, isBlastShutter: false, baseY });
      }
    }

    // 6. All Exit Shutter Gates (1 on classic, 2 linked on abandoned_campus!)
    for (const gate of map.exitGates) {
      const eg = gate.wallBox;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(eg.maxX - eg.minX, eg.yMax - eg.yMin, eg.maxZ - eg.minZ),
        wallMat.iron,
      );
      const closedCenterY = (eg.yMin + eg.yMax) / 2;
      mesh.position.set((eg.minX + eg.maxX) / 2, closedCenterY, (eg.minZ + eg.maxZ) / 2);
      this.worldGroup.add(mesh);
      this.exitShutterMeshes.push({ mesh, closedCenterY });

      // Glowing green control terminal next to each exit gate
      const ctrl = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 1.1, 0.55),
        new THREE.MeshLambertMaterial({ color: 0x163822 }),
      );
      ctrl.position.set(gate.controlPoint.x, gate.controlPoint.y + 0.55, gate.controlPoint.z);
      this.worldGroup.add(ctrl);
      const ctrlLight = new THREE.PointLight(0x22c55e, 1.5, 7);
      ctrlLight.position.set(gate.controlPoint.x, gate.controlPoint.y + 1.4, gate.controlPoint.z);
      this.worldGroup.add(ctrlLight);
    }

    // 7. Illuminated Campus Signposts
    for (const sg of map.signposts) {
      const signTex = createSignpostTexture(sg.text, sg.color);
      const signMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.56, 0.1),
        new THREE.MeshBasicMaterial({ map: signTex }),
      );
      signMesh.position.set(sg.x, sg.y, sg.z);
      signMesh.rotation.y = sg.yaw;
      this.worldGroup.add(signMesh);
    }

    // 8. Fixed 5-Second Campus Map Boards (with glowing amber lamp)
    const boardMat = new THREE.MeshBasicMaterial({ color: 0x3b4d3e });
    for (const b of map.mapBoards) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, 0.14), boardMat);
      frame.position.set(b.x, b.y + 1.45, b.z);
      frame.rotation.y = b.yaw;
      this.worldGroup.add(frame);
      const lamp = new THREE.PointLight(0xf59e0b, 1.8, 7);
      lamp.position.set(b.x, b.y + 2.1, b.z + 0.4);
      this.worldGroup.add(lamp);
    }

    // 9. Warden Terminal Desk
    const termMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.85, 0.6),
      new THREE.MeshLambertMaterial({ color: 0x1a2620 }),
    );
    termMesh.position.set(map.wardenTerminalPoint.x, map.wardenTerminalPoint.y + 0.43, map.wardenTerminalPoint.z);
    this.worldGroup.add(termMesh);
    const termGlow = new THREE.PointLight(0x4ade80, 1.3, 5.5);
    termGlow.position.set(map.wardenTerminalPoint.x, map.wardenTerminalPoint.y + 1.25, map.wardenTerminalPoint.z);
    this.worldGroup.add(termGlow);

    // 10. Hiding Spots (Wardrobes / Under-Bed / Lockers / Shower Stalls)
    const bedMat = new THREE.MeshLambertMaterial({ color: 0x45535c });
    const lockerMat = new THREE.MeshLambertMaterial({ color: 0x37474f });
    const curtainMat = new THREE.MeshLambertMaterial({ color: 0x7ea1a6, transparent: true, opacity: 0.72 });
    for (const h of map.hidingSpots) {
      if (h.kind === 'wardrobe') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.15, 0.85), wallMat.dark_wood);
        m.position.set(h.x, h.y + 1.08, h.z);
        this.worldGroup.add(m);
      } else if (h.kind === 'under_bed') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.0), bedMat);
        m.position.set(h.x, h.y + 0.72, h.z);
        this.worldGroup.add(m);
      } else if (h.kind === 'locker') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.75), lockerMat);
        m.position.set(h.x, h.y + 1.05, h.z);
        this.worldGroup.add(m);
      } else {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.85, 0.12), curtainMat);
        m.position.set(h.x, h.y + 0.95, h.z);
        this.worldGroup.add(m);
      }
    }

    // 11. 6 Spectral Nodes (Haunted Mirrors / B1 Manhole rings)
    const nodeMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
    });
    for (const sn of map.spectralNodes) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.7, 20), nodeMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sn.x, sn.y + 0.06, sn.z);
      this.worldGroup.add(ring);
      this.spectralNodeRings.push(ring);
    }

    // 12. Fuse Panel Boxes
    const panelBoxMat = new THREE.MeshLambertMaterial({ color: 0x262c30 });
    for (const fp of map.fusePanelSpots) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 0.3), panelBoxMat);
      box.position.set(fp.x, fp.y + 1.35, fp.z);
      this.worldGroup.add(box);
      const light = new THREE.PointLight(0xff2222, 0, 6.5);
      light.position.set(fp.x, fp.y + 1.5, fp.z);
      this.worldGroup.add(light);
      this.panelLights.set(fp.id, light);
    }

    // 13. Atmospheric Props (Signal Tower, Trees, Boilers, Specimen Tanks, Pipes, etc.)
    const darkBark = new THREE.MeshLambertMaterial({ color: 0x281f1a });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x101f14 });
    const specimenGlowMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.5 });
    const mistMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.22 });
    const beaconBulbMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });

    for (const pr of map.props) {
      if (pr.kind === 'tower') {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.75, 14.5, 6), wallMat.iron);
        mast.position.set(pr.x, pr.y + 7.25, pr.z);
        this.worldGroup.add(mast);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 10), beaconBulbMat);
        bulb.position.set(pr.x, pr.y + 14.6, pr.z);
        this.worldGroup.add(bulb);
      } else if (pr.kind === 'tree') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 4.2, 6), darkBark);
        trunk.position.set(pr.x, pr.y + 2.1, pr.z);
        const crown = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.4, 7), leafMat);
        crown.position.set(pr.x, pr.y + 5.2, pr.z);
        this.worldGroup.add(trunk, crown);
      } else if (pr.kind === 'hoop') {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 6), wallMat.iron);
        pole.position.set(pr.x, pr.y + 1.8, pr.z);
        const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.12), wallMat.concrete);
        board.position.set(pr.x, pr.y + 3.4, pr.z - 0.3);
        this.worldGroup.add(pole, board);
      } else if (pr.kind === 'monument') {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.8, 0.7), wallMat.stair_wall);
        pillar.position.set(pr.x, pr.y + 1.4, pr.z);
        this.worldGroup.add(pillar);
      } else if (pr.kind === 'boiler') {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.9, 12), wallMat.boiler_rust);
        drum.position.set(pr.x, pr.y + 1.45, pr.z);
        this.worldGroup.add(drum);
      } else if (pr.kind === 'specimen_tank') {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.2, 10), specimenGlowMat);
        tank.position.set(pr.x, pr.y + 1.15, pr.z);
        this.worldGroup.add(tank);
      } else if (pr.kind === 'freezer_mist') {
        const mist = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.2, 11.0), mistMat);
        mist.position.set(pr.x, pr.y + 0.6, pr.z);
        this.worldGroup.add(mist);
      } else if (pr.kind === 'steam_pipe') {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 8), wallMat.boiler_rust);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(pr.x, pr.y, pr.z);
        this.worldGroup.add(pipe);
      }
    }

    // 14. Lights (Corridor / Flickering Streetlamps / Static Accents / Signal Beacon)
    for (const ld of map.lights) {
      const pt = new THREE.PointLight(ld.color, ld.intensity, ld.distance);
      pt.position.set(ld.x, ld.y, ld.z);
      this.worldGroup.add(pt);
      if (ld.mode === 'corridor') {
        this.corridorLights.push(pt);
      } else if (ld.mode === 'street') {
        this.streetLights.push(pt);
      } else if (ld.mode === 'beacon') {
        this.beaconLights.push(pt);
      }
    }
  }

  syncAndRender(state: GameStateSnapshot, selfId: string, camYaw: number, camPitch: number, timeSec: number): void {
    if (state.mapId && state.mapId !== this.currentMapId) {
      this.loadMap(state.mapId);
    }

    const isBlackout =
      Boolean(state.blackoutActive) ||
      state.activeHorrorEvent?.type === 'BLACKOUT' ||
      (!state.lightsOn && state.phase !== 'POWER_OUT');
    const isFlicker = state.activeHorrorEvent?.type === 'FLICKER';
    const isFinalRed = state.phase === 'FINAL_ESCAPE';

    // AC-43: Bright clear dusk by default; readable deep-dusk floor during blackout / warden skill
    const normalBg = this.currentMap.isOutdoorCampus ? 0x6e5662 : 0x3e3a46;
    const blackoutBg = 0x242838;
    const activeBg = isBlackout ? blackoutBg : normalBg;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(activeBg);
    }
    this.fog.color.setHex(activeBg);
    this.hemiLight.intensity = isBlackout ? 0.68 : this.currentMap.isOutdoorCampus ? 1.55 : 1.45;
    this.duskSunLight.intensity = isBlackout ? 0.35 : this.currentMap.isOutdoorCampus ? 1.35 : 0.95;

    const me = state.players.find((p) => p.id === selfId);
    if (me) {
      const eyeH = me.hidingSpotId ? 1.05 : me.crouching ? 0.95 : 1.55;
      const walkBob = me.sprinting ? Math.sin(timeSec * 12) * 0.05 : 0;
      this.camera.position.set(me.x, me.y + eyeH + walkBob, me.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = camYaw;
      this.camera.rotation.x = camPitch;

      const baseFog = this.currentMap.isOutdoorCampus ? 0.013 : 0.022;
      const blackoutFog = this.currentMap.isOutdoorCampus ? 0.028 : 0.036;

      if (me.role === 'ghost' && me.ghostType === 'blind') {
        this.fog.density = 0.14;
        this.playerFlashlight.intensity = 2.6;
        this.playerAmbient.intensity = 0.85;
      } else if (me.role === 'ghost' || me.status === 'minion') {
        this.fog.density = isBlackout ? blackoutFog * 0.85 : baseFog;
        this.playerFlashlight.intensity = 4.2;
        this.playerFlashlight.color.setHex(me.status === 'minion' ? 0xff8a8a : 0xff5a5a);
        this.playerAmbient.intensity = 1.5;
      } else {
        this.fog.density = isBlackout ? blackoutFog : baseFog;
        this.playerFlashlight.color.setHex(0xfff4dc);
        const lowBattFlicker = (me.battery ?? 100) < 15 && Math.sin(timeSec * 32) > 0.3 ? 0.35 : 1.0;
        const eventSputter =
          isFlicker && Math.sin(timeSec * 38) > 0.45
            ? 0.45
            : isBlackout && Math.sin(timeSec * 19) > 0.72
              ? 0.55
              : 1.0;
        this.playerFlashlight.intensity = me.flashlightOn ? 10.5 * lowBattFlicker * eventSputter : 0;
        this.playerAmbient.intensity = isBlackout ? (me.flashlightOn ? 1.05 : 0.88) : me.flashlightOn ? 1.55 : 1.38;
      }
    }

    // Update doors & B1 vertical blast shutters
    for (const d of state.doors) {
      const entry = this.doorMeshes.get(d.id);
      if (!entry) continue;
      if (d.state === 'broken') {
        entry.pivot.visible = false;
      } else if (entry.isBlastShutter) {
        entry.pivot.visible = true;
        entry.pivot.position.y = entry.baseY;
        entry.pivot.scale.y = d.state === 'open' ? 0.14 : 1.0;
        entry.boltBar.visible = d.state === 'bolted';
      } else {
        entry.pivot.visible = true;
        entry.pivot.rotation.y = d.state === 'open' ? -Math.PI * 0.48 : 0;
        entry.boltBar.visible = d.state === 'bolted';
      }
    }

    // Animate ALL exit shutter gates upward during FINAL_ESCAPE
    const openProgress = state.finalGateOpen
      ? 1
      : state.phase === 'FINAL_ESCAPE'
        ? Math.max(0, 1 - state.finalGateTimer / 30)
        : 0;
    for (const eg of this.exitShutterMeshes) {
      eg.mesh.position.y = eg.closedCenterY + openProgress * 3.5;
    }

    // Pulse Spectral Node rings (brighter for Ghosts!)
    const isGhostViewer = me?.role === 'ghost';
    for (let i = 0; i < this.spectralNodeRings.length; i++) {
      const ring = this.spectralNodeRings[i];
      ring.visible = Boolean(isGhostViewer);
      if (isGhostViewer) {
        ring.scale.setScalar(0.95 + Math.sin(timeSec * 5 + i) * 0.16);
      }
    }

    // Update Fuse Panel lights
    for (const fp of state.fusePanels) {
      const light = this.panelLights.get(fp.id);
      if (!light) continue;
      if (!fp.active) {
        light.intensity = 0;
      } else if (fp.repaired) {
        light.color.setHex(0x22c55e);
        light.intensity = 2.2;
      } else {
        light.color.setHex(0xff2a2a);
        light.intensity = 1.8 + Math.sin(timeSec * 7) * 0.65;
      }
    }

    // Update Signal Tower Beacons, Streetlamps & Corridor Lights
    for (const b of this.beaconLights) {
      b.intensity = 2.6 + Math.sin(timeSec * 4.5) * 1.8;
    }

    for (let i = 0; i < this.streetLights.length; i++) {
      const l = this.streetLights[i];
      if (isFinalRed) {
        l.color.setHex(0xff3344);
        l.intensity = Math.sin(timeSec * 10 + i) > 0 ? 2.6 : 0.7;
      } else if (isBlackout) {
        l.color.setHex(0x8899bb);
        l.intensity = 0.55;
      } else {
        l.color.setHex(0xffd296);
        const sputter = isFlicker ? (Math.sin(timeSec * 28 + i * 5) > 0.35 ? 1.9 : 0.65) : 1.0;
        l.intensity = (state.lightsOn ? 2.2 : 1.7) * sputter;
      }
    }

    for (let i = 0; i < this.corridorLights.length; i++) {
      const l = this.corridorLights[i];
      if (isFinalRed) {
        l.color.setHex(0xff3344);
        l.intensity = Math.sin(timeSec * 10 + i) > 0 ? 2.4 : 0.65;
      } else if (isBlackout) {
        l.color.setHex(0x8a95b5);
        l.intensity = 0.5;
      } else if (state.lightsOn) {
        l.color.setHex(0xffe6b8);
        l.intensity = isFlicker ? (Math.sin(timeSec * 29 + i * 3) > 0.2 ? 1.9 : 0.7) : 1.9;
      } else {
        // Dusk natural light bleed inside hallways even before power is restored
        l.color.setHex(0xffe0ba);
        l.intensity = 1.15;
      }
    }

    // Update World Pickups
    const activePickupIds = new Set<string>();
    for (const pk of state.pickups) {
      activePickupIds.add(pk.id);
      let mesh = this.pickupMeshes.get(pk.id);
      if (!mesh) {
        const color =
          pk.kind === 'key'
            ? 0xfacc15
            : pk.kind === 'password'
              ? 0x38bdf8
              : pk.kind === 'fuse'
                ? 0xf97316
                : 0x4ade80;
        const geo =
          pk.kind === 'key'
            ? new THREE.OctahedronGeometry(0.24)
            : pk.kind === 'fuse'
              ? new THREE.CylinderGeometry(0.09, 0.09, 0.36, 8)
              : new THREE.BoxGeometry(0.28, 0.28, 0.28);
        mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
        this.scene.add(mesh);
        this.pickupMeshes.set(pk.id, mesh);
      }
      mesh.position.set(pk.x, pk.y + 0.55 + Math.sin(timeSec * 3.5 + pk.x) * 0.1, pk.z);
      mesh.rotation.y = timeSec * 1.8;
    }
    for (const [id, mesh] of this.pickupMeshes.entries()) {
      if (!activePickupIds.has(id)) {
        this.scene.remove(mesh);
        this.pickupMeshes.delete(id);
      }
    }

    // Update Remote Players / Ghosts / Minions
    const seenIds = new Set<string>();
    for (const p of state.players) {
      seenIds.add(p.id);
      let vis = this.characterMeshes.get(p.id);
      if (!vis) {
        vis = createCharacterVisual();
        this.scene.add(vis.group);
        this.characterMeshes.set(p.id, vis);
      }
      updateCharacterVisual(vis, p, timeSec, p.id === selfId);
    }
    for (const [id, vis] of this.characterMeshes.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(vis.group);
        this.characterMeshes.delete(id);
      }
    }

    // Render 3D Radar / Sound Wave Marks
    const marks = state.myRadarMarks ?? [];
    while (this.radarMeshes.length < marks.length) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.65, 16),
        new THREE.MeshBasicMaterial({
          color: 0xff2233,
          side: THREE.DoubleSide,
          depthTest: false,
          transparent: true,
          opacity: 0.85,
        }),
      );
      m.renderOrder = 999;
      this.scene.add(m);
      this.radarMeshes.push(m);
    }
    for (let i = 0; i < this.radarMeshes.length; i++) {
      const m = this.radarMeshes[i];
      if (i >= marks.length) {
        m.visible = false;
        continue;
      }
      const mk = marks[i];
      m.visible = true;
      m.position.set(mk.x, mk.y + 1.15, mk.z);
      m.lookAt(this.camera.position);
      const scale = 1 + Math.sin(timeSec * 8 + i) * 0.25;
      m.scale.setScalar(scale);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(mk.kind === 'trapped' ? 0x4ade80 : mk.kind === 'marked' ? 0xff0033 : 0xf97316);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
