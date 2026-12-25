import { getMapData } from '../../../shared/mapData.js';
import {
  cameraYawToMinimapAngle,
  clampMinimapPlacement,
  clampPointToMinimapBounds,
  extractFloorMinimapData,
  type FloorMinimapData,
  type MinimapViewMode,
} from '../../../shared/minimap.js';
import type { FloorLevel } from '../../../shared/mapTypes.js';
import type { GameStateSnapshot } from '../../../shared/protocol.js';
import { DEFAULT_TOUCH_SETTINGS, type TouchControlLayoutItem } from '../../../shared/touchLayout.js';

export type { MinimapViewMode };

interface MinimapDebugState {
  visible: boolean;
  floor: FloorLevel;
  floorLabel: string;
  viewMode: MinimapViewMode;
  roomCount: number;
  wallCount: number;
  stairCount: number;
  fusePanelCount: number;
  exitGateCount: number;
  trappedAllyCount: number;
  sameFloorTrappedCount: number;
  otherFloorTrappedCount: number;
  containsFreePlayersOrGhosts: false;
}

declare global {
  interface Window {
    __MINIMAP_STATE__?: MinimapDebugState;
  }
}

/**
 * AC-71 / AC-72 / AC-73 / WL-17:
 * Survivor real-time multi-floor minimap HUD.
 * - Dynamically switches between B1 / 1F / 2F as player moves vertically across stairs.
 * - Displays current floor blueprint, stairs, active current-floor fuse panels, current-floor exits, and SELF position/facing.
 * - Strictly hides for Ghosts & Minions and NEVER renders Ghost, Minion, or teammate locations.
 */
export class SurvivorMinimapUI {
  private container = document.getElementById('survivor-minimap');
  private canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
  private floorBadge = document.getElementById('minimap-floor-badge');
  private exitHintEl = document.getElementById('minimap-exit-hint');
  private toggleBtn = document.getElementById('minimap-toggle-btn') as HTMLButtonElement | null;
  private expandBtn = document.getElementById('minimap-expand-btn') as HTMLButtonElement | null;

  private viewMode: MinimapViewMode = 'compact';
  private userLayout: TouchControlLayoutItem = { ...DEFAULT_TOUCH_SETTINGS.controls.minimap };
  private viewportW = Math.max(320, window.innerWidth || 1280);
  private viewportH = Math.max(240, window.innerHeight || 800);
  private lastFloor: FloorLevel | null = null;
  private floorPulseUntil = 0;

