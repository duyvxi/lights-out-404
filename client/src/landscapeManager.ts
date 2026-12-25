import { computeLandscapeLayout, type LandscapeLayout } from '../../shared/viewport.js';

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

export class LandscapeManager {
  private viewportEl: HTMLElement;
  private summaryEl: HTMLElement;
  private settingsEl: HTMLElement | null;
  private hintToastEl: HTMLElement | null;
  private fullscreenBtn: HTMLElement | null;
  private onLayoutChange: (layout: LandscapeLayout) => void;

  private enforceLandscape = false;
  private settingsOpen = false;
  private currentLayout: LandscapeLayout;
  private hintShownForCurrentSession = false;
  private hintTimer: number | null = null;

  constructor(
    viewportEl: HTMLElement,
    summaryEl: HTMLElement,
    onLayoutChange: (layout: LandscapeLayout) => void,
    settingsEl?: HTMLElement | null,
  ) {
    this.viewportEl = viewportEl;
    this.summaryEl = summaryEl;
    this.settingsEl = settingsEl ?? null;
    this.hintToastEl = document.getElementById('landscape-hint-toast');
    this.fullscreenBtn = document.getElementById('btn-fullscreen-landscape');
    this.onLayoutChange = onLayoutChange;

    this.currentLayout = this.measure();
    this.apply();

    const handleResize = () => this.refresh();
    const handleFullscreenChange = () => {
      this.updateFullscreenButtonLabel();
      this.refresh();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    this.fullscreenBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleNativeLandscapeFullscreen();
    });
  }

  get layout(): LandscapeLayout {
    return this.currentLayout;
  }

  setEnforceLandscape(enforce: boolean): void {
    if (this.enforceLandscape === enforce) {
      this.refresh();
      return;
    }
    this.enforceLandscape = enforce;
    if (!enforce) {
      this.hintShownForCurrentSession = false;
      this.hideHint();
    }
    this.refresh();
  }

  setSettingsOpen(open: boolean): void {
    if (this.settingsOpen === open) {
      this.refresh();
      return;
    }
    this.settingsOpen = open;
    this.refresh();
  }

  refresh(): void {
    this.currentLayout = this.measure();
    this.apply();
    this.onLayoutChange(this.currentLayout);
  }

  /**
   * Must be invoked inside a user gesture (e.g., button click).
   * Only runs on mobile/touch viewports (V2.1-01) so desktop players are never forced into fullscreen.
   * Silently catches both synchronous throws and rejected promises (V2.1-02).
   */
  requestNativeLandscapeFullscreen(): void {
    this.currentLayout = this.measure();
    if (!this.currentLayout.isMobileLike) {
      return;
    }

    const docEl = document.documentElement as WebkitElement;

    const tryLockOrientation = () => {
      try {
        const orient = screen.orientation as LockableScreenOrientation | undefined;
        if (orient && typeof orient.lock === 'function') {
          Promise.resolve(orient.lock('landscape')).catch(() => {
            // Expected on iOS Safari, WeChat WebView, or OS-locked orientations
          });
        }
      } catch {
        // Ignore synchronous SecurityError / TypeError in restricted WebViews
      }
    };

    try {
      if (!this.getFullscreenElement()) {
        const req =
          typeof docEl.requestFullscreen === 'function'
            ? docEl.requestFullscreen()
            : typeof docEl.webkitRequestFullscreen === 'function'
              ? docEl.webkitRequestFullscreen()
              : undefined;
        if (req && typeof (req as Promise<void>).then === 'function') {
          (req as Promise<void>).then(tryLockOrientation).catch(() => {
            tryLockOrientation();
          });
        } else {
          tryLockOrientation();
        }
      } else {
        tryLockOrientation();
      }
    } catch {
      tryLockOrientation();
    }
  }

  toggleNativeLandscapeFullscreen(): void {
    if (this.getFullscreenElement()) {
      const doc = document as WebkitDocument;
      try {
        const res =
          typeof doc.exitFullscreen === 'function'
            ? doc.exitFullscreen()
            : typeof doc.webkitExitFullscreen === 'function'
              ? doc.webkitExitFullscreen()
              : undefined;
        Promise.resolve(res).catch(() => {});
      } catch {
        // Ignore synchronous exit fullscreen failures
      }
    } else {
      this.requestNativeLandscapeFullscreen();
    }
  }

  private getFullscreenElement(): Element | null {
    const doc = document as WebkitDocument;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  private measure(): LandscapeLayout {
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const activeEnforce = this.enforceLandscape || this.settingsOpen;
    return computeLandscapeLayout(vw, vh, activeEnforce, coarse, hasTouch);
  }

  private apply(): void {
    const { rotated, logicalWidth, logicalHeight, isMobileLike } = this.currentLayout;

    const managedEls: HTMLElement[] = [this.viewportEl, this.summaryEl];
    if (this.settingsEl) managedEls.push(this.settingsEl);

    for (const el of managedEls) {
      const shouldRotateEl =
        el === this.settingsEl ? rotated && this.settingsOpen : rotated && this.enforceLandscape;
      el.classList.toggle('force-landscape', shouldRotateEl);
      if (shouldRotateEl) {
        el.style.width = `${logicalWidth}px`;
        el.style.height = `${logicalHeight}px`;
      } else {
        el.style.width = '';
        el.style.height = '';
      }
    }

    document.documentElement.classList.toggle(
      'mobile-landscape-active',
      isMobileLike && (this.enforceLandscape || this.settingsOpen),
    );

    if (this.fullscreenBtn) {
      this.fullscreenBtn.classList.toggle('hidden', !isMobileLike);
      this.updateFullscreenButtonLabel();
    }

    if (rotated && this.enforceLandscape && !this.hintShownForCurrentSession) {
      this.hintShownForCurrentSession = true;
      this.showHint();
    } else if (!rotated || !this.enforceLandscape) {
      this.hideHint();
    }
  }

  private updateFullscreenButtonLabel(): void {
    if (!this.fullscreenBtn) return;
    this.fullscreenBtn.textContent = this.getFullscreenElement() ? '退出全屏' : '全屏横屏';
  }

  private showHint(): void {
    if (!this.hintToastEl) return;
    this.hintToastEl.classList.remove('hidden');
    if (this.hintTimer !== null) {
      window.clearTimeout(this.hintTimer);
    }
    this.hintTimer = window.setTimeout(() => {
      this.hideHint();
    }, 3500);
  }

  private hideHint(): void {
    if (this.hintTimer !== null) {
      window.clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    this.hintToastEl?.classList.add('hidden');
  }
}
