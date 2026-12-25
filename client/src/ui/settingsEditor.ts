import {
  BRIGHTNESS_OFFSET_MAX,
  BRIGHTNESS_OFFSET_MIN,
  LOOK_SENSITIVITY_MAX,
  LOOK_SENSITIVITY_MIN,
  TOUCH_CONTROL_IDS,
  TOUCH_CONTROL_METAS,
  TOUCH_CONTROL_OPACITY_MAX,
  TOUCH_CONTROL_OPACITY_MIN,
  TOUCH_CONTROL_SCALE_MAX,
  TOUCH_CONTROL_SCALE_MIN,
  clampTouchSettings,
  cloneDefaultTouchSettings,
  type TouchControlId,
  type TouchSettingsConfig,
} from '../../../shared/touchLayout.js';
import { mapTouchDeltaToViewport } from '../../../shared/viewport.js';

const STORAGE_KEY = 'lights_out_404_touch_settings_v1';

export class TouchSettingsEditor {
  private overlayEl: HTMLElement;
  private isViewportRotated: () => boolean;
  private onApply: (cfg: TouchSettingsConfig) => void;
  private onVisibilityChange: (open: boolean) => void;

  private savedConfig: TouchSettingsConfig;
  private draftConfig: TouchSettingsConfig;
  private previewRole: 'survivor' | 'ghost' = 'survivor';
  private selectedId: TouchControlId = 'tc-interact';
  private open = false;

  private stageEl: HTMLElement | null = null;
  private dragState: {
    id: TouchControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startXPct: number;
    startYPct: number;
  } | null = null;

  constructor(
    overlayEl: HTMLElement,
    options: {
      isViewportRotated: () => boolean;
      onApply: (cfg: TouchSettingsConfig) => void;
      onVisibilityChange: (open: boolean) => void;
    },
  ) {
    this.overlayEl = overlayEl;
    this.isViewportRotated = options.isViewportRotated;
    this.onApply = options.onApply;
    this.onVisibilityChange = options.onVisibilityChange;

    this.savedConfig = this.loadFromStorage();
    this.draftConfig = clampTouchSettings(this.savedConfig);
    this.applyToLiveDom(this.savedConfig);
    this.onApply(this.savedConfig);
  }

  getConfig(): TouchSettingsConfig {
    return this.savedConfig;
  }

  isOpen(): boolean {
    return this.open;
  }

  show(initialRole: 'survivor' | 'ghost' = 'survivor'): void {
    this.previewRole = initialRole;
    this.draftConfig = clampTouchSettings(this.savedConfig);
    this.selectedId = initialRole === 'ghost' ? 'tc-attack' : 'tc-interact';
    this.open = true;
    this.overlayEl.classList.remove('hidden');
    this.onVisibilityChange(true);
    this.renderEditor();
  }

  hide(): void {
    if (!this.open) return;
    this.open = false;
    this.dragState = null;
    this.overlayEl.classList.add('hidden');
    this.overlayEl.innerHTML = '';
    this.onVisibilityChange(false);
  }

  applyToLiveDom(cfg: TouchSettingsConfig = this.savedConfig): void {
    for (const id of TOUCH_CONTROL_IDS) {
      // V3.3-02: 'minimap' placement is viewport-clamped via SurvivorMinimapUI.setUserLayout() in onApply
      if (id === 'minimap') continue;
      const el = document.querySelector<HTMLElement>(`#touch-controls [data-control-id="${id}"]`);
      if (!el) continue;
      const item = cfg.controls[id];
      el.style.left = `${item.xPct}%`;
      el.style.top = `${item.yPct}%`;
      el.style.transform = `translate(-50%, -50%) scale(${item.scale})`;
      el.style.opacity = String(item.opacity);
    }
  }

