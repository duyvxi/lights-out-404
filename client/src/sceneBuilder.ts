import * as THREE from 'three';
import { DEFAULT_MAP_ID, FLOOR_HEIGHT, type MapId } from '../../shared/constants.js';
import { getMapData, isPointIndoors, type DormMapData, type WallMaterial } from '../../shared/mapData.js';
import type { GameStateSnapshot } from '../../shared/protocol.js';
import type { GraphicsQuality } from '../../shared/touchLayout.js';
import {
  evalFaultyLightFactor,
  resolveViewerVisionProfile,
  selectNearestIndoorLightIndices,
  type IndoorFaultLightMode,
  type NightVisionMode,
  type ViewerVisionProfile,
} from '../../shared/visualModes.js';
import { createCharacterVisual, updateCharacterVisual, type CharacterVisual } from './characterMesh.js';
import { createCharacterTexturePack, type CharacterTexturePack } from './characterTextures.js';
import {
  createFirstPersonPistolRig,
  createPickupVisual,
  disposeObjectTree,
  type FirstPersonPistolRig,
} from './pickupModels.js';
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

interface CorridorFixtureEntry {
  light: THREE.PointLight;
  tubeMat: THREE.MeshBasicMaterial;
}

interface StreetLampEntry {
  light: THREE.PointLight;
  bulbMat: THREE.MeshBasicMaterial;
}

interface FaultyFixtureEntry {
  x: number;
  y: number;
  z: number;
  mode: IndoorFaultLightMode;
  baseColor: THREE.Color;
  baseIntensity: number;
  distance: number;
  phase: number;
  emissiveMat: THREE.MeshBasicMaterial;
  currentFactor: number;
}

const MAX_INDOOR_FAULT_POINT_LIGHTS = 10;

interface GameRenderStats {
  canvasWidth: number;
  canvasHeight: number;
  graphicsQuality: GraphicsQuality;
  brightnessOffset: number;
  indoorBlend: number;
  hemiIntensity: number;
  flashlightIntensity: number;
  ambientIntensity: number;
  fogDensity: number;
  nvMode: NightVisionMode;
  faultyFixtureCount: number;
  activeIndoorPointLights: number;
  pistolViewmodelVisible: boolean;
}

declare global {
  interface Window {
    __GAME_RENDER_STATS__?: GameRenderStats;
  }
}

/**
 * AC-63: Creates a BoxGeometry whose UVs are scaled to real-world meters per face
 * so walls, floors, ceilings, desks, and stairs NEVER stretch or blur!
 * When lockVerticalDado is true (dorm/teaching dado walls), V stays [0..1] across wall height
 * so the dark-green lower dado always aligns cleanly to floor level while U tiles horizontally.
 */
