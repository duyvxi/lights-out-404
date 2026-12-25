import type { ActiveHorrorEvent, JumpscarePayload } from '../../shared/protocol.js';
import type { NightVisionMode } from '../../shared/visualModes.js';

export class VhsOverlayController {
  private staticCanvas: HTMLCanvasElement;
  private staticCtx: CanvasRenderingContext2D;
  private scareLayer: HTMLElement;
  private scareCanvas: HTMLCanvasElement;
  private scareCtx: CanvasRenderingContext2D;
  private dangerVignette: HTMLElement;
  private blindFlash: HTMLElement;
  private timestampEl: HTMLElement;
  private nightVisionEl: HTMLElement | null;
  private nvgBadgeEl: HTMLElement | null;
  private scareEndTime = 0;
  private activeScareStyle: JumpscarePayload['style'] = 'entity';
  private frameCounter = 0;

  constructor() {
    this.staticCanvas = document.getElementById('vhs-static-canvas') as HTMLCanvasElement;
    this.staticCtx = this.staticCanvas.getContext('2d')!;
    this.scareLayer = document.getElementById('jumpscare-layer')!;
    this.scareCanvas = document.getElementById('jumpscare-canvas') as HTMLCanvasElement;
    this.scareCtx = this.scareCanvas.getContext('2d')!;
    this.dangerVignette = document.getElementById('danger-vignette')!;
    this.blindFlash = document.getElementById('blind-flash')!;
    this.timestampEl = document.getElementById('vhs-timestamp')!;
    this.nightVisionEl = document.getElementById('night-vision-overlay');
    this.nvgBadgeEl = document.getElementById('nvg-status-badge');

    this.staticCanvas.width = 160;
    this.staticCanvas.height = 90;
    this.scareCanvas.width = 320;
    this.scareCanvas.height = 180;
  }

  triggerJumpscare(payload: JumpscarePayload): void {
    this.activeScareStyle = payload.style;
    this.scareEndTime = performance.now() + payload.durationMs;
    this.scareLayer.classList.remove('hidden');
    this.drawScareFrame(this.activeScareStyle);
  }

  clearScare(): void {
    this.scareEndTime = 0;
    this.scareLayer.classList.add('hidden');
  }

  clearNightVision(): void {
    if (this.nightVisionEl) {
      this.nightVisionEl.classList.add('hidden');
      this.nightVisionEl.setAttribute('data-nv-mode', 'normal');
    }
    if (this.nvgBadgeEl) {
      this.nvgBadgeEl.classList.add('hidden');
      this.nvgBadgeEl.textContent = '';
    }
  }

  update(
    elapsedSec: number,
    interference: number,
    heartbeatIntensity: number,
    blindTimer: number,
    finalEscapeRed: boolean,
    activeHorrorEvent: ActiveHorrorEvent | null = null,
    nvMode: NightVisionMode = 'normal',
    nvBadgeLabel = '',
  ): void {
    this.frameCounter++;
    const isNightVision = nvMode !== 'normal';

    if (this.nightVisionEl) {
      this.nightVisionEl.classList.toggle('hidden', !isNightVision);
      this.nightVisionEl.setAttribute('data-nv-mode', nvMode);
    }
    if (this.nvgBadgeEl) {
      this.nvgBadgeEl.classList.toggle('hidden', !isNightVision || !nvBadgeLabel);
      if (isNightVision && nvBadgeLabel) {
        this.nvgBadgeEl.textContent = nvBadgeLabel;
      }
    }

    // F-06: Boost VHS snow & tracking tear during BROADCAST / FLICKER horror events
    const eventBoost =
      activeHorrorEvent?.type === 'BROADCAST' ? 0.38 : activeHorrorEvent?.type === 'FLICKER' ? 0.16 : 0;
    const effectiveInterference = Math.min(1, interference + eventBoost);

    // Update VHS camcorder timestamp
    const totalSec = Math.floor(elapsedSec);
    const min = 14 + Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    const hh = String(2 + Math.floor(min / 60)).padStart(2, '0');
    const mm = String(min % 60).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    this.timestampEl.textContent = `REC 2004-11-04 ${hh}:${mm}:${ss} · CAM-04`;

    // Render gritty VHS static snow every 2nd frame for low CPU overhead
    if (this.frameCounter % 2 === 0) {
      const w = this.staticCanvas.width;
      const h = this.staticCanvas.height;
      const img = this.staticCtx.createImageData(w, h);
      const data = img.data;
      const boost = (isNightVision ? 0.16 : 0.12) + effectiveInterference * 0.88;
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.random() * 255 * boost;
        if (isNightVision) {
          data[i] = v * 0.42;
          data[i + 1] = Math.min(255, v * 1.18);
          data[i + 2] = v * 0.56;
        } else {
          data[i] = v;
          data[i + 1] = v * (1 - effectiveInterference * 0.25);
          data[i + 2] = v;
        }
        data[i + 3] = Math.min(255, Math.floor((isNightVision ? 44 : 35) + effectiveInterference * 200));
      }
      this.staticCtx.putImageData(img, 0, 0);
      // Horizontal VHS tracking tear bar when ghost is nearby or during broadcast
      if (effectiveInterference > 0.25) {
        this.staticCtx.fillStyle = isNightVision ? 'rgba(134, 239, 172, 0.48)' : 'rgba(255,255,255,0.45)';
        const barY = Math.floor(Math.random() * h);
        this.staticCtx.fillRect(0, barY, w, 2 + Math.floor(effectiveInterference * 6));
      }
      this.staticCanvas.style.opacity = String(
        Math.min(0.85, (isNightVision ? 0.16 : 0.1) + effectiveInterference * 0.72),
      );
    }