  constructor() {
    this.toggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setViewMode(this.viewMode === 'collapsed' ? 'compact' : 'collapsed');
    });

    this.expandBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setViewMode(this.viewMode === 'expanded' ? 'compact' : 'expanded');
    });

    this.canvas?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.viewMode === 'collapsed') {
        this.setViewMode('compact');
      } else {
        this.setViewMode(this.viewMode === 'expanded' ? 'compact' : 'expanded');
      }
    });

    // V3.3-01: Prevent pointer & touch gestures on the minimap from bubbling into #look-zone or spinning the camera
    const stopEvt = (e: Event) => e.stopPropagation();
    this.container?.addEventListener('pointerdown', stopEvt);
    this.container?.addEventListener('pointermove', stopEvt);
    this.container?.addEventListener('pointerup', stopEvt);
    this.container?.addEventListener('touchstart', stopEvt, { passive: true });
    this.container?.addEventListener('touchmove', stopEvt, { passive: true });
    this.container?.addEventListener('touchend', stopEvt, { passive: true });

    this.applyClampedPlacement();
  }

  setUserLayout(layout: TouchControlLayoutItem): void {
    this.userLayout = { ...layout };
    this.applyClampedPlacement();
  }

  setViewportSize(logicalW: number, logicalH: number): void {
    if (logicalW > 0 && logicalH > 0) {
      this.viewportW = logicalW;
      this.viewportH = logicalH;
      this.applyClampedPlacement();
    }
  }

  private applyClampedPlacement(): void {
    if (!this.container) return;
    const placed = clampMinimapPlacement({
      xPct: this.userLayout.xPct,
      yPct: this.userLayout.yPct,
      userScale: this.userLayout.scale,
      viewMode: this.viewMode,
      viewportW: this.viewportW,
      viewportH: this.viewportH,
    });
    this.container.style.left = `${placed.leftPct}%`;
    this.container.style.top = `${placed.topPct}%`;
    this.container.style.setProperty('--mm-effective-scale', String(placed.effectiveScale));
    this.container.style.opacity = String(this.userLayout.opacity);
  }

  setViewMode(mode: MinimapViewMode): void {
    this.viewMode = mode;
    if (!this.container) return;
    this.container.classList.toggle('collapsed', mode === 'collapsed');
    this.container.classList.toggle('expanded', mode === 'expanded');
    if (this.toggleBtn) {
      this.toggleBtn.textContent = mode === 'collapsed' ? '展开' : '收起';
    }
    if (this.expandBtn) {
      this.expandBtn.textContent = mode === 'expanded' ? '缩小' : '放大';
      this.expandBtn.classList.toggle('hidden', mode === 'collapsed');
    }
    this.applyClampedPlacement();
  }

  hide(): void {
    this.lastFloor = null;
    this.container?.classList.add('hidden');
    window.__MINIMAP_STATE__ = {
      visible: false,
      floor: 0,
      floorLabel: '1F',
      viewMode: this.viewMode,
      roomCount: 0,
      wallCount: 0,
      stairCount: 0,
      fusePanelCount: 0,
      exitGateCount: 0,
      trappedAllyCount: 0,
      sameFloorTrappedCount: 0,
      otherFloorTrappedCount: 0,
      containsFreePlayersOrGhosts: false,
    };
  }

  update(state: GameStateSnapshot, selfId: string, camYaw: number, nowMs: number): void {
    if (!this.container || !this.canvas) return;

    const map = getMapData(state.mapId);
    const data = extractFloorMinimapData(map, state, selfId);

    if (!data.visible || !data.self) {
      this.hide();
      return;
    }

    this.container.classList.remove('hidden');

    if (this.lastFloor !== null && this.lastFloor !== data.floor) {
      this.floorPulseUntil = nowMs + 1200;
    }
    this.lastFloor = data.floor;

    const pulsing = nowMs < this.floorPulseUntil;
    this.container.classList.toggle('floor-switched', pulsing);

    if (this.floorBadge) {
      const floorDesc = data.floor === -1 ? 'B1 地下' : data.floor === 1 ? '2F 二层' : '1F 一层';
      this.floorBadge.textContent = pulsing ? `切至 ${floorDesc}` : floorDesc;
    }

    if (this.exitHintEl) {
      if (data.hasExitsOnOtherFloor && this.viewMode !== 'collapsed') {
        this.exitHintEl.textContent = data.otherFloorExitHint;
        this.exitHintEl.classList.remove('hidden');
      } else {
        this.exitHintEl.classList.add('hidden');
      }
    }

    const sameFloorTrappedCount = data.trappedAllies.filter((a) => a.sameFloor).length;
    const otherFloorTrappedCount = data.trappedAllies.length - sameFloorTrappedCount;

    window.__MINIMAP_STATE__ = {
      visible: true,
      floor: data.floor,
      floorLabel: data.floorLabel,
      viewMode: this.viewMode,
      roomCount: data.rooms.length,
      wallCount: data.walls.length,
      stairCount: data.stairs.length,
      fusePanelCount: data.fusePanels.length,
      exitGateCount: data.exitGates.length,
      trappedAllyCount: data.trappedAllies.length,
      sameFloorTrappedCount,
      otherFloorTrappedCount,
      containsFreePlayersOrGhosts: false,
    };

    if (this.viewMode === 'collapsed') {
      return;
    }

    this.renderCanvas(data, camYaw, nowMs / 1000);
  }

  private renderCanvas(data: FloorMinimapData, camYaw: number, timeSec: number): void {
    const canvas = this.canvas;
    if (!canvas || !data.self) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const pad = 10;

    const { minX, maxX, minZ, maxZ } = data.bounds;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const drawW = spanX * scale;
    const drawH = spanZ * scale;
    const offsetX = (W - drawW) / 2;
    const offsetY = (H - drawH) / 2;

    const toX = (wx: number) => offsetX + (wx - minX) * scale;
    const toY = (wz: number) => offsetY + (wz - minZ) * scale;

    // 1. Dark phosphor radar backdrop + fine grid
    ctx.fillStyle = '#09110d';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(110, 231, 150, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 20) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 20) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // 2. Current-floor room fills
    const groupFill: Record<string, string> = {
      dorm: 'rgba(217, 119, 6, 0.22)',
      teaching: 'rgba(16, 185, 129, 0.2)',
      canteen: 'rgba(234, 179, 8, 0.2)',
      bathhouse: 'rgba(56, 189, 248, 0.22)',
      skybridge: 'rgba(56, 189, 248, 0.36)',
      basement: 'rgba(234, 88, 12, 0.26)',
      courtyard: 'rgba(30, 41, 59, 0.16)',
      backhill: 'rgba(22, 101, 52, 0.18)',
    };
    for (const r of data.rooms) {
      const rx = toX(r.minX);
      const ry = toY(r.minZ);
      const rw = Math.max(1, (r.maxX - r.minX) * scale);
      const rh = Math.max(1, (r.maxZ - r.minZ) * scale);
      ctx.fillStyle = groupFill[r.zoneGroup] ?? 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.22)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // 3. Current-floor walls & obstacles
    for (const w of data.walls) {
      const wx = toX(w.minX);
      const wy = toY(w.minZ);
      const ww = Math.max(1.2, (w.maxX - w.minX) * scale);
      const wh = Math.max(1.2, (w.maxZ - w.minZ) * scale);
      ctx.fillStyle = w.isLowObstacle ? 'rgba(148, 163, 184, 0.35)' : 'rgba(158, 232, 166, 0.78)';
      ctx.fillRect(wx, wy, ww, wh);
    }

    // 4. Current-floor doors
    for (const d of data.doors) {
      if (d.state === 'broken') continue;
      const dx = toX(d.x);
      const dy = toY(d.z);
      const len = Math.max(3, d.width * scale);
      ctx.strokeStyle =
        d.state === 'bolted'
          ? '#f59e0b'
          : d.state === 'open'
            ? 'rgba(74, 222, 128, 0.55)'
            : d.isCellDoor
              ? '#fb7185'
              : '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (d.orientation === 'EW') {
        ctx.moveTo(dx - len / 2, dy);
        ctx.lineTo(dx + len / 2, dy);
      } else {
        ctx.moveTo(dx, dy - len / 2);
        ctx.lineTo(dx, dy + len / 2);
      }
      ctx.stroke();
    }

    // 5. Stairs connecting this floor (amber highlight + direction arrow badge)
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const st of data.stairs) {
      const sx = toX(st.minX);
      const sy = toY(st.minZ);
      const sw = Math.max(4, (st.maxX - st.minX) * scale);
      const sh = Math.max(4, (st.maxZ - st.minZ) * scale);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.34)';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx, sy, sw, sh);

      const cx = toX(st.centerX);
      const cy = toY(st.centerZ);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(st.directionLabel, cx, cy);
    }

    // 6. Current-floor active fuse panels (Red pulse = unrepaired, Green = repaired)
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6.5);
    for (const fp of data.fusePanels) {
      const fx = toX(fp.x);
      const fy = toY(fp.z);
      if (!fp.repaired) {
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.22 + pulse * 0.28).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 7 + pulse * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = fp.repaired ? '#22c55e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 7. Current-floor exit gates (bright green diamond marker)
    for (const eg of data.exitGates) {
      const gx = toX(eg.x);
      const gy = toY(eg.z);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = eg.open ? '#4ade80' : '#16a34a';
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }

    // 7.5. Trapped teammates locked in detention cells (AC-82 / WL-17 V3.4):
    // - Same floor: vivid high-saturation crimson pulse + cage cross + rescue tag
    // - Different floor: lighter faded translucent coral/pink + floor label (clamped to border if outside bounds)
    for (const ally of data.trappedAllies) {
      if (ally.sameFloor) {
        const ax = toX(ally.x);
        const ay = toY(ally.z);
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.28 + pulse * 0.36).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ax, ay, 8.5 + pulse * 3.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(ax, ay, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Tiny vertical prison bar accent inside marker
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ax - 1.6, ay - 3.0);
        ctx.lineTo(ax - 1.6, ay + 3.0);
        ctx.moveTo(ax + 1.6, ay - 3.0);
        ctx.lineTo(ax + 1.6, ay + 3.0);
        ctx.stroke();

        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#fecaca';
        ctx.fillText(`救${Math.max(1, Math.ceil(ally.trappedTimer))}s`, ax, ay - 7.5);
      } else {
        const projected = clampPointToMinimapBounds(ally.x, ally.z, data.bounds, 1.4);
        const ax = toX(projected.x);
        const ay = toY(projected.z);

        ctx.fillStyle = `rgba(254, 202, 202, ${(0.14 + pulse * 0.12).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ax, ay, 7.0 + pulse * 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.fillStyle = 'rgba(252, 165, 165, 0.52)';
        ctx.beginPath();
        ctx.arc(ax, ay, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = 'rgba(254, 226, 226, 0.72)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();

        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = ay < 22 ? 'top' : 'bottom';
        ctx.fillStyle = 'rgba(254, 215, 215, 0.78)';
        const label = projected.clamped ? `▸${ally.floorLabel}救` : `${ally.floorLabel}救`;
        ctx.fillText(label, ax, ay < 22 ? ay + 6.5 : ay - 6.5);
      }
    }

    // 8. SELF position & live facing cone (STRICT AC-72 / AC-82 / WL-17: NEVER draw ghost, minion, or free teammates!)
    const px = toX(data.self.x);
    const py = toY(data.self.z);
    const facingAngle = cameraYawToMinimapAngle(camYaw);
    const coneSpread = 0.48; // ~55 deg vision cone
    const coneLen = 22;

    const grad = ctx.createRadialGradient(px, py, 2, px, py, coneLen);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.62)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, coneLen, facingAngle - coneSpread, facingAngle + coneSpread);
    ctx.closePath();
    ctx.fill();

    // Directional tip arrow
    const tipX = px + Math.cos(facingAngle) * 8.5;
    const tipY = py + Math.sin(facingAngle) * 8.5;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Self dot
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(px, py, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle compass 'N' indicator in top-left corner
    ctx.fillStyle = 'rgba(158, 232, 166, 0.55)';
    ctx.font = 'bold 9px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('N', 5, 4);
  }
}