function createWorldTiledBoxGeometry(
  w: number,
  h: number,
  d: number,
  tileSize = 2.0,
  lockVerticalDado = false,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const uW = Math.max(0.5, w / tileSize);
  const uD = Math.max(0.5, d / tileSize);
  const vH = lockVerticalDado ? 1.0 : Math.max(0.5, h / tileSize);

  // BoxGeometry has 6 faces × 4 vertices:
  // 0: +X (d x h), 1: -X (d x h), 2: +Y (w x d), 3: -Y (w x d), 4: +Z (w x h), 5: -Z (w x h)
  const faceScales: Array<[number, number]> = [
    [uD, vH],
    [uD, vH],
    [uW, uD],
    [uW, uD],
    [uW, vH],
    [uW, vH],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = faceScales[f];
    const base = f * 4;
    for (let i = 0; i < 4; i++) {
      uv.setXY(base + i, uv.getX(base + i) * su, uv.getY(base + i) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

const DADO_WALL_MATERIALS = new Set<WallMaterial>(['concrete', 'teaching_wall', 'blood_404']);

export class DormSceneRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly playerFlashlight: THREE.SpotLight;
  readonly playerAmbient: THREE.PointLight;

  private tex: TexturePack;
  private charTex: CharacterTexturePack;
  private currentMapId: MapId = DEFAULT_MAP_ID;
  private currentMap: DormMapData = getMapData(DEFAULT_MAP_ID);
  private worldGroup = new THREE.Group();

  private doorMeshes = new Map<string, DoorMeshEntry>();
  private panelLights = new Map<string, THREE.PointLight>();
  private pickupGroups = new Map<string, THREE.Group>();
  private characterMeshes = new Map<string, CharacterVisual>();
  private radarMeshes: THREE.Mesh[] = [];
  private corridorFixtures: CorridorFixtureEntry[] = [];
  private streetLamps: StreetLampEntry[] = [];
  private faultyFixtures: FaultyFixtureEntry[] = [];
  private indoorFaultLightPool: THREE.PointLight[] = [];
  private nearestIdxScratch: number[] = [];
  private nearestScoreScratch: number[] = [];
  private beaconLights: THREE.PointLight[] = [];
  private spectralNodeRings: THREE.Mesh[] = [];
  private exitShutterMeshes: ExitGateMeshEntry[] = [];
  private signpostTextures: THREE.CanvasTexture[] = [];

  private readonly outdoorBgColor = new THREE.Color(0x222536);
  private readonly indoorBgColor = new THREE.Color(0x101520);
  private readonly blackoutBgColor = new THREE.Color(0x0b0e16);
  private readonly finalRedColor = new THREE.Color(0xff3344);
  private readonly activeBgColor = new THREE.Color(0x222536);

  private fog: THREE.FogExp2;
  private hemiLight: THREE.HemisphereLight;
  private duskSunLight: THREE.DirectionalLight;

  private graphicsQuality: GraphicsQuality = 'crisp_ps1';
  private brightnessOffset = 0.0;
  private indoorBlend = 0.0;
  private lastVisionProfile: ViewerVisionProfile | null = null;
  private lastCssW = 1280;
  private lastCssH = 800;
  private pistolRig: FirstPersonPistolRig;
  private pistolArmed = false;
  private pistolFireAtSec = -99;

  constructor(canvas: HTMLCanvasElement, initialMapId: MapId = DEFAULT_MAP_ID) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x222536);
    this.fog = new THREE.FogExp2(0x222536, 0.024);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 145);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.resize();

    // AC-65: Moody blue-hour late dusk sky + dim sunset rim; indoor areas darken dynamically so flashlight shines!
    this.hemiLight = new THREE.HemisphereLight(0x7c8cb8, 0x201d28, 0.5);
    this.scene.add(this.hemiLight);

    this.duskSunLight = new THREE.DirectionalLight(0xd99b7c, 0.42);
    this.duskSunLight.position.set(-45, 28, 42);
    this.scene.add(this.duskSunLight);

    // Powerful focused warm flashlight beam — essential inside dark dorm rooms & corridors!
    this.playerFlashlight = new THREE.SpotLight(0xfff2d4, 21.5, 34, Math.PI / 4.4, 0.44, 1.05);
    this.playerFlashlight.position.set(0.14, -0.1, 0);
    const target = new THREE.Object3D();
    target.position.set(0, -0.05, -8);
    this.camera.add(this.playerFlashlight, target);
    this.playerFlashlight.target = target;

    // Close-range faint ambient silhouette (prevents pitch-black wall bumping without drowning out flashlight!)
    this.playerAmbient = new THREE.PointLight(0xdce6f5, 0.36, 8.5);
    this.camera.add(this.playerAmbient);

    // AC-78: Retro first-person 3D pistol viewmodel mounted to camera lower-right
    this.pistolRig = createFirstPersonPistolRig();
    this.pistolRig.root.position.set(0.24, -0.21, -0.44);
    this.camera.add(this.pistolRig.root);

    this.scene.add(this.camera);

    // AC-70: Fixed-size WebGL PointLight pool for nearest indoor faulty tubes & emergency exit signs
    for (let i = 0; i < MAX_INDOOR_FAULT_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xd9f2e6, 0, 15, 1.35);
      this.scene.add(pl);
      this.indoorFaultLightPool.push(pl);
    }

    this.tex = createRetroTexturePack();
    this.charTex = createCharacterTexturePack();
    this.scene.add(this.worldGroup);
    this.loadMap(initialMapId);
  }

  getLastVisionProfile(): ViewerVisionProfile | null {
    return this.lastVisionProfile;
  }

  setPistolArmed(armed: boolean): void {
    this.pistolArmed = armed;
    const inRecoilTail = performance.now() / 1000 - this.pistolFireAtSec < 0.24 && this.pistolFireAtSec >= 0;
    if (!armed && !inRecoilTail) {
      this.pistolRig.root.visible = false;
      this.pistolRig.muzzleFlash.visible = false;
      this.pistolRig.muzzleLight.intensity = 0;
    }
  }

  clearPistolViewmodel(): void {
    this.pistolArmed = false;
    this.pistolFireAtSec = -99;
    this.pistolRig.root.visible = false;
    this.pistolRig.muzzleFlash.visible = false;
    this.pistolRig.muzzleLight.intensity = 0;
  }

  triggerPistolRecoil(nowSec: number): void {
    this.pistolFireAtSec = nowSec;
  }

  setVisualSettings(quality: GraphicsQuality, brightnessOffset: number): void {
    const qualityChanged = this.graphicsQuality !== quality;
    this.graphicsQuality = quality;
    this.brightnessOffset = Math.max(-0.25, Math.min(0.4, Number.isFinite(brightnessOffset) ? brightnessOffset : 0));
    this.renderer.toneMappingExposure = 1.0 + this.brightnessOffset * 0.55;
    if (qualityChanged) {
      this.resize(this.lastCssW, this.lastCssH);
    }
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
    this.lastCssW = cssW;
    this.lastCssH = cssH;

    // AC-63: Crisp PS1 mode (0.95x * capped 1.5 DPR) vs Classic Retro mode (0.68x * 1 DPR)
    const isCrisp = this.graphicsQuality === 'crisp_ps1';
    const scale = isCrisp ? 0.95 : 0.68;
    const dpr = isCrisp ? Math.min(1.5, Math.max(1, window.devicePixelRatio || 1)) : 1.0;
    const w = Math.max(320, Math.floor(cssW * scale * dpr));
    const h = Math.max(180, Math.floor(cssH * scale * dpr));

    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  /**
   * V3.2-03: Clears dynamic per-match pickups and remote character meshes so replaying the same map
   * never reuses stale 3D pickup models or cached character rigs from a previous match.
   */
  resetDynamicEntities(): void {
    this.pistolArmed = false;
    this.pistolFireAtSec = -99;
    this.pistolRig.root.visible = false;
    this.pistolRig.muzzleFlash.visible = false;
    this.pistolRig.muzzleLight.intensity = 0;

    for (const grp of this.pickupGroups.values()) {
      disposeObjectTree(grp);
      this.scene.remove(grp);
    }
    this.pickupGroups.clear();

    for (const v of this.characterMeshes.values()) {
      v.dispose();
      this.scene.remove(v.group);
    }
    this.characterMeshes.clear();
  }

  loadMap(mapId: MapId): void {
    if (this.worldGroup.children.length > 0 && this.currentMapId === mapId) {
      return;
    }
    this.currentMapId = mapId;
    this.currentMap = getMapData(mapId);

    // Dispose and clear previous map geometry & signpost textures cleanly (P2-01)
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      disposeObjectTree(child);
      this.worldGroup.remove(child);
    }
    for (const t of this.signpostTextures) {
      t.dispose();
    }
    this.signpostTextures = [];

    this.doorMeshes.clear();
    this.panelLights.clear();
    this.corridorFixtures = [];
    this.streetLamps = [];
    this.faultyFixtures = [];
    for (const pl of this.indoorFaultLightPool) {
      pl.intensity = 0;
    }
    this.beaconLights = [];
    this.spectralNodeRings = [];
    this.exitShutterMeshes = [];

    this.resetDynamicEntities();

    const bgHex = this.currentMap.isOutdoorCampus ? 0x222536 : 0x12141e;
    this.scene.background = new THREE.Color(bgHex);
    this.fog.color.setHex(bgHex);
    this.indoorBlend = this.currentMap.isOutdoorCampus ? 0.0 : 1.0;

    this.buildMapGeometry(this.currentMap);
  }

  private buildMapGeometry(map: DormMapData): void {
    const wallMat: Record<WallMaterial, THREE.Material> = {
      concrete: new THREE.MeshStandardMaterial({ map: this.tex.concreteWall, roughness: 0.92, metalness: 0.04 }),
      tile: new THREE.MeshStandardMaterial({ map: this.tex.washroomTile, roughness: 0.68, metalness: 0.08 }),
      dark_wood: new THREE.MeshStandardMaterial({ map: this.tex.darkWood, roughness: 0.85, metalness: 0.06 }),
      iron: new THREE.MeshStandardMaterial({ map: this.tex.rustyIron, roughness: 0.6, metalness: 0.48 }),
      blood_404: new THREE.MeshStandardMaterial({ map: this.tex.blood404Wall, roughness: 0.9, metalness: 0.05 }),
      stair_wall: new THREE.MeshStandardMaterial({ map: this.tex.stairConcrete, roughness: 0.94, metalness: 0.04 }),
      campus_wall: new THREE.MeshStandardMaterial({ map: this.tex.campusWall, roughness: 0.94, metalness: 0.04 }),
      teaching_wall: new THREE.MeshStandardMaterial({ map: this.tex.teachingWall, roughness: 0.9, metalness: 0.04 }),
      blackboard: new THREE.MeshStandardMaterial({ map: this.tex.blackboard, roughness: 0.88, metalness: 0.02 }),
      canteen_tile: new THREE.MeshStandardMaterial({ map: this.tex.canteenTile, roughness: 0.65, metalness: 0.1 }),
      boiler_rust: new THREE.MeshStandardMaterial({ map: this.tex.boilerRust, roughness: 0.65, metalness: 0.45 }),
      glass_bridge: new THREE.MeshStandardMaterial({
        map: this.tex.glassBridge,
        roughness: 0.3,
        metalness: 0.25,
        transparent: true,
        opacity: 0.58,
      }),
      wood_desk: new THREE.MeshStandardMaterial({ map: this.tex.woodDesk, roughness: 0.82, metalness: 0.05 }),
      hedge: new THREE.MeshStandardMaterial({ map: this.tex.hedge, roughness: 0.96, metalness: 0.02 }),
    };

    const slabMat = {
      dorm_floor: new THREE.MeshStandardMaterial({ map: this.tex.dormFloor, roughness: 0.84, metalness: 0.05 }),
      asphalt: new THREE.MeshStandardMaterial({ map: this.tex.asphalt, roughness: 0.92, metalness: 0.06 }),
      ceiling: new THREE.MeshStandardMaterial({ map: this.tex.ceiling, roughness: 0.95, metalness: 0.02 }),
      tile_floor: new THREE.MeshStandardMaterial({ map: this.tex.tileFloor, roughness: 0.66, metalness: 0.1 }),
      boiler_floor: new THREE.MeshStandardMaterial({ map: this.tex.boilerFloor, roughness: 0.68, metalness: 0.42 }),
      glass_floor: new THREE.MeshStandardMaterial({ map: this.tex.glassFloor, roughness: 0.45, metalness: 0.22 }),
      teaching_floor: new THREE.MeshStandardMaterial({ map: this.tex.teachingFloor, roughness: 0.84, metalness: 0.05 }),
    };

    // 1. Floor Slabs (world-tiled per 2.2m — zero blur or stretch!)
    for (const s of map.floorSlabs) {
      const w = s.maxX - s.minX;
      const d = s.maxZ - s.minZ;
      const tileSize = s.material === 'asphalt' ? 2.6 : 2.0;
      const m = new THREE.Mesh(
        createWorldTiledBoxGeometry(w, s.thickness, d, tileSize, false),
        slabMat[s.material],
      );
      m.position.set((s.minX + s.maxX) / 2, s.y - s.thickness / 2, (s.minZ + s.maxZ) / 2);
      this.worldGroup.add(m);
    }

    // 2. Ceiling Slabs
    for (const s of map.ceilingSlabs) {
      const w = s.maxX - s.minX;
      const d = s.maxZ - s.minZ;
      const m = new THREE.Mesh(
        createWorldTiledBoxGeometry(w, s.thickness, d, 2.4, false),
        slabMat[s.material],
      );
      m.position.set((s.minX + s.maxX) / 2, s.y + s.thickness / 2, (s.minZ + s.maxZ) / 2);
      this.worldGroup.add(m);
    }

    // 3. Walls & Obstacles (world-tiled UVs; dado walls preserve floor-to-ceiling dado band!)
    for (const w of map.walls) {
      const width = w.maxX - w.minX;
      const height = w.yMax - w.yMin;
      const depth = w.maxZ - w.minZ;
      const isDado = DADO_WALL_MATERIALS.has(w.material) && height >= 2.2;
      const isBlackboard = w.material === 'blackboard';
      const geo = isBlackboard
        ? new THREE.BoxGeometry(width, height, depth)
        : createWorldTiledBoxGeometry(width, height, depth, w.material === 'wood_desk' ? 1.4 : 2.2, isDado);
      const mesh = new THREE.Mesh(geo, wallMat[w.material]);
      mesh.position.set((w.minX + w.maxX) / 2, (w.yMin + w.yMax) / 2, (w.minZ + w.maxZ) / 2);
      this.worldGroup.add(mesh);
    }

    // 4. Multi-Floor 3D Stair Steps
    const stepMat = wallMat.stair_wall;
    const stepCount = 16;
    for (const ramp of map.stairs) {
      const baseMinY = Math.min(ramp.yStart, ramp.yEnd);
      if (ramp.axis === 'Z') {
        const rw = ramp.maxX - ramp.minX;
        const cx = (ramp.minX + ramp.maxX) / 2;
        const stepLen = Math.abs(ramp.endCoord - ramp.startCoord) / stepCount;
        for (let i = 0; i < stepCount; i++) {
          const t = (i + 0.5) / stepCount;
          const zCenter = ramp.startCoord + (ramp.endCoord - ramp.startCoord) * t;
          const topY = ramp.yStart + (ramp.yEnd - ramp.yStart) * t;
          const h = Math.max(0.18, topY - baseMinY + 0.14);
          const step = new THREE.Mesh(createWorldTiledBoxGeometry(rw, h, stepLen + 0.05, 1.6, false), stepMat);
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
          const step = new THREE.Mesh(createWorldTiledBoxGeometry(stepLen + 0.05, h, rd, 1.6, false), stepMat);
          step.position.set(xCenter, baseMinY + h / 2 - 0.14, cz);
          this.worldGroup.add(step);
        }
      }
    }

    // 5. Doors with Architectural 3D Frames & Metal Handles + B1 Vertical Blast Shutters (AC-64)
    const boltMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.6 });
    const blastStripeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const frameWoodMat = new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.88, metalness: 0.05 });
    const brassHandleMat = new THREE.MeshStandardMaterial({ color: 0xc8a44e, roughness: 0.35, metalness: 0.78 });

    for (const d of map.doors) {
      const baseY = d.floor * FLOOR_HEIGHT;
      const pivot = new THREE.Group();
      const isNS = d.orientation === 'NS';

      if (d.isBlastShutter) {
        // V2-05: Anchor blast shutter at B1 ceiling and roll up cleanly
        const ceilingY = baseY + 2.85;
        pivot.position.set(d.x, ceilingY, d.z);
        const geo = isNS
          ? createWorldTiledBoxGeometry(0.24, 2.85, d.width, 1.8, false)
          : createWorldTiledBoxGeometry(d.width, 2.85, 0.24, 1.8, false);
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
        // Architectural 3D door jambs + top lintel frame (non-colliding visual detail)
        const frameMat = d.isCellDoor ? wallMat.iron : frameWoodMat;
        const jambH = 2.46;
        const postGeo = new THREE.BoxGeometry(0.18, jambH, 0.22);
        const postA = new THREE.Mesh(postGeo, frameMat);
        const postB = new THREE.Mesh(postGeo, frameMat);
        const lintel = new THREE.Mesh(
          isNS ? new THREE.BoxGeometry(0.22, 0.16, d.width + 0.16) : new THREE.BoxGeometry(d.width + 0.16, 0.16, 0.22),
          frameMat,
        );
        if (isNS) {
          postA.position.set(d.x, baseY + jambH / 2, d.z - d.width / 2 - 0.04);
          postB.position.set(d.x, baseY + jambH / 2, d.z + d.width / 2 + 0.04);
          lintel.position.set(d.x, baseY + jambH + 0.04, d.z);
          pivot.position.set(d.x, baseY, d.z - d.width / 2);
        } else {
          postA.position.set(d.x - d.width / 2 - 0.04, baseY + jambH / 2, d.z);
          postB.position.set(d.x + d.width / 2 + 0.04, baseY + jambH / 2, d.z);
          lintel.position.set(d.x, baseY + jambH + 0.04, d.z);
          pivot.position.set(d.x - d.width / 2, baseY, d.z);
        }
        this.worldGroup.add(postA, postB, lintel);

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

        // Dual-sided metal door handle near latch edge
        const handleGeo = isNS ? new THREE.BoxGeometry(0.26, 0.05, 0.16) : new THREE.BoxGeometry(0.16, 0.05, 0.26);
        const handle = new THREE.Mesh(handleGeo, brassHandleMat);
        handle.position.set(isNS ? 0 : d.width * 0.84, 1.05, isNS ? d.width * 0.84 : 0);
        pivot.add(handle);

        const boltGeo = isNS
          ? new THREE.BoxGeometry(0.24, 0.12, d.width * 0.8)
          : new THREE.BoxGeometry(d.width * 0.8, 0.12, 0.24);
        const boltBar = new THREE.Mesh(boltGeo, boltMat);
        boltBar.position.set(isNS ? 0 : d.width / 2, 1.18, isNS ? d.width / 2 : 0);
        boltBar.visible = false;
        pivot.add(boltBar);

        this.worldGroup.add(pivot);
        this.doorMeshes.set(d.id, { pivot, boltBar, isBlastShutter: false, baseY });
      }
    }

    // 6. All Exit Shutter Gates
    for (const gate of map.exitGates) {
      const eg = gate.wallBox;
      const mesh = new THREE.Mesh(
        createWorldTiledBoxGeometry(eg.maxX - eg.minX, eg.yMax - eg.yMin, eg.maxZ - eg.minZ, 1.8, false),
        wallMat.iron,
      );
      const closedCenterY = (eg.yMin + eg.yMax) / 2;
      mesh.position.set((eg.minX + eg.maxX) / 2, closedCenterY, (eg.minZ + eg.maxZ) / 2);
      this.worldGroup.add(mesh);
      this.exitShutterMeshes.push({ mesh, closedCenterY });

      const ctrl = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 1.15, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x163822, roughness: 0.65, metalness: 0.3 }),
      );
      ctrl.position.set(gate.controlPoint.x, gate.controlPoint.y + 0.58, gate.controlPoint.z);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.26, 0.58),
        new THREE.MeshBasicMaterial({ color: 0x22c55e }),
      );
      screen.position.set(gate.controlPoint.x, gate.controlPoint.y + 0.92, gate.controlPoint.z);
      this.worldGroup.add(ctrl, screen);
      const ctrlLight = new THREE.PointLight(0x22c55e, 1.5, 7);
      ctrlLight.position.set(gate.controlPoint.x, gate.controlPoint.y + 1.4, gate.controlPoint.z);
      this.worldGroup.add(ctrlLight);
    }

    // 7. Illuminated Campus Signposts (track CanvasTextures for clean map-switch disposal)
    for (const sg of map.signposts) {
      const signTex = createSignpostTexture(sg.text, sg.color);
      this.signpostTextures.push(signTex);
      const signMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.56, 0.1),
        new THREE.MeshBasicMaterial({ map: signTex }),
      );
      signMesh.position.set(sg.x, sg.y, sg.z);
      signMesh.rotation.y = sg.yaw;
      this.worldGroup.add(signMesh);
    }

    // 8. Fixed 5-Second Campus Map Boards (framed kiosk with legs & warm amber overhead lamp)
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x2c3c30, roughness: 0.8 });
    const boardFrameMat = new THREE.MeshStandardMaterial({ color: 0x4b3522, roughness: 0.85 });
    for (const b of map.mapBoards) {
      const grp = new THREE.Group();
      grp.position.set(b.x, b.y, b.z);
      grp.rotation.y = b.yaw;
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), boardFrameMat);
      postL.position.set(-0.92, 1.0, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), boardFrameMat);
      postR.position.set(0.92, 1.0, 0);
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.12, 0.12), boardMat);
      board.position.set(0, 1.45, 0);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.12, 0.34), boardFrameMat);
      hood.position.set(0, 2.04, 0.08);
      grp.add(postL, postR, board, hood);
      this.worldGroup.add(grp);
      const lamp = new THREE.PointLight(0xf59e0b, 1.6, 7);
      lamp.position.set(b.x, b.y + 2.0, b.z + 0.45);
      this.worldGroup.add(lamp);
    }

    // 9. Warden Terminal Desk (desk + retro CRT monitor + keyboard)
    const termDeskMat = new THREE.MeshStandardMaterial({ color: 0x222c26, roughness: 0.8 });
    const crtScreenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const termGrp = new THREE.Group();
    termGrp.position.set(map.wardenTerminalPoint.x, map.wardenTerminalPoint.y, map.wardenTerminalPoint.z);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.82, 0.65), termDeskMat);
    deskTop.position.y = 0.41;
    const crtBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.4), termDeskMat);
    crtBody.position.set(0, 1.01, -0.05);
    const crtFace = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.04), crtScreenMat);
    crtFace.position.set(0, 1.02, 0.15);
    termGrp.add(deskTop, crtBody, crtFace);
    this.worldGroup.add(termGrp);
    const termGlow = new THREE.PointLight(0x4ade80, 1.3, 5.5);
    termGlow.position.set(map.wardenTerminalPoint.x, map.wardenTerminalPoint.y + 1.25, map.wardenTerminalPoint.z);
    this.worldGroup.add(termGlow);

    // 10. Hiding Spots — Overhauled Multi-Part Campus Furniture (AC-64)
    const ironBedMat = new THREE.MeshStandardMaterial({ color: 0x36424a, roughness: 0.55, metalness: 0.62 });
    const mattressMat = new THREE.MeshStandardMaterial({ color: 0xb4b8ae, roughness: 0.94 });
    const blanketMat = new THREE.MeshStandardMaterial({ color: 0x425b6e, roughness: 0.94 });
    const pillowMat = new THREE.MeshStandardMaterial({ color: 0xd8d6cb, roughness: 0.92 });
    const lockerMat = new THREE.MeshStandardMaterial({ color: 0x3b4d56, roughness: 0.62, metalness: 0.45 });
    const ventMat = new THREE.MeshStandardMaterial({ color: 0x1a2226, roughness: 0.9 });
    const steelRodMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.3, metalness: 0.85 });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x89aab0,
      roughness: 0.85,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });

    for (const h of map.hidingSpots) {
      const grp = new THREE.Group();
      grp.position.set(h.x, h.y, h.z);

      if (h.kind === 'wardrobe') {
        // Detailed Chinese college double-door wooden dorm wardrobe
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.06, 0.84), wallMat.dark_wood);
        body.position.y = 1.07;
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.92), frameWoodMat);
        cornice.position.y = 2.14;
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.92, 0.88), ventMat);
        seam.position.y = 1.06;
        const knobL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), brassHandleMat);
        knobL.position.set(-0.08, 1.08, 0.44);
        const knobR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), brassHandleMat);
        knobR.position.set(0.08, 1.08, 0.44);
        grp.add(body, cornice, seam, knobL, knobR);
      } else if (h.kind === 'under_bed') {
        // Authentic Chinese college iron bunk bed (双层铁架床) with mattress, pillow, guardrails & ladder!
        const postGeo = new THREE.CylinderGeometry(0.032, 0.032, 2.15, 6);
        for (const [px, pz] of [
          [-0.92, -0.47],
          [0.92, -0.47],
          [-0.92, 0.47],
          [0.92, 0.47],
        ]) {
          const post = new THREE.Mesh(postGeo, ironBedMat);
          post.position.set(px, 1.075, pz);
          grp.add(post);
        }
        // Lower bunk frame + mattress + blanket + pillow (clear under-bed crawlspace below y=0.62)
        const lowFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.98), ironBedMat);
        lowFrame.position.y = 0.65;
        const lowMat = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 0.92), mattressMat);
        lowMat.position.y = 0.76;
        const lowBlanket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.94), blanketMat);
        lowBlanket.position.set(0.32, 0.79, 0);
        const lowPillow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.56), pillowMat);
        lowPillow.position.set(-0.66, 0.85, 0);
        // Upper bunk frame + mattress + safety guardrails
        const topFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.98), ironBedMat);
        topFrame.position.y = 1.65;
        const topMat = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.11, 0.92), mattressMat);
        topMat.position.y = 1.75;
        const railFront = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.04), ironBedMat);
        railFront.position.set(-0.2, 2.02, 0.47);
        const railBack = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.04, 0.04), ironBedMat);
        railBack.position.set(0, 2.02, -0.47);
        // Climbing ladder rungs on right front edge
        for (let r = 0; r < 4; r++) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.035), ironBedMat);
          rung.position.set(0.7, 0.42 + r * 0.38, 0.49);
          grp.add(rung);
        }
        grp.add(lowFrame, lowMat, lowBlanket, lowPillow, topFrame, topMat, railFront, railBack);
      } else if (h.kind === 'locker') {
        // Steel institutional locker with top vent slats, number plate & handle
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.75), lockerMat);
        body.position.y = 1.05;
        for (let v = 0; v < 4; v++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.78), ventMat);
          slat.position.set(0, 1.84 - v * 0.075, 0);
          grp.add(slat);
        }
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.8), brassHandleMat);
        latch.position.set(0.34, 1.12, 0);
        grp.add(body, latch);
      } else {
        // Bathhouse shower stall with stainless curtain rod, pleated curtain & wall showerhead
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.24, 8), steelRodMat);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(0, 1.94, 0);
        for (let p = -2; p <= 2; p++) {
          const pleat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.82, 0.045), curtainMat);
          pleat.position.set(p * 0.22, 0.98, p % 2 === 0 ? 0.025 : -0.025);
          grp.add(pleat);
        }
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.6, 6), steelRodMat);
        pipe.position.set(-0.42, 1.1, -0.35);
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 8), steelRodMat);
        head.position.set(-0.34, 1.92, -0.24);
        head.rotation.x = 0.55;
        grp.add(rod, pipe, head);
      }

      this.worldGroup.add(grp);
    }

    // 11. 6 Spectral Nodes (Haunted Mirrors / B1 Manhole rings, visible only to Ghost)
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

    // 12. Fuse Panel Boxes (industrial electrical breaker cabinet with lever & warning plate)
    const panelBoxMat = new THREE.MeshStandardMaterial({ color: 0x2a3136, roughness: 0.6, metalness: 0.45 });
    const leverMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5, metalness: 0.3 });
    for (const fp of map.fusePanelSpots) {
      const grp = new THREE.Group();
      grp.position.set(fp.x, fp.y + 1.35, fp.z);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.32), panelBoxMat);
      const warnPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.16, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.7 }),
      );
      warnPlate.position.y = 0.24;
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.14), leverMat);
      lever.position.set(0.38, 0, 0);
      grp.add(box, warnPlate, lever);
      this.worldGroup.add(grp);

      const light = new THREE.PointLight(0xff2222, 0, 6.5);
      light.position.set(fp.x, fp.y + 1.5, fp.z);
      this.worldGroup.add(light);
      this.panelLights.set(fp.id, light);
    }

    // 13. Overhauled Campus Atmospheric Props & Landmarks (AC-64)
    const darkBark = new THREE.MeshStandardMaterial({ color: 0x30241c, roughness: 0.95 });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x15281a, roughness: 0.94 });
    const leafMid = new THREE.MeshStandardMaterial({ color: 0x1d3523, roughness: 0.94 });
    const specimenGlassMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x14532d,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      transparent: true,
      opacity: 0.48,
    });
    const specimenSilhouetteMat = new THREE.MeshStandardMaterial({ color: 0x101c16, roughness: 0.9 });
    const mistMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.18 });
    const beaconBulbMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });
    const redValveMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.45 });
    const gaugeFaceMat = new THREE.MeshStandardMaterial({ color: 0xd8dfd4, roughness: 0.75 });
    const hoopBoardMat = new THREE.MeshStandardMaterial({ color: 0xdce2e4, roughness: 0.72 });
    const hoopRimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.6 });
    const hoopNetMat = new THREE.MeshBasicMaterial({ color: 0xd4d4d8, wireframe: true });

    for (const pr of map.props) {
      if (pr.kind === 'tower') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, 14.5, 6), wallMat.iron);
        mast.position.y = 7.25;
        grp.add(mast);
        for (const ty of [3.2, 6.8, 10.4, 13.0]) {
          const w = 1.6 - ty * 0.08;
          const ring = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, w), wallMat.iron);
          ring.position.y = ty;
          grp.add(ring);
        }
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 10), beaconBulbMat);
        bulb.position.y = 14.65;
        grp.add(bulb);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'tree') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 4.4, 7), darkBark);
        trunk.position.y = 2.2;
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.6, 8), leafDark);
        c1.position.y = 3.8;
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.4, 8), leafMid);
        c2.position.y = 5.2;
        const c3 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.0, 8), leafDark);
        c3.position.y = 6.5;
        grp.add(trunk, c1, c2, c3);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'hoop') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.6, 8), wallMat.iron);
        pole.position.y = 1.8;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.65), wallMat.iron);
        arm.position.set(0, 3.35, -0.3);
        const board = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.05, 0.1), hoopBoardMat);
        board.position.set(0, 3.45, -0.6);
        const shooterBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.12), redValveMat);
        shooterBox.position.set(0, 3.25, -0.61);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 14), hoopRimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(0, 3.05, -0.92);
        const net = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.42, 8, 2, true), hoopNetMat);
        net.position.set(0, 2.82, -0.92);
        grp.add(pole, arm, board, shooterBox, rim, net);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'monument') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 1.5), wallMat.stair_wall);
        step1.position.y = 0.175;
        const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 1.1), wallMat.stair_wall);
        step2.position.y = 0.525;
        const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.4, 0.55), wallMat.stair_wall);
        tablet.position.y = 1.9;
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 0.6), ventMat);
        plaque.position.y = 1.95;
        grp.add(step1, step2, tablet, plaque);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'boiler') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.9, 14), wallMat.boiler_rust);
        drum.position.y = 1.5;
        const topBand = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.08, 6, 16), wallMat.iron);
        topBand.rotation.x = Math.PI / 2;
        topBand.position.y = 2.45;
        const midBand = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.08, 6, 16), wallMat.iron);
        midBand.rotation.x = Math.PI / 2;
        midBand.position.y = 0.95;
        const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12), gaugeFaceMat);
        gauge.rotation.x = Math.PI / 2;
        gauge.position.set(0, 1.75, 1.5);
        const valve = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 12), redValveMat);
        valve.position.set(0.65, 1.25, 1.38);
        grp.add(drum, topBand, midBand, gauge, valve);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'specimen_tank') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.34, 12), wallMat.iron);
        base.position.y = 0.17;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.24, 12), wallMat.iron);
        cap.position.y = 2.34;
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 12), specimenGlassMat);
        jar.position.y = 1.28;
        // Eerie dark suspended specimen silhouette inside jar
        const innerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.05, 8), specimenSilhouetteMat);
        innerBody.position.y = 1.2;
        const innerHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), specimenSilhouetteMat);
        innerHead.position.y = 1.82;
        grp.add(base, cap, jar, innerBody, innerHead);
        this.worldGroup.add(grp);
      } else if (pr.kind === 'freezer_mist') {
        const mist = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.2, 11.0), mistMat);
        mist.position.set(pr.x, pr.y + 0.6, pr.z);
        this.worldGroup.add(mist);
      } else if (pr.kind === 'steam_pipe') {
        const grp = new THREE.Group();
        grp.position.set(pr.x, pr.y, pr.z);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 10), wallMat.boiler_rust);
        pipe.rotation.z = Math.PI / 2;
        grp.add(pipe);
        for (const fx of [-5.5, 0, 5.5]) {
          const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 10), wallMat.iron);
          flange.rotation.z = Math.PI / 2;
          flange.position.x = fx;
          grp.add(flange);
        }
        const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 6, 12), redValveMat);
        valveWheel.position.set(0, -0.32, 0.16);
        grp.add(valveWheel);
        this.worldGroup.add(grp);
      }
    }

    // 14. Lights + Physical 3D Ceiling Fluorescent Tubes, Faulty/Emergency Fixtures & Streetlamp Poles (AC-64 / AC-70)
    const fixtureHousingMat = new THREE.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.7, metalness: 0.4 });
    const emergencyBoxMat = new THREE.MeshStandardMaterial({ color: 0x16241d, roughness: 0.65, metalness: 0.35 });
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 0.75, metalness: 0.55 });

    for (let li = 0; li < map.lights.length; li++) {
      const ld = map.lights[li];

      if (ld.mode === 'faulty_tube' || ld.mode === 'emergency_exit') {
        const emissiveMat = new THREE.MeshBasicMaterial({ color: ld.color });
        if (ld.mode === 'faulty_tube') {
          const grp = new THREE.Group();
          grp.position.set(ld.x, ld.y + 0.16, ld.z);
          // Slight eerie tilt on aging loose campus fluorescent tubes
          grp.rotation.z = ((li % 3) - 1) * 0.055;
          const housing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.2), fixtureHousingMat);
          housing.position.y = 0.06;
          const tube = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.055, 0.095), emissiveMat);
          grp.add(housing, tube);
          this.worldGroup.add(grp);
        } else {
          // Green glowing "安全出口" emergency sign box
          const grp = new THREE.Group();
          grp.position.set(ld.x, ld.y + 0.08, ld.z);
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.16), emergencyBoxMat);
          const face = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.18), emissiveMat);
          grp.add(box, face);
          this.worldGroup.add(grp);
        }
        this.faultyFixtures.push({
          x: ld.x,
          y: ld.y,
          z: ld.z,
          mode: ld.mode,
          baseColor: new THREE.Color(ld.color),
          baseIntensity: ld.intensity,
          distance: ld.distance,
          phase: ld.phase ?? li * 1.17,
          emissiveMat,
          currentFactor: 0.8,
        });
        continue;
      }

      const pt = new THREE.PointLight(ld.color, ld.intensity, ld.distance);
      pt.position.set(ld.x, ld.y, ld.z);
      this.worldGroup.add(pt);

      if (ld.mode === 'corridor') {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.22), fixtureHousingMat);
        housing.position.set(ld.x, ld.y + 0.22, ld.z);
        const tubeMat = new THREE.MeshBasicMaterial({ color: 0x4b524e });
        const tube = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.05, 0.1), tubeMat);
        tube.position.set(ld.x, ld.y + 0.16, ld.z);
        this.worldGroup.add(housing, tube);
        this.corridorFixtures.push({ light: pt, tubeMat });
      } else if (ld.mode === 'street') {
        const poleH = Math.max(2.5, ld.y + 0.35);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, poleH, 8), lampPoleMat);
        pole.position.set(ld.x, poleH / 2, ld.z);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.14, 8), lampPoleMat);
        cap.position.set(ld.x, ld.y + 0.36, ld.z);
        const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd296 });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), bulbMat);
        bulb.position.set(ld.x, ld.y + 0.22, ld.z);
        this.worldGroup.add(pole, cap, bulb);
        this.streetLamps.push({ light: pt, bulbMat });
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

    const me = state.players.find((p) => p.id === selfId);
    const targetIndoor = me ? (isPointIndoors(this.currentMap, me.x, me.y, me.z) ? 1.0 : 0.0) : 1.0;
    this.indoorBlend += (targetIndoor - this.indoorBlend) * 0.12;
    const ind = this.indoorBlend;

    // AC-70 / AC-74: Resolve unified lighting & passive cold-green ghost night-vision profile
    const profile = resolveViewerVisionProfile({
      role: me?.role ?? 'survivor',
      status: me?.status ?? 'alive',
      ghostType: me?.ghostType,
      isBlackout,
      lightsOn: state.lightsOn,
      indoorBlend: ind,
      brightnessOffset: this.brightnessOffset,
      flashlightOn: me?.flashlightOn,
      battery: me?.battery,
      isFlicker,
      timeSec,
    });
    this.lastVisionProfile = profile;

    if (profile.nvMode === 'normal') {
      if (isBlackout) {
        this.activeBgColor.copy(this.blackoutBgColor);
      } else {
        this.activeBgColor.copy(this.outdoorBgColor).lerp(this.indoorBgColor, ind);
      }
    } else {
      this.activeBgColor.setHex(profile.bgHex);
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.activeBgColor);
    }
    this.fog.color.setHex(profile.nvMode === 'normal' ? this.activeBgColor.getHex() : profile.fogHex);
    this.fog.density = profile.fogDensity;

    this.hemiLight.color.setHex(profile.hemiSkyHex);
    this.hemiLight.groundColor.setHex(profile.hemiGroundHex);
    this.hemiLight.intensity = profile.hemiIntensity;
    this.duskSunLight.intensity = profile.sunIntensity;

    this.renderer.toneMappingExposure = 1.0 + this.brightnessOffset * 0.55 + profile.exposureBoost;

    if (me) {
      const eyeH = me.hidingSpotId ? 1.05 : me.crouching ? 0.95 : 1.55;
      const walkBob = me.sprinting ? Math.sin(timeSec * 12) * 0.05 : 0;
      this.camera.position.set(me.x, me.y + eyeH + walkBob, me.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = camYaw;
      this.camera.rotation.x = camPitch;

      this.playerFlashlight.color.setHex(profile.flashlightColorHex);
      this.playerFlashlight.angle = profile.flashlightAngle;
      this.playerFlashlight.penumbra = profile.flashlightPenumbra;
      this.playerFlashlight.distance = profile.flashlightDistance;
      this.playerFlashlight.intensity = profile.flashlightIntensity;

      this.playerAmbient.color.setHex(profile.ambientColorHex);
      this.playerAmbient.intensity = profile.ambientIntensity;
      this.playerAmbient.distance = profile.ambientDistance;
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

    // Pulse Spectral Node rings (visible only to Ghosts)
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
        light.intensity = 2.0;
      } else {
        light.color.setHex(0xff2a2a);
        light.intensity = 1.6 + Math.sin(timeSec * 7) * 0.6;
      }
    }

    // Update Signal Tower Beacons
    for (const b of this.beaconLights) {
      b.intensity = 2.4 + Math.sin(timeSec * 4.5) * 1.6;
    }

    // Update Campus Streetlamps (3D poles + bulbs + lights)
    for (let i = 0; i < this.streetLamps.length; i++) {
      const sl = this.streetLamps[i];
      if (isFinalRed) {
        sl.light.color.setHex(0xff3344);
        const on = Math.sin(timeSec * 10 + i) > 0;
        sl.light.intensity = on ? 2.4 : 0.4;
        sl.bulbMat.color.setHex(on ? 0xff4455 : 0x451218);
      } else if (isBlackout) {
        sl.light.color.setHex(0x6c7fa3);
        sl.light.intensity = 0.25;
        sl.bulbMat.color.setHex(0x2d3544);
      } else {
        sl.light.color.setHex(0xffc988);
        const sputter = isFlicker ? (Math.sin(timeSec * 28 + i * 5) > 0.35 ? 1.5 : 0.35) : 1.0;
        sl.light.intensity = (state.lightsOn ? 1.75 : 1.1) * sputter;
        sl.bulbMat.color.setHex(sputter > 0.6 ? 0xffdfa8 : 0x5c4a32);
      }
    }

    // Update Corridor 3D Ceiling Fluorescent Fixtures (dark/off before power, crisp fluorescent after power!)
    for (let i = 0; i < this.corridorFixtures.length; i++) {
      const cf = this.corridorFixtures[i];
      if (isFinalRed) {
        cf.light.color.setHex(0xff2e3d);
        const on = Math.sin(timeSec * 10 + i) > 0;
        cf.light.intensity = on ? 2.2 : 0.3;
        cf.tubeMat.color.setHex(on ? 0xff5566 : 0x421016);
      } else if (isBlackout) {
        cf.light.color.setHex(0x6d7ca0);
        cf.light.intensity = 0.08;
        cf.tubeMat.color.setHex(0x22272c);
      } else if (state.lightsOn) {
        cf.light.color.setHex(0xeaf2e4);
        const sputter = isFlicker ? (Math.sin(timeSec * 29 + i * 3) > 0.2 ? 1.45 : 0.3) : 1.0;
        cf.light.intensity = 1.45 * sputter;
        cf.tubeMat.color.setHex(sputter > 0.5 ? 0xe6f2dc : 0x3b423d);
      } else {
        // Unpowered corridors keep faint silhouette glow while faulty fixtures outline interior rooms
        cf.light.color.setHex(0x8fa6bd);
        cf.light.intensity = 0.38;
        cf.tubeMat.color.setHex(0x434d4f);
      }
    }

    // AC-70 / WL-16: Update all physical indoor faulty fluorescent tubes & emergency exit boxes + nearest 10-light WebGL pool
    const nvFaultDamp = profile.nvMode === 'normal' ? 1.0 : 0.55;
    for (let i = 0; i < this.faultyFixtures.length; i++) {
      const fx = this.faultyFixtures[i];
      const factor = evalFaultyLightFactor(timeSec, fx.phase, fx.mode, isBlackout, state.lightsOn, isFinalRed);
      fx.currentFactor = factor;
      const matGlow = Math.min(1.0, Math.max(0.18, factor));
      if (isFinalRed) {
        fx.emissiveMat.color.copy(this.finalRedColor).multiplyScalar(matGlow);
      } else {
        fx.emissiveMat.color.copy(fx.baseColor).multiplyScalar(matGlow);
      }
    }

    const viewerX = me?.x ?? 0;
    const viewerY = me?.y ?? 0;
    const viewerZ = me?.z ?? 0;
    const nearestIdx = selectNearestIndoorLightIndices(
      this.faultyFixtures,
      viewerX,
      viewerY,
      viewerZ,
      MAX_INDOOR_FAULT_POINT_LIGHTS,
      this.nearestIdxScratch,
      this.nearestScoreScratch,
    );
    for (let pIdx = 0; pIdx < this.indoorFaultLightPool.length; pIdx++) {
      const pl = this.indoorFaultLightPool[pIdx];
      if (pIdx < nearestIdx.length) {
        const fx = this.faultyFixtures[nearestIdx[pIdx]];
        pl.position.set(fx.x, fx.y, fx.z);
        if (isFinalRed) {
          pl.color.copy(this.finalRedColor);
        } else {
          pl.color.copy(fx.baseColor);
        }
        pl.distance = fx.distance;
        pl.intensity = fx.baseIntensity * fx.currentFactor * nvFaultDamp;
      } else {
        pl.intensity = 0;
      }
    }

    // Update World Pickups (V3.2-03: composite key prevents stale 3D model reuse across rematches!)
    const activePickupKeys = new Set<string>();
    for (const pk of state.pickups) {
      const cacheKey = `${pk.id}:${pk.kind}:${pk.itemType ?? ''}`;
      activePickupKeys.add(cacheKey);
      let grp = this.pickupGroups.get(cacheKey);
      if (!grp) {
        grp = createPickupVisual(pk.kind, pk.itemType);
        this.scene.add(grp);
        this.pickupGroups.set(cacheKey, grp);
      }
      grp.position.set(pk.x, pk.y + 0.55 + Math.sin(timeSec * 3.2 + pk.x) * 0.08, pk.z);
      grp.rotation.y = timeSec * 1.65;
    }
    for (const [key, grp] of this.pickupGroups.entries()) {
      if (!activePickupKeys.has(key)) {
        disposeObjectTree(grp);
        this.scene.remove(grp);
        this.pickupGroups.delete(key);
      }
    }

    // Update Remote Players / Ghosts / Minions (P2-03: skip allocating a hidden rig for selfId!)
    const seenIds = new Set<string>();
    for (const p of state.players) {
      if (p.id === selfId) continue;
      seenIds.add(p.id);
      let vis = this.characterMeshes.get(p.id);
      if (!vis) {
        const initArch = p.visualArchetype ?? (p.status === 'minion' ? 'minion' : 'survivor');
        vis = createCharacterVisual(initArch, this.charTex);
        this.scene.add(vis.group);
        this.characterMeshes.set(p.id, vis);
      }
      updateCharacterVisual(vis, p, timeSec, false, this.charTex);
    }
    for (const [id, vis] of this.characterMeshes.entries()) {
      if (!seenIds.has(id)) {
        vis.dispose();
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
      const scale = (1 + Math.sin(timeSec * 8 + i) * 0.25) * profile.radarScaleMultiplier;
      m.scale.setScalar(scale);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = profile.nvMode === 'ghost_nv_blind' ? 0.96 : 0.85;
      mat.color.setHex(mk.kind === 'trapped' ? 0x4ade80 : mk.kind === 'marked' ? 0xff0033 : 0xf97316);
    }

    // AC-78: Update first-person 3D pistol viewmodel (visible while armed or during brief post-shot recoil flash)
    const recoilElapsed = timeSec - this.pistolFireAtSec;
    const inRecoilTail = recoilElapsed >= 0 && recoilElapsed < 0.24;
    const canShowPistol =
      Boolean(me && me.role === 'survivor' && me.status === 'alive' && !me.hidingSpotId) &&
      (this.pistolArmed || inRecoilTail);
    this.pistolRig.root.visible = canShowPistol;
    if (canShowPistol) {
      const bobSpeed = me?.sprinting ? 11.5 : 4.2;
      const bobAmp = me?.sprinting ? 0.014 : 0.004;
      const bobX = Math.sin(timeSec * bobSpeed) * bobAmp;
      const bobY = Math.abs(Math.cos(timeSec * bobSpeed)) * bobAmp * 0.8;
      const recoilT = inRecoilTail ? Math.max(0, 1 - recoilElapsed / 0.24) : 0;
      this.pistolRig.root.position.set(0.23 + bobX, -0.205 - bobY + recoilT * 0.03, -0.43 + recoilT * 0.09);
      this.pistolRig.root.rotation.set(recoilT * 0.38, -0.05, -0.03);

      const flashActive = recoilElapsed >= 0 && recoilElapsed < 0.095;
      this.pistolRig.muzzleFlash.visible = flashActive;
      if (flashActive) {
        this.pistolRig.muzzleFlash.rotation.z = timeSec * 45;
        this.pistolRig.muzzleLight.intensity = 6.5 * (1 - recoilElapsed / 0.095);
      } else {
        this.pistolRig.muzzleLight.intensity = 0;
      }
    } else {
      this.pistolRig.muzzleFlash.visible = false;
      this.pistolRig.muzzleLight.intensity = 0;
    }

    window.__GAME_RENDER_STATS__ = {
      canvasWidth: this.renderer.domElement.width,
      canvasHeight: this.renderer.domElement.height,
      graphicsQuality: this.graphicsQuality,
      brightnessOffset: this.brightnessOffset,
      indoorBlend: Number(this.indoorBlend.toFixed(2)),
      hemiIntensity: Number(this.hemiLight.intensity.toFixed(2)),
      flashlightIntensity: Number(this.playerFlashlight.intensity.toFixed(2)),
      ambientIntensity: Number(this.playerAmbient.intensity.toFixed(2)),
      fogDensity: Number(this.fog.density.toFixed(4)),
      nvMode: profile.nvMode,
      faultyFixtureCount: this.faultyFixtures.length,
      activeIndoorPointLights: nearestIdx.length,
      pistolViewmodelVisible: this.pistolRig.root.visible,
    };

    this.renderer.render(this.scene, this.camera);
  }
}
