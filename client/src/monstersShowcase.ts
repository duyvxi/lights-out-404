import * as THREE from 'three';
import {
  CHARACTER_ARCHETYPES,
  CHARACTER_CATALOG,
  CHARACTER_POSES,
  clampOrbitState,
  computeShowcaseRenderSize,
  resolveMimicDisguisedState,
  type CharacterArchetype,
  type CharacterPose,
  type MimicMorphOverride,
  type OrbitCameraState,
  type ShowcaseFidelityMode,
  type ShowcaseLightMode,
} from '../../shared/characterCatalog.js';
import {
  createDetailedCharacterRig,
  updateDetailedCharacterRig,
  type DetailedCharacterRig,
} from './characterModels.js';
import { createCharacterTexturePack, createHeightChartTexture } from './characterTextures.js';

type SelectionMode = CharacterArchetype | 'lineup';

interface ShowcaseDebugHandle {
  selection: SelectionMode;
  pose: CharacterPose;
  lightMode: ShowcaseLightMode;
  fidelityMode: ShowcaseFidelityMode;
  flashlightOn: boolean;
  mimicDisguised: boolean;
  mimicOverride: MimicMorphOverride;
  autoRotate: boolean;
  drawerCollapsed: boolean;
  orbit: OrbitCameraState;
  canvasWidth: number;
  canvasHeight: number;
  activeMeshCount: number;
  allRigMeshCounts: Record<CharacterArchetype, number>;
}

declare global {
  interface Window {
    __MONSTER_SHOWCASE__?: ShowcaseDebugHandle;
  }
}

class MonsterShowcaseApp {
  private appEl = document.getElementById('showcase-app')!;
  private stageEl = document.getElementById('showcase-stage')!;
  private canvas = document.getElementById('showcase-canvas') as HTMLCanvasElement;
  private statsBadge = document.getElementById('render-stats-badge')!;
  private meshCountPill = document.getElementById('mesh-count-pill')!;
  private btnToggleDrawer = document.getElementById('btn-toggle-drawer')!;
  private characterGrid = document.getElementById('character-grid')!;
  private poseGrid = document.getElementById('pose-grid')!;
  private btnMimicMorph = document.getElementById('btn-mimic-morph')!;
  private btnLightDusk = document.getElementById('btn-light-dusk')!;
  private btnLightStudio = document.getElementById('btn-light-studio')!;
  private btnFlashlightToggle = document.getElementById('btn-flashlight-toggle')!;
  private btnAutoRotate = document.getElementById('btn-autorotate-toggle')!;
  private btnFidelityCrisp = document.getElementById('btn-fidelity-crisp')!;
  private btnFidelityLegacy = document.getElementById('btn-fidelity-legacy')!;
  private btnResetCamera = document.getElementById('btn-reset-camera')!;
  private btnBackView = document.getElementById('btn-back-view')!;

  private dossierName = document.getElementById('dossier-name')!;
  private dossierEn = document.getElementById('dossier-en')!;
  private dossierRole = document.getElementById('dossier-role')!;
  private dossierHeight = document.getElementById('dossier-height')!;
  private dossierSummary = document.getElementById('dossier-summary')!;
  private dossierFeatures = document.getElementById('dossier-features')!;
  private skillNameHint = document.getElementById('skill-name-hint')!;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private fog: THREE.FogExp2;

  private hemiLight: THREE.HemisphereLight;
  private keyDirLight: THREE.DirectionalLight;
  private rimDirLight: THREE.DirectionalLight;
  private camFlashlight: THREE.SpotLight;
  private camAmbient: THREE.PointLight;
  private flashlightTarget = new THREE.Object3D();

  private texPack = createCharacterTexturePack();
  private heightChartTex = createHeightChartTexture();
  private stageDisposables: Array<{ dispose: () => void }> = [];
  private rigs = new Map<CharacterArchetype, DetailedCharacterRig>();
  private rigContainer = new THREE.Group();

