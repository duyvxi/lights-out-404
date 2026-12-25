import { getFloorLabel, getMapData } from '../../../shared/mapData.js';
import type { GameStateSnapshot } from '../../../shared/protocol.js';

/**
 * 5-Second Fixed Campus Blueprint Overlay (AC-30 / WL-10).
 * Shows building layouts, player's current position, fuse panels, dual exits, and detention cells.
 * NEVER renders Ghost or Minion locations!
 */
export class MapBoardUI {
  private overlay = document.getElementById('map-board-overlay');
  private canvas = document.getElementById('map-board-canvas') as HTMLCanvasElement | null;
  private countdownEl = document.getElementById('map-board-countdown');

  update(state: GameStateSnapshot, selfId: string): void {
    if (!this.overlay || !this.canvas) return;
    const me = state.players.find((p) => p.id === selfId);
    const timer = me?.mapBoardTimer ?? 0;

    if (!me || timer <= 0 || me.role !== 'survivor' || me.status !== 'alive') {
      this.overlay.classList.add('hidden');
      return;
    }

    this.overlay.classList.remove('hidden');
    if (this.countdownEl) {
      this.countdownEl.textContent = `低头查看校园平面图 · ${timer.toFixed(1)}s 后自动收起（移动或按 E 关闭 · 注意身后！）`;
    }

    const map = getMapData(state.mapId);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const W = this.canvas.width;
    const H = this.canvas.height;
    const pad = 22;
    const minX = map.bounds.minX;
    const maxX = map.bounds.maxX;
    const minZ = map.bounds.minZ;
    const maxZ = map.bounds.maxZ;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    const toX = (wx: number) => pad + ((wx - minX) / spanX) * (W - pad * 2);
    const toY = (wz: number) => pad + ((wz - minZ) / spanZ) * (H - pad * 2);

    // Vintage weathered blueprint background
    ctx.fillStyle = '#121814';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(158, 232, 166, 0.14)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // Outer boundary
    ctx.strokeStyle = '#5c7260';
    ctx.lineWidth = 2;
    ctx.strokeRect(toX(-58), toY(-48), toX(58) - toX(-58), toY(48) - toY(-48));

    // Draw B1 tunnels subtly in dashed rust-orange
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.fillStyle = 'rgba(234, 88, 12, 0.16)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.65)';
    for (const r of map.rooms) {
      if (r.floor !== -1) continue;
      const rx = toX(r.minX);
      const ry = toY(r.minZ);
      const rw = toX(r.maxX) - rx;
      const rh = toY(r.maxZ) - ry;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }
    ctx.restore();

    // Draw 1F & 2F main zones
    const groupColor: Record<string, string> = {
      dorm: 'rgba(217, 119, 6, 0.25)',
      teaching: 'rgba(16, 185, 129, 0.22)',
      canteen: 'rgba(234, 179, 8, 0.2)',
      bathhouse: 'rgba(56, 189, 248, 0.24)',
      skybridge: 'rgba(56, 189, 248, 0.45)',
      courtyard: 'rgba(30, 41, 59, 0.14)',
      backhill: 'rgba(22, 101, 52, 0.18)',
    };

    for (const r of map.rooms) {
      if (r.floor === -1 || r.zoneGroup === 'courtyard') continue;
      const rx = toX(r.minX);
      const ry = toY(r.minZ);
      const rw = toX(r.maxX) - rx;
      const rh = toY(r.maxZ) - ry;
      ctx.fillStyle = groupColor[r.zoneGroup] ?? 'rgba(148, 163, 184, 0.2)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = r.floor === 1 ? 'rgba(186, 230, 253, 0.55)' : 'rgba(158, 232, 166, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // Major Zone Labels
    ctx.font = 'bold 11px "Courier New", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('西区·老宿舍楼(1F/2F)', toX(-43), toY(8));
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText('北区·废弃教学楼(1F/2F)', toX(0), toY(-36));
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('东区·大澡堂', toX(43), toY(-4));
    ctx.fillStyle = '#fcd34d';
    ctx.fillText('东区·旧食堂', toX(43), toY(18));
    ctx.fillStyle = '#fdba74';
    ctx.fillText('B1 地下锅炉大堂', toX(0), toY(0));
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('中央雾夜中庭 · 红灯塔', toX(0), toY(11));

    // Draw Detention Cells (amber squares)
    for (const c of map.detentionCells) {
      const cx = toX(c.trapPoint.x);
      const cy = toY(c.trapPoint.z);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
    }

    // Draw Dual Exit Gates (bright green stars/rects)
    for (const g of map.exitGates) {
      const gx = toX(g.controlPoint.x);
      const gy = toY(g.controlPoint.z);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(gx, gy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dcfce7';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('★逃生门', gx, gy - 9);
    }

    // Draw Active Fuse Panels (Red = Unrepaired, Green = Repaired)
    for (const fp of state.fusePanels) {
      if (!fp.active) continue;
      const fx = toX(fp.x);
      const fy = toY(fp.z);
      ctx.fillStyle = fp.repaired ? '#22c55e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(fx, fy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw SELF position & facing direction (STRICT WL-10: NEVER draw Ghosts or Minions!)
    const px = toX(me.x);
    const py = toY(me.z);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`你 (${getFloorLabel(me.y)})`, px, py - 10);
  }
}
