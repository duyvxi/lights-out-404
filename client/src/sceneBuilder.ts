import * as THREE from 'three';
import { CEILING_HEIGHT, FLOOR_HEIGHT } from '../../shared/constants.js';
import { MAP_DATA } from '../../shared/mapData.js';
import type { GameStateSnapshot } from '../../shared/protocol.js';
import { createCharacterVisual, updateCharacterVisual, type CharacterVisual } from './characterMesh.js';
import { createRetroTexturePack } from './textures.js';

export class DormSceneRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly playerFlashlight: THREE.SpotLight;
  readonly playerAmbient: THREE.PointLight;

  private doorMeshes = new Map<string, { pivot: THREE.Group; boltBar: THREE.Mesh }>();
  private panelLights = new Map<string, THREE.PointLight>();
  private pickupMeshes = new Map<string, THREE.Mesh>();
  private characterMeshes = new Map<string, CharacterVisual>();
  private radarMeshes: THREE.Mesh[] = [];
  private corridorLights: THREE.PointLight[] = [];
  private exitShutterMesh!: THREE.Mesh;
  private fog: THREE.FogExp2;
  private pixelScale = 0.62; // WL-01: intentional retro VHS resolution scaling

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030405);
    this.fog = new THREE.FogExp2(0x030405, 0.145);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 48);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.resize();

    // Very dim cold ambient so darkness feels suffocating
    const hemi = new THREE.HemisphereLight(0x1b2422, 0x050607, 0.24);
    this.scene.add(hemi);

    // First-person flashlight attached to camera
    this.playerFlashlight = new THREE.SpotLight(0xfff2d2, 9.5, 22, Math.PI / 5.2, 0.48, 1.25);
    this.playerFlashlight.position.set(0.14, -0.1, 0);
    const target = new THREE.Object3D();
    target.position.set(0, -0.05, -8);
    this.camera.add(this.playerFlashlight, target);
    this.playerFlashlight.target = target;

    // Tiny personal fill light so nearby walls aren't pure zero when ghost/dark
    this.playerAmbient = new THREE.PointLight(0x4b5c58, 0.55, 4.5);
    this.camera.add(this.playerAmbient);
    this.scene.add(this.camera);

    this.buildStaticDorm();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = Math.max(320, Math.floor(window.innerWidth * this.pixelScale));
    const h = Math.max(180, Math.floor(window.innerHeight * this.pixelScale));
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private buildStaticDorm(): void {
    const tex = createRetroTexturePack();
    const matMap = {
      concrete: new THREE.MeshLambertMaterial({ map: tex.concreteWall }),
      tile: new THREE.MeshLambertMaterial({ map: tex.washroomTile }),
      dark_wood: new THREE.MeshLambertMaterial({ map: tex.darkWood }),
      iron: new THREE.MeshLambertMaterial({ map: tex.rustyIron }),
      blood_404: new THREE.MeshLambertMaterial({ map: tex.blood404Wall }),
      stair_wall: new THREE.MeshLambertMaterial({ map: tex.stairConcrete }),
    };

    const floorMat = new THREE.MeshLambertMaterial({ map: tex.dormFloor });
    const ceilMat = new THREE.MeshLambertMaterial({ map: tex.ceiling });

    // 1F Floor slab covering full building + escape vestibule
    const f1Floor = new THREE.Mesh(new THREE.BoxGeometry(44.4, 0.2, 29.2), floorMat);
    f1Floor.position.set(0, -0.1, 1.6);
    this.scene.add(f1Floor);

    // 2F Floor slab (X in [-18.8, 18.8], leaves outer stairwell ramp shafts open!)
    const f2MainSlab = new THREE.Mesh(new THREE.BoxGeometry(37.6, 0.4, 25.4), floorMat);
    f2MainSlab.position.set(0, FLOOR_HEIGHT - 0.2, 0);
    this.scene.add(f2MainSlab);

    // 2F North Stair Landings (West & East)
    for (const sx of [-20.4, 20.4]) {
      const landing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 3.0), floorMat);
      landing.position.set(sx, FLOOR_HEIGHT - 0.2, -11.2);
      this.scene.add(landing);
    }

    // 2F Roof Ceiling covering entire building
    const roof = new THREE.Mesh(new THREE.BoxGeometry(44.6, 0.25, 25.6), ceilMat);
    roof.position.set(0, FLOOR_HEIGHT + CEILING_HEIGHT + 0.1, 0);
    this.scene.add(roof);

    // Build all walls from shared MAP_DATA
    for (const w of MAP_DATA.walls) {
      const width = w.maxX - w.minX;
      const height = w.yMax - w.yMin;
      const depth = w.maxZ - w.minZ;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), matMap[w.material]);
      mesh.position.set((w.minX + w.maxX) / 2, (w.yMin + w.yMax) / 2, (w.minZ + w.maxZ) / 2);
      this.scene.add(mesh);
    }

    // Build visual 3D stair steps along West and East ramps
    const stepMat = new THREE.MeshLambertMaterial({ map: tex.stairConcrete });
    const stepCount = 18;
    for (const ramp of MAP_DATA.stairs) {
      const rw = ramp.maxX - ramp.minX;
      const cx = (ramp.minX + ramp.maxX) / 2;
      const dz = (ramp.zBottom - ramp.zTop) / stepCount;
      const dy = FLOOR_HEIGHT / stepCount;
      for (let i = 0; i < stepCount; i++) {
        const zCenter = ramp.zBottom - (i + 0.5) * dz;
        const stepH = (i + 1) * dy;
        const step = new THREE.Mesh(new THREE.BoxGeometry(rw, stepH, dz + 0.04), stepMat);
        step.position.set(cx, stepH / 2, zCenter);
        this.scene.add(step);
      }
    }

    // Build hinged interactive doors
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (const d of MAP_DATA.doors) {
      const pivot = new THREE.Group();
      const baseY = d.floor * FLOOR_HEIGHT;
      pivot.position.set(d.x - d.width / 2, baseY, d.z);

      const leafMat = d.isCellDoor ? matMap.iron : d.roomId === 'f2_404' ? matMap.blood_404 : matMap.dark_wood;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(d.width, 2.35, 0.14), leafMat);
      leaf.position.set(d.width / 2, 1.18, 0);
      pivot.add(leaf);

      // Glowing yellow iron bolt indicator when bolted
      const boltBar = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.8, 0.12, 0.24), boltMat);
      boltBar.position.set(d.width / 2, 1.15, 0);
      boltBar.visible = false;
      pivot.add(boltBar);

      this.scene.add(pivot);
      this.doorMeshes.set(d.id, { pivot, boltBar });
    }

    // Build 1F Exit Iron Shutter Gate
    const eg = MAP_DATA.exitGateWallBox;
    this.exitShutterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(eg.maxX - eg.minX, eg.yMax - eg.yMin, eg.maxZ - eg.minZ),
      matMap.iron,
    );
    this.exitShutterMesh.position.set((eg.minX + eg.maxX) / 2, (eg.yMin + eg.yMax) / 2, (eg.minZ + eg.maxZ) / 2);
    this.scene.add(this.exitShutterMesh);

    // Green EXIT signs over 1F gate & stairwells
    const exitSignMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    for (const pos of [
      [-1.0, 2.85, 12.2],
      [-16.0, 2.85, 0],
      [16.0, 2.85, 0],
      [-16.0, FLOOR_HEIGHT + 2.85, 0],
      [16.0, FLOOR_HEIGHT + 2.85, 0],
    ]) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.08), exitSignMat);
      sign.position.set(pos[0], pos[1], pos[2]);
      this.scene.add(sign);
      const glow = new THREE.PointLight(0x22c55e, 1.1, 6);
      glow.position.set(pos[0], pos[1] - 0.2, pos[2]);
      this.scene.add(glow);
    }

    // Eerie crimson light inside 404 dorm room
    const light404 = new THREE.PointLight(0xcc1122, 1.6, 10);
    light404.position.set(12.8, FLOOR_HEIGHT + 2.6, -7.2);
    this.scene.add(light404);

    // Warden desk monitor glowing phosphor green
    const termMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.85, 0.6),
      new THREE.MeshLambertMaterial({ color: 0x1a2620 }),
    );
    termMesh.position.set(MAP_DATA.wardenTerminalPoint.x, 0.43, MAP_DATA.wardenTerminalPoint.z);
    this.scene.add(termMesh);
    const termGlow = new THREE.PointLight(0x4ade80, 1.4, 5.5);
    termGlow.position.set(MAP_DATA.wardenTerminalPoint.x, 1.25, MAP_DATA.wardenTerminalPoint.z);
    this.scene.add(termGlow);

    // Build Hiding Spots (Wardrobes & Bunk Beds)
    const bedMat = new THREE.MeshLambertMaterial({ color: 0x45535c });
    for (const h of MAP_DATA.hidingSpots) {
      if (h.kind === 'wardrobe') {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.15, 0.85), matMap.dark_wood);
        wMesh.position.set(h.x, h.y + 1.08, h.z);
        this.scene.add(wMesh);
      } else {
        const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.0), bedMat);
        mattress.position.set(h.x, h.y + 0.72, h.z);
        this.scene.add(mattress);
      }
    }

    // Build Fuse Panel Boxes
    const panelBoxMat = new THREE.MeshLambertMaterial({ color: 0x262c30 });
    for (const fp of MAP_DATA.fusePanelSpots) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 0.3), panelBoxMat);
      box.position.set(fp.x, fp.y + 1.35, fp.z);
      this.scene.add(box);
      const light = new THREE.PointLight(0xff2222, 0, 5.5);
      light.position.set(fp.x, fp.y + 1.5, fp.z);
      this.scene.add(light);
      this.panelLights.set(fp.id, light);
    }

    // Corridor ceiling lights (toggled by lightsOn / Final Escape red strobe)
    for (const floorY of [2.95, FLOOR_HEIGHT + 2.95]) {
      for (const lx of [-11, 0, 11]) {
        const pt = new THREE.PointLight(0xffe0a6, 0, 12);
        pt.position.set(lx, floorY, 0);
        this.scene.add(pt);
        this.corridorLights.push(pt);
      }
    }
  }

  syncAndRender(state: GameStateSnapshot, selfId: string, camYaw: number, camPitch: number, timeSec: number): void {
    const me = state.players.find((p) => p.id === selfId);
    if (me) {
      const eyeH = me.hidingSpotId ? 1.05 : me.crouching ? 0.95 : 1.55;
      const walkBob =
        Math.abs(me.sprinting ? 1 : 0) > 0 ? Math.sin(timeSec * 12) * 0.05 : 0;
      this.camera.position.set(me.x, me.y + eyeH + walkBob, me.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = camYaw;
      this.camera.rotation.x = camPitch;

      // Fog distance tailored to role (Blind ghost has oppressive 5.5m fog!)
      if (me.role === 'ghost' && me.ghostType === 'blind') {
        this.fog.density = 0.34;
        this.playerFlashlight.intensity = 1.8;
        this.playerAmbient.intensity = 0.35;
      } else if (me.role === 'ghost' || me.status === 'minion') {
        this.fog.density = 0.085;
        this.playerFlashlight.intensity = 3.2;
        this.playerFlashlight.color.setHex(me.status === 'minion' ? 0xff7070 : 0xff3b3b);
        this.playerAmbient.intensity = 1.1;
      } else {
        this.fog.density = state.lightsOn ? 0.095 : 0.155;
        this.playerFlashlight.color.setHex(0xfff2d2);
        const lowBattFlicker =
          (me.battery ?? 100) < 15 && Math.sin(timeSec * 32) > 0.3 ? 0.25 : 1.0;
        // F-06: Horror event flashlight sputter during FLICKER or BLACKOUT
        const eventSputter =
          state.activeHorrorEvent?.type === 'FLICKER' && Math.sin(timeSec * 38) > 0.45
            ? 0.2
            : state.activeHorrorEvent?.type === 'BLACKOUT' && Math.sin(timeSec * 19) > 0.72
              ? 0.35
              : 1.0;
        this.playerFlashlight.intensity = me.flashlightOn ? 9.5 * lowBattFlicker * eventSputter : 0;
        this.playerAmbient.intensity = me.flashlightOn ? 0.45 : 0.2;
      }
    }

    // Update doors
    for (const d of state.doors) {
      const entry = this.doorMeshes.get(d.id);
      if (!entry) continue;
      if (d.state === 'broken') {
        entry.pivot.visible = false;
      } else {
        entry.pivot.visible = true;
        entry.pivot.rotation.y = d.state === 'open' ? -Math.PI * 0.48 : 0;
        entry.boltBar.visible = d.state === 'bolted';
      }
    }

    // Animate 1F Exit Shutter Gate upward during FINAL_ESCAPE
    const eg = MAP_DATA.exitGateWallBox;
    const closedCenterY = (eg.yMin + eg.yMax) / 2;
    const openProgress = state.finalGateOpen
      ? 1
      : state.phase === 'FINAL_ESCAPE'
        ? Math.max(0, 1 - state.finalGateTimer / 30)
        : 0;
    this.exitShutterMesh.position.y = closedCenterY + openProgress * 2.9;

    // Update Fuse Panel lights
    for (const fp of state.fusePanels) {
      const light = this.panelLights.get(fp.id);
      if (!light) continue;
      if (!fp.active) {
        light.intensity = 0;
      } else if (fp.repaired) {
        light.color.setHex(0x22c55e);
        light.intensity = 2.0;
      } else {
        light.color.setHex(0xff2a2a);
        light.intensity = 1.6 + Math.sin(timeSec * 7) * 0.6;
      }
    }

    // Update Corridor Lights (Normal / Flicker / Final Escape Red Strobe)
    const isFlicker = state.activeHorrorEvent?.type === 'FLICKER';
    const isFinalRed = state.phase === 'FINAL_ESCAPE';
    for (let i = 0; i < this.corridorLights.length; i++) {
      const l = this.corridorLights[i];
      if (isFinalRed) {
        l.color.setHex(0xff1e2d);
        l.intensity = Math.sin(timeSec * 10 + i) > 0 ? 2.4 : 0.25;
      } else if (state.lightsOn) {
        l.color.setHex(0xffe0a6);
        l.intensity = isFlicker ? (Math.sin(timeSec * 29 + i * 3) > 0.2 ? 1.4 : 0.05) : 1.15;
      } else {
        l.intensity = 0;
      }
    }

    // Update World Pickups (floating slowly spinning glowing objects)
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
            ? new THREE.OctahedronGeometry(0.22)
            : pk.kind === 'fuse'
              ? new THREE.CylinderGeometry(0.08, 0.08, 0.34, 8)
              : new THREE.BoxGeometry(0.26, 0.26, 0.26);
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

    // Render 3D Radar / Sound Wave Marks (through-wall depthTest:false for Blind/Minion marks & Rescue beacons)
    const marks = state.myRadarMarks ?? [];
    while (this.radarMeshes.length < marks.length) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.55, 16),
        new THREE.MeshBasicMaterial({ color: 0xff2233, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.85 }),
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