  private selection: SelectionMode = 'warden';
  private pose: CharacterPose = 'idle';
  private lightMode: ShowcaseLightMode = 'dusk_flashlight';
  private fidelityMode: ShowcaseFidelityMode = 'crisp_ps1';
  private flashlightOn = true;
  private mimicOverride: MimicMorphOverride = 'auto';
  private lastMimicRenderedDisguised = false;
  private autoRotate = false;
  private drawerCollapsed = false;
  private rafId = 0;

  private orbit: OrbitCameraState = { azimuth: 0.34, polar: 1.38, distance: 3.4 };
  private targetCenter = new THREE.Vector3(0, 1.12, 0);

  // Pointer & pinch orbit state
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastTime = performance.now();
  private elapsedSec = 0;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161b26);
    this.fog = new THREE.FogExp2(0x161b26, 0.048);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 60);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0x6b7fa8, 0x1c1824, 0.52);
    this.scene.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(0xffe2be, 0.42);
    this.keyDirLight.position.set(3.2, 5.0, 4.0);
    this.scene.add(this.keyDirLight);

    this.rimDirLight = new THREE.DirectionalLight(0x7ca2dc, 0.62);
    this.rimDirLight.position.set(-3.5, 4.2, -4.5);
    this.scene.add(this.rimDirLight);

    // Camera-mounted Flashlight + subtle close rim fill
    this.camFlashlight = new THREE.SpotLight(0xfff1d0, 16.5, 20, Math.PI / 5.0, 0.56, 1.15);
    this.camFlashlight.position.set(0.18, -0.06, 0);
    this.camera.add(this.camFlashlight);
    this.scene.add(this.flashlightTarget);
    this.camFlashlight.target = this.flashlightTarget;

    this.camAmbient = new THREE.PointLight(0xd9e4ff, 0.34, 6.5);
    this.camera.add(this.camAmbient);
    this.scene.add(this.camera);

    this.buildStageEnvironment();
    this.buildAllRigs();
    this.scene.add(this.rigContainer);

    this.buildUiButtons();
    this.bindEvents();

    this.applySelection('warden');
    this.applyLighting();
    this.resize();
    this.syncDebugHandle();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private buildStageEnvironment(): void {
    // Circular retro terrazzo pedestal
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x262c33,
      roughness: 0.9,
      metalness: 0.08,
    });
    const pedGeo = new THREE.CylinderGeometry(4.4, 4.6, 0.16, 36);
    const ped = new THREE.Mesh(pedGeo, floorMat);
    ped.position.y = -0.08;
    this.scene.add(ped);
    this.stageDisposables.push(floorMat, pedGeo);

    // Subtle concentric calibration rings on stage floor
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x9ee8a6,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    });
    this.stageDisposables.push(ringMat);
    for (const r of [0.85, 2.2, 3.8]) {
      const rGeo = new THREE.RingGeometry(r - 0.015, r, 48);
      const ring = new THREE.Mesh(rGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.004;
      this.scene.add(ring);
      this.stageDisposables.push(rGeo);
    }

    // Calibrated Height Chart Wall (single-sided FrontSide so orbiting 180 deg behind stays unobstructed!)
    const chartMat = new THREE.MeshStandardMaterial({
      map: this.heightChartTex,
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.FrontSide,
    });
    const chartGeo = new THREE.PlaneGeometry(7.6, 2.8);
    const chartWall = new THREE.Mesh(chartGeo, chartMat);
    chartWall.position.set(0, 1.4, -1.75);
    this.scene.add(chartWall);
    this.stageDisposables.push(chartMat, chartGeo);

    // Ground-level dim retro red-amber rim lamps flanking chart wall
    const leftLamp = new THREE.PointLight(0xf59e0b, 0.55, 6);
    leftLamp.position.set(-3.2, 2.5, -1.2);
    const rightLamp = new THREE.PointLight(0x38bdf8, 0.45, 6);
    rightLamp.position.set(3.2, 2.5, -1.2);
    this.scene.add(leftLamp, rightLamp);
  }

  private buildAllRigs(): void {
    for (const id of CHARACTER_ARCHETYPES) {
      const rig = createDetailedCharacterRig(id, this.texPack);
      rig.root.visible = false;
      this.rigContainer.add(rig.root);
      this.rigs.set(id, rig);
    }
  }

  private buildUiButtons(): void {
    this.characterGrid.innerHTML = '';
    for (const id of CHARACTER_ARCHETYPES) {
      const meta = CHARACTER_CATALOG[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-btn';
      btn.dataset.select = id;
      btn.innerHTML = `<span>${meta.name}</span><span class="char-sub">${meta.heightMeters.toFixed(2)}m</span>`;
      btn.addEventListener('click', () => this.applySelection(id));
      this.characterGrid.appendChild(btn);
    }

    const lineupBtn = document.createElement('button');
    lineupBtn.type = 'button';
    lineupBtn.className = 'char-btn lineup-btn';
    lineupBtn.dataset.select = 'lineup';
    lineupBtn.textContent = '★ 全员身高同屏对比（6 角色并排）';
    lineupBtn.addEventListener('click', () => this.applySelection('lineup'));
    this.characterGrid.appendChild(lineupBtn);

    this.poseGrid.innerHTML = '';
    for (const p of CHARACTER_POSES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pose-btn' + (p.id === this.pose ? ' active' : '');
      btn.dataset.pose = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => this.applyPose(p.id));
      this.poseGrid.appendChild(btn);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('blur', () => {
      this.activePointers.clear();
      this.lastPinchDist = 0;
    });
    window.addEventListener('pagehide', () => this.dispose());

    this.btnToggleDrawer.addEventListener('click', () => {
      this.drawerCollapsed = !this.drawerCollapsed;
      this.appEl.classList.toggle('drawer-collapsed', this.drawerCollapsed);
      this.btnToggleDrawer.textContent = this.drawerCollapsed ? '展开面板' : '收起面板';
      this.resize();
    });

    this.btnMimicMorph.addEventListener('click', () => {
      const currentlyDisguised = resolveMimicDisguisedState(
        'mimic',
        this.pose,
        this.elapsedSec,
        this.mimicOverride,
      );
      // Explicit user click always locks into the opposite form regardless of current pose
      this.mimicOverride = currentlyDisguised ? 'reveal' : 'disguise';
      this.updateMimicMorphButton();
      this.syncDebugHandle();
    });

    this.btnLightDusk.addEventListener('click', () => {
      this.lightMode = 'dusk_flashlight';
      this.applyLighting();
    });

    this.btnLightStudio.addEventListener('click', () => {
      this.lightMode = 'studio_bright';
      this.applyLighting();
    });

    this.btnFlashlightToggle.addEventListener('click', () => {
      this.flashlightOn = !this.flashlightOn;
      this.applyLighting();
    });

    this.btnAutoRotate.addEventListener('click', () => {
      this.autoRotate = !this.autoRotate;
      this.btnAutoRotate.classList.toggle('active', this.autoRotate);
      this.btnAutoRotate.textContent = this.autoRotate ? '🔄 慢速自转：开' : '🔄 慢速自转：关';
      this.syncDebugHandle();
    });

    this.btnFidelityCrisp.addEventListener('click', () => {
      this.fidelityMode = 'crisp_ps1';
      this.btnFidelityCrisp.classList.add('active');
      this.btnFidelityLegacy.classList.remove('active');
      this.resize();
    });

    this.btnFidelityLegacy.addEventListener('click', () => {
      this.fidelityMode = 'legacy_blur';
      this.btnFidelityLegacy.classList.add('active');
      this.btnFidelityCrisp.classList.remove('active');
      this.resize();
    });

    this.btnResetCamera.addEventListener('click', () => this.resetCamera(false));
    this.btnBackView.addEventListener('click', () => this.resetCamera(true));

    // Pointer / Touch 360° Orbit + Two-Finger Pinch Zoom
    this.stageEl.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button, a')) return;
      try {
        this.stageEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events without active pointer id
      }
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 2) {
        this.lastPinchDist = this.getPinchDistance();
      }
    });

    this.stageEl.addEventListener('pointermove', (e) => {
      const prev = this.activePointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        const next = clampOrbitState(
          this.orbit.azimuth - dx * 0.0085,
          this.orbit.polar - dy * 0.0065,
          this.orbit.distance,
        );
        this.orbit = next;
        this.syncDebugHandle();
      } else if (this.activePointers.size === 2) {
        const dist = this.getPinchDistance();
        if (this.lastPinchDist > 0) {
          const delta = (this.lastPinchDist - dist) * 0.014;
          this.orbit = clampOrbitState(this.orbit.azimuth, this.orbit.polar, this.orbit.distance + delta);
          this.syncDebugHandle();
        }
        this.lastPinchDist = dist;
      }
    });

    const releasePointer = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
      }
    };
    this.stageEl.addEventListener('pointerup', releasePointer);
    this.stageEl.addEventListener('pointercancel', releasePointer);
    this.stageEl.addEventListener('lostpointercapture', releasePointer);

    this.stageEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY * 0.0032;
        this.orbit = clampOrbitState(this.orbit.azimuth, this.orbit.polar, this.orbit.distance + delta);
        this.syncDebugHandle();
      },
      { passive: false },
    );
  }

  private getPinchDistance(): number {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private getFramingDistOffset(): number {
    const h = this.stageEl.clientHeight || window.innerHeight;
    return h <= 460 ? 0.35 : 0;
  }

  private applySelection(mode: SelectionMode): void {
    this.selection = mode;
    this.mimicOverride = 'auto';

    // Highlight active selector button
    this.characterGrid.querySelectorAll<HTMLButtonElement>('.char-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.select === mode);
    });

    if (mode === 'lineup') {
      const spacing = 1.15;
      const startX = -((CHARACTER_ARCHETYPES.length - 1) * spacing) / 2;
      let totalMeshes = 0;
      CHARACTER_ARCHETYPES.forEach((id, idx) => {
        const rig = this.rigs.get(id)!;
        rig.root.visible = true;
        rig.root.position.set(startX + idx * spacing, 0, 0);
        rig.root.rotation.y = 0;
        totalMeshes += rig.meshCount;
      });
      this.meshCountPill.textContent = `总计 ${totalMeshes} 部件`;
      this.dossierName.textContent = '全员身高与体格对照';
      this.dossierEn.textContent = 'ALL 6 ENTITIES · SCALE LINEUP';
      this.dossierRole.textContent = '6 角色同屏';
      this.dossierHeight.textContent = '1.72m ~ 2.08m';
      this.dossierSummary.textContent =
        '从左到右依次为：断电宿管(2.08m尸僵老宿管)、404伪人(2.05m)、水房怨灵(1.74m光脚湿发僵笑)、听声盲魔(1.94m无眼畸变校服)、新版幸存者(1.72m)、伥鬼(1.72m熟人替身)。';
      this.dossierFeatures.innerHTML = [
        '背景标尺墙已精确标定 0.5m / 1.0m / 1.5m / 1.72m 人类基准 / 2.0m / 2.5m',
        '可拖拽旋转对比 4 大怪物相对于 1.72m 幸存者的压迫体型与剪影辨识度',
        '切换「实战暮色+手电」即可模拟夜晚走廊迎面撞见的压迫感',
      ]
        .map((f) => `<li>${f}</li>`)
        .join('');
      this.skillNameHint.textContent = '全员同步演示';
      this.btnMimicMorph.classList.add('hidden');
      this.targetCenter.set(0, 1.1, 0);
      this.orbit = clampOrbitState(0.06, 1.42, 6.9);
    } else {
      for (const [id, rig] of this.rigs.entries()) {
        rig.root.visible = id === mode;
        rig.root.position.set(0, 0, 0);
        rig.root.rotation.y = 0;
      }
      const meta = CHARACTER_CATALOG[mode];
      const rig = this.rigs.get(mode)!;
      this.meshCountPill.textContent = `${rig.meshCount} 个 3D 部件`;
      this.dossierName.textContent = meta.name;
      this.dossierEn.textContent = meta.englishName;
      this.dossierRole.textContent = meta.roleBadge;
      this.dossierHeight.textContent = `${meta.heightMeters.toFixed(2)}m`;
      this.dossierSummary.textContent = meta.summary;
      this.dossierFeatures.innerHTML = meta.signatureFeatures.map((f) => `<li>${f}</li>`).join('');
      this.skillNameHint.textContent = meta.skillAnimLabel;
      this.btnMimicMorph.classList.toggle('hidden', mode !== 'mimic');
      this.updateMimicMorphButton();
      this.targetCenter.set(0, meta.focusY, 0);
      this.orbit = clampOrbitState(0.32, 1.38, meta.defaultCameraDist + this.getFramingDistOffset());
    }

    this.syncDebugHandle();
  }

  private updateMimicMorphButton(): void {
    const isDisguised = resolveMimicDisguisedState('mimic', this.pose, this.elapsedSec, this.mimicOverride);
    this.lastMimicRenderedDisguised = isDisguised;
    this.btnMimicMorph.classList.toggle('disguised', isDisguised);
    const modeTag = this.mimicOverride === 'auto' && this.pose === 'skill' ? '技能自动变形·' : '';
    this.btnMimicMorph.textContent = isDisguised
      ? `😱 ${modeTag}当前【画皮伪装（舍友）】→ 点击锁定撕皮真身！`
      : `🎭 ${modeTag}当前【撕皮真身】→ 点击锁定伪装舍友`;
  }

  private applyPose(pose: CharacterPose): void {
    this.pose = pose;
    if (pose === 'skill') {
      // Entering skill pose resumes the live disguise -> reveal cycle unless user clicks manual lock
      this.mimicOverride = 'auto';
    }
    this.poseGrid.querySelectorAll<HTMLButtonElement>('.pose-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pose === pose);
    });
    if (this.selection === 'mimic') {
      this.updateMimicMorphButton();
    }
    this.syncDebugHandle();
  }

  private applyLighting(): void {
    const isStudio = this.lightMode === 'studio_bright';
    this.btnLightDusk.classList.toggle('active', !isStudio);
    this.btnLightStudio.classList.toggle('active', isStudio);

    this.btnFlashlightToggle.classList.toggle('active', this.flashlightOn);
    this.btnFlashlightToggle.textContent = this.flashlightOn ? '🔦 手电筒：开启' : '🔦 手电筒：关闭';

    if (isStudio) {
      this.scene.background = new THREE.Color(0x28303d);
      this.fog.color.setHex(0x28303d);
      this.fog.density = 0.014;
      this.hemiLight.color.setHex(0xf4f7fb);
      this.hemiLight.groundColor.setHex(0x545b68);
      this.hemiLight.intensity = 1.45;
      this.keyDirLight.color.setHex(0xfff6e5);
      this.keyDirLight.intensity = 1.25;
      this.rimDirLight.color.setHex(0xa8ccff);
      this.rimDirLight.intensity = 0.85;
      this.camFlashlight.intensity = this.flashlightOn ? 3.5 : 0;
      this.camAmbient.intensity = 0.45;
    } else {
      // Eerie blue-hour dusk: dark atmospheric base where flashlight dramatically reveals horror details!
      this.scene.background = new THREE.Color(0x141824);
      this.fog.color.setHex(0x141824);
      this.fog.density = 0.052;
      this.hemiLight.color.setHex(0x6376a0);
      this.hemiLight.groundColor.setHex(0x16141e);
      this.hemiLight.intensity = 0.44;
      this.keyDirLight.color.setHex(0xffc994);
      this.keyDirLight.intensity = 0.28;
      this.rimDirLight.color.setHex(0x6c90cc);
      this.rimDirLight.intensity = 0.56;
      this.camFlashlight.intensity = this.flashlightOn ? 18.0 : 0;
      this.camAmbient.intensity = this.flashlightOn ? 0.34 : 0.22;
    }

    this.syncDebugHandle();
  }

  private resetCamera(backView: boolean): void {
    if (this.selection === 'lineup') {
      this.orbit = clampOrbitState(backView ? Math.PI : 0.06, 1.42, 6.9);
    } else {
      const meta = CHARACTER_CATALOG[this.selection];
      this.orbit = clampOrbitState(
        backView ? Math.PI - 0.25 : 0.32,
        1.38,
        meta.defaultCameraDist + this.getFramingDistOffset(),
      );
    }
    this.syncDebugHandle();
  }

  private resize(): void {
    const cssW = Math.max(1, this.stageEl.clientWidth);
    const cssH = Math.max(1, this.stageEl.clientHeight);
    const sz = computeShowcaseRenderSize(cssW, cssH, this.fidelityMode, window.devicePixelRatio || 1);
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(sz.width, sz.height, false);
    const modeLabel = this.fidelityMode === 'crisp_ps1' ? 'PS1 清晰' : '旧版 0.62×';
    this.statsBadge.textContent = `${modeLabel} · ${sz.width}×${sz.height}`;
    this.syncDebugHandle();
  }

  private getActiveMeshCount(): number {
    if (this.selection === 'lineup') {
      let total = 0;
      for (const rig of this.rigs.values()) total += rig.meshCount;
      return total;
    }
    return this.rigs.get(this.selection)?.meshCount ?? 0;
  }

  private syncDebugHandle(): void {
    const counts = {} as Record<CharacterArchetype, number>;
    for (const id of CHARACTER_ARCHETYPES) {
      counts[id] = this.rigs.get(id)?.meshCount ?? 0;
    }
    const mimicDisguisedNow = resolveMimicDisguisedState(
      'mimic',
      this.pose,
      this.elapsedSec,
      this.selection === 'mimic' ? this.mimicOverride : 'auto',
    );
    window.__MONSTER_SHOWCASE__ = {
      selection: this.selection,
      pose: this.pose,
      lightMode: this.lightMode,
      fidelityMode: this.fidelityMode,
      flashlightOn: this.flashlightOn,
      mimicDisguised: mimicDisguisedNow,
      mimicOverride: this.mimicOverride,
      autoRotate: this.autoRotate,
      drawerCollapsed: this.drawerCollapsed,
      orbit: { ...this.orbit },
      canvasWidth: this.canvas.width,
      canvasHeight: this.canvas.height,
      activeMeshCount: this.getActiveMeshCount(),
      allRigMeshCounts: counts,
    };
  }

  private dispose(): void {
    cancelAnimationFrame(this.rafId);
    for (const rig of this.rigs.values()) rig.dispose();
    this.rigs.clear();
    for (const res of this.stageDisposables) res.dispose();
    this.stageDisposables = [];
    this.texPack.dispose();
    this.heightChartTex.dispose();
    this.renderer.dispose();
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsedSec += dt;

    if (this.autoRotate && this.activePointers.size === 0) {
      this.orbit = clampOrbitState(this.orbit.azimuth + dt * 0.45, this.orbit.polar, this.orbit.distance);
      if (window.__MONSTER_SHOWCASE__) {
        window.__MONSTER_SHOWCASE__.orbit = { ...this.orbit };
      }
    }

    // Position orbit camera
    const sinP = Math.sin(this.orbit.polar);
    const cosP = Math.cos(this.orbit.polar);
    const camX = this.targetCenter.x + this.orbit.distance * sinP * Math.sin(this.orbit.azimuth);
    const camY = this.targetCenter.y + this.orbit.distance * cosP;
    const camZ = this.targetCenter.z + this.orbit.distance * sinP * Math.cos(this.orbit.azimuth);
    this.camera.position.set(camX, Math.max(0.25, camY), camZ);
    this.camera.lookAt(this.targetCenter);
    this.flashlightTarget.position.copy(this.targetCenter);

    // Animate visible rigs
    for (const [id, rig] of this.rigs.entries()) {
      if (!rig.root.visible) continue;
      const mimicOverrideForRig: MimicMorphOverride =
        id === 'mimic' ? (this.selection === 'mimic' ? this.mimicOverride : 'auto') : 'auto';
      updateDetailedCharacterRig(rig, this.pose, this.elapsedSec, {
        mimicOverride: mimicOverrideForRig,
        flashlightOn: this.flashlightOn,
      });
    }

    // Keep Mimic button & debug handle synced during auto skill morph cycle
    if (this.selection === 'mimic' && this.mimicOverride === 'auto' && this.pose === 'skill') {
      const nowDisguised = resolveMimicDisguisedState('mimic', this.pose, this.elapsedSec, 'auto');
      if (nowDisguised !== this.lastMimicRenderedDisguised) {
        this.updateMimicMorphButton();
        this.syncDebugHandle();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };
}

new MonsterShowcaseApp();