    // Danger red pulse vignette (also acts as iOS tactile fallback per WL-05)
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * (0.008 + heartbeatIntensity * 0.018));
    const redAlpha = finalEscapeRed
      ? 0.35 + pulse * 0.35
      : heartbeatIntensity > 0.15
        ? heartbeatIntensity * (0.3 + pulse * 0.4)
        : 0;
    const spread = Math.round(redAlpha * 140);
    this.dangerVignette.style.boxShadow = `inset 0 0 ${spread}px rgba(220, 24, 38, ${redAlpha.toFixed(2)})`;

    // Flashbulb blind whiteout
    this.blindFlash.style.opacity = blindTimer > 0 ? String(Math.min(0.96, blindTimer / 1.5)) : '0';

    // Manage jumpscare lifecycle
    if (this.scareEndTime > 0) {
      if (performance.now() >= this.scareEndTime) {
        this.scareEndTime = 0;
        this.scareLayer.classList.add('hidden');
      } else if (this.frameCounter % 2 === 0) {
        this.drawScareFrame(this.activeScareStyle);
      }
    }
  }

  private drawScareFrame(style: JumpscarePayload['style']): void {
    const ctx = this.scareCtx;
    const w = this.scareCanvas.width;
    const h = this.scareCanvas.height;
    const flicker = Math.random() > 0.5;
    ctx.fillStyle = flicker ? '#120204' : '#020203';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2 + (Math.random() - 0.5) * 14;
    const cy = h / 2 + (Math.random() - 0.5) * 10;

    // F-01: Desensitized terrifying entity face (never reveals hidden ghostType!)
    ctx.fillStyle = style === 'minion' ? '#b8c4cc' : style === 'mimic_reveal' ? '#cfc4b4' : '#d6d2c8';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 64, 82, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hollow sockets / glowing eyes
    ctx.fillStyle = '#050203';
    ctx.beginPath();
    ctx.ellipse(cx - 24, cy - 18, 16, 12, -0.15, 0, Math.PI * 2);
    ctx.ellipse(cx + 24, cy - 18, 16, 12, 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = style === 'minion' ? '#ff8a94' : '#ff1e2d';
    ctx.beginPath();
    ctx.arc(cx - 24, cy - 18, 4, 0, Math.PI * 2);
    ctx.arc(cx + 24, cy - 18, 4, 0, Math.PI * 2);
    ctx.fill();

    // Wide screaming jaw
    ctx.fillStyle = '#070102';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 32, 26, 36 + Math.random() * 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crimson VHS noise streaks
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(230,20,30,0.55)' : 'rgba(255,255,255,0.35)';
      ctx.fillRect(0, Math.random() * h, w, 2 + Math.random() * 3);
    }
  }
}