  private loadFromStorage(): TouchSettingsConfig {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return clampTouchSettings(JSON.parse(raw));
      }
    } catch {
      // Fallback to defaults on restricted storage
    }
    return cloneDefaultTouchSettings();
  }

  private saveToStorage(cfg: TouchSettingsConfig): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignore quota / privacy mode failures
    }
  }

  private renderEditor(): void {
    const selMeta = TOUCH_CONTROL_METAS.find((m) => m.id === this.selectedId) ?? TOUCH_CONTROL_METAS[0];
    const selItem = this.draftConfig.controls[this.selectedId];
    const scalePct = Math.round(selItem.scale * 100);
    const opacityPct = Math.round(selItem.opacity * 100);
    const sensText = `${this.draftConfig.lookSensitivity.toFixed(2)}×`;
    const brightPct = Math.round(this.draftConfig.brightnessOffset * 100);
    const brightText = brightPct === 0 ? '标准' : `${brightPct > 0 ? '+' : ''}${brightPct}%`;
    const isCrisp = this.draftConfig.graphicsQuality === 'crisp_ps1';

    const visibleMetas = TOUCH_CONTROL_METAS.filter(
      (m) => m.roleScope === 'both' || m.roleScope === this.previewRole,
    );

    this.overlayEl.innerHTML = `
      <div class="se-shell">
        <div class="se-toolbar">
          <div class="se-role-tabs">
            <button type="button" class="se-tab ${this.previewRole === 'survivor' ? 'active' : ''}" data-role="survivor">人类键位</button>
            <button type="button" class="se-tab ${this.previewRole === 'ghost' ? 'active' : ''}" data-role="ghost">厉鬼键位</button>
            <button type="button" id="se-btn-quality" class="se-tab ${isCrisp ? 'active' : ''}" title="切换渲染清晰度">${isCrisp ? '画质:PS1清晰' : '画质:经典复古'}</button>
          </div>

          <div class="se-sliders">
            <span class="se-selected-tag" id="se-selected-name">选中：${selMeta.label}</span>
            <label class="se-slider-label">
              大小 <b id="se-scale-val">${scalePct}%</b>
              <input id="se-scale-input" type="range" min="${Math.round(TOUCH_CONTROL_SCALE_MIN * 100)}" max="${Math.round(TOUCH_CONTROL_SCALE_MAX * 100)}" step="5" value="${scalePct}" />
            </label>
            <label class="se-slider-label">
              透明 <b id="se-opacity-val">${opacityPct}%</b>
              <input id="se-opacity-input" type="range" min="${Math.round(TOUCH_CONTROL_OPACITY_MIN * 100)}" max="${Math.round(TOUCH_CONTROL_OPACITY_MAX * 100)}" step="5" value="${opacityPct}" />
            </label>
            <label class="se-slider-label">
              灵敏度 <b id="se-sens-val">${sensText}</b>
              <input id="se-sens-input" type="range" min="${Math.round(LOOK_SENSITIVITY_MIN * 100)}" max="${Math.round(LOOK_SENSITIVITY_MAX * 100)}" step="5" value="${Math.round(this.draftConfig.lookSensitivity * 100)}" />
            </label>
            <label class="se-slider-label">
              亮度 <b id="se-bright-val">${brightText}</b>
              <input id="se-bright-input" type="range" min="${Math.round(BRIGHTNESS_OFFSET_MIN * 100)}" max="${Math.round(BRIGHTNESS_OFFSET_MAX * 100)}" step="5" value="${brightPct}" />
            </label>
          </div>

          <div class="se-actions">
            <button type="button" id="se-btn-reset" class="se-btn">恢复默认</button>
            <button type="button" id="se-btn-cancel" class="se-btn">取消</button>
            <button type="button" id="se-btn-save" class="se-btn primary">保存</button>
          </div>
        </div>

        <div class="se-stage" id="se-stage">
          <div class="se-guide-tip">直接拖拽任意按键调整位置 · 点选后用上方滑条调大小与透明度（左摇杆虚线外圈 = 1.2R 疾跑线）</div>
          <div class="se-hud-ref">体力 / 手电状态条参考位</div>
          ${visibleMetas
            .map((m) => {
              const item = this.draftConfig.controls[m.id];
              const isSel = m.id === this.selectedId;
              const isJoy = m.id === 'joystick';
              const isMinimap = m.id === 'minimap';
              return `
                <div
                  class="se-item ${isJoy ? 'se-joy' : ''} ${isMinimap ? 'se-minimap' : ''} ${isSel ? 'selected' : ''}"
                  data-se-id="${m.id}"
                  style="left:${item.xPct}%;top:${item.yPct}%;width:${m.baseWidth}px;height:${m.baseHeight}px;transform:translate(-50%,-50%) scale(${item.scale});opacity:${item.opacity};"
                >
                  ${
                    isJoy
                      ? `<div class="se-joy-ring"><span>1.2R 疾跑</span></div><div class="se-joy-knob"></div>`
                      : isMinimap
                        ? `<div class="se-mm-head"><span>1F</span><span>小地图</span></div><div class="se-mm-grid">● 你 · 电闸</div>`
                        : `<span>${m.label}</span>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.stageEl = this.overlayEl.querySelector('#se-stage');
    this.bindEditorEvents();
  }

  private bindEditorEvents(): void {
    this.overlayEl.querySelectorAll<HTMLButtonElement>('.se-tab[data-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const role = btn.getAttribute('data-role') as 'survivor' | 'ghost';
        if (!role || role === this.previewRole) return;
        this.previewRole = role;
        const selMeta = TOUCH_CONTROL_METAS.find((m) => m.id === this.selectedId);
        if (selMeta && selMeta.roleScope !== 'both' && selMeta.roleScope !== role) {
          this.selectedId = role === 'ghost' ? 'tc-attack' : 'tc-interact';
        }
        this.renderEditor();
      });
    });

    const qualityBtn = this.overlayEl.querySelector<HTMLButtonElement>('#se-btn-quality');
    qualityBtn?.addEventListener('click', () => {
      this.draftConfig.graphicsQuality =
        this.draftConfig.graphicsQuality === 'crisp_ps1' ? 'classic_retro' : 'crisp_ps1';
      const isCrisp = this.draftConfig.graphicsQuality === 'crisp_ps1';
      qualityBtn.classList.toggle('active', isCrisp);
      qualityBtn.textContent = isCrisp ? '画质:PS1清晰' : '画质:经典复古';
    });

    const scaleInput = this.overlayEl.querySelector<HTMLInputElement>('#se-scale-input');
    const opacityInput = this.overlayEl.querySelector<HTMLInputElement>('#se-opacity-input');
    const sensInput = this.overlayEl.querySelector<HTMLInputElement>('#se-sens-input');
    const brightInput = this.overlayEl.querySelector<HTMLInputElement>('#se-bright-input');

    scaleInput?.addEventListener('input', () => {
      const val = Number(scaleInput.value) / 100;
      this.draftConfig.controls[this.selectedId].scale = Number(val.toFixed(2));
      const lbl = this.overlayEl.querySelector('#se-scale-val');
      if (lbl) lbl.textContent = `${scaleInput.value}%`;
      this.syncSinglePreviewNode(this.selectedId);
    });

    opacityInput?.addEventListener('input', () => {
      const val = Number(opacityInput.value) / 100;
      this.draftConfig.controls[this.selectedId].opacity = Number(val.toFixed(2));
      const lbl = this.overlayEl.querySelector('#se-opacity-val');
      if (lbl) lbl.textContent = `${opacityInput.value}%`;
      this.syncSinglePreviewNode(this.selectedId);
    });

    sensInput?.addEventListener('input', () => {
      const val = Number(sensInput.value) / 100;
      this.draftConfig.lookSensitivity = Number(val.toFixed(2));
      const lbl = this.overlayEl.querySelector('#se-sens-val');
      if (lbl) lbl.textContent = `${val.toFixed(2)}×`;
    });

    brightInput?.addEventListener('input', () => {
      const pct = Number(brightInput.value);
      this.draftConfig.brightnessOffset = Number((pct / 100).toFixed(2));
      const lbl = this.overlayEl.querySelector('#se-bright-val');
      if (lbl) lbl.textContent = pct === 0 ? '标准' : `${pct > 0 ? '+' : ''}${pct}%`;
    });

    this.overlayEl.querySelector('#se-btn-reset')?.addEventListener('click', () => {
      this.draftConfig = cloneDefaultTouchSettings();
      this.renderEditor();
    });

    this.overlayEl.querySelector('#se-btn-cancel')?.addEventListener('click', () => {
      this.hide();
    });

    this.overlayEl.querySelector('#se-btn-save')?.addEventListener('click', () => {
      this.savedConfig = clampTouchSettings(this.draftConfig);
      this.saveToStorage(this.savedConfig);
      this.applyToLiveDom(this.savedConfig);
      this.onApply(this.savedConfig);
      this.hide();
    });

    this.overlayEl.querySelectorAll<HTMLElement>('.se-item').forEach((node) => {
      node.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = node.getAttribute('data-se-id') as TouchControlId;
        if (!id) return;
        this.selectControl(id);
        const item = this.draftConfig.controls[id];
        this.dragState = {
          id,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startXPct: item.xPct,
          startYPct: item.yPct,
        };
        try {
          node.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture failures in synthetic tests
        }
      });

      node.addEventListener('pointermove', (e) => {
        if (!this.dragState || this.dragState.pointerId !== e.pointerId || !this.stageEl) return;
        const rawDx = e.clientX - this.dragState.startClientX;
        const rawDy = e.clientY - this.dragState.startClientY;
        const mapped = mapTouchDeltaToViewport(rawDx, rawDy, this.isViewportRotated());
        const stageW = Math.max(1, this.stageEl.clientWidth);
        const stageH = Math.max(1, this.stageEl.clientHeight);
        const nextX = Math.max(6, Math.min(94, this.dragState.startXPct + (mapped.dx / stageW) * 100));
        const nextY = Math.max(14, Math.min(92, this.dragState.startYPct + (mapped.dy / stageH) * 100));
        const item = this.draftConfig.controls[this.dragState.id];
        item.xPct = Number(nextX.toFixed(2));
        item.yPct = Number(nextY.toFixed(2));
        this.syncSinglePreviewNode(this.dragState.id);
      });

      const endDrag = (e: PointerEvent) => {
        if (this.dragState && this.dragState.pointerId === e.pointerId) {
          this.dragState = null;
        }
      };
      node.addEventListener('pointerup', endDrag);
      node.addEventListener('pointercancel', endDrag);
    });
  }

  private selectControl(id: TouchControlId): void {
    this.selectedId = id;
    this.overlayEl.querySelectorAll<HTMLElement>('.se-item').forEach((el) => {
      el.classList.toggle('selected', el.getAttribute('data-se-id') === id);
    });
    const meta = TOUCH_CONTROL_METAS.find((m) => m.id === id);
    const item = this.draftConfig.controls[id];
    const nameEl = this.overlayEl.querySelector('#se-selected-name');
    if (nameEl && meta) nameEl.textContent = `选中：${meta.label}`;
    const scaleInput = this.overlayEl.querySelector<HTMLInputElement>('#se-scale-input');
    const scaleVal = this.overlayEl.querySelector('#se-scale-val');
    if (scaleInput && scaleVal) {
      const pct = Math.round(item.scale * 100);
      scaleInput.value = String(pct);
      scaleVal.textContent = `${pct}%`;
    }
    const opacityInput = this.overlayEl.querySelector<HTMLInputElement>('#se-opacity-input');
    const opacityVal = this.overlayEl.querySelector('#se-opacity-val');
    if (opacityInput && opacityVal) {
      const pct = Math.round(item.opacity * 100);
      opacityInput.value = String(pct);
      opacityVal.textContent = `${pct}%`;
    }
  }

  private syncSinglePreviewNode(id: TouchControlId): void {
    const node = this.overlayEl.querySelector<HTMLElement>(`.se-item[data-se-id="${id}"]`);
    if (!node) return;
    const item = this.draftConfig.controls[id];
    node.style.left = `${item.xPct}%`;
    node.style.top = `${item.yPct}%`;
    node.style.transform = `translate(-50%, -50%) scale(${item.scale})`;
    node.style.opacity = String(item.opacity);
  }
}
