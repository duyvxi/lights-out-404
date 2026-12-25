import { DEFAULT_MAP_ID, type MapId } from '../../shared/constants.js';
import type { GameStateSnapshot, RoomLobbySnapshot, S2CMessage } from '../../shared/protocol.js';
import { HorrorAudioEngine } from './audioEngine.js';
import { CrossPlatformControls } from './controls.js';
import { LandscapeManager } from './landscapeManager.js';
import { GameNetworkClient } from './network.js';
import { DormSceneRenderer } from './sceneBuilder.js';
import { HudUI } from './ui/hud.js';
import { LobbyUI } from './ui/lobby.js';
import { MapBoardUI } from './ui/mapBoard.js';
import { SurvivorMinimapUI } from './ui/minimap.js';
import { TouchSettingsEditor } from './ui/settingsEditor.js';
import { SummaryUI } from './ui/summary.js';
import { VhsOverlayController } from './vhsOverlay.js';

class LightsOut404App {
  private viewportEl = document.getElementById('game-viewport')!;
  private canvasEl = document.getElementById('three-canvas') as HTMLCanvasElement;
  private lobbyEl = document.getElementById('lobby-screen')!;
  private summaryEl = document.getElementById('summary-screen')!;
  private settingsOverlayEl = document.getElementById('settings-editor-overlay')!;

  private network: GameNetworkClient;
  private audio = new HorrorAudioEngine();
  private vhs = new VhsOverlayController();
  private sceneRenderer: DormSceneRenderer | null = null;
  private controls: CrossPlatformControls;
  private landscape: LandscapeManager;
  private settingsEditor: TouchSettingsEditor;
  private lobbyUI: LobbyUI;
  private hudUI: HudUI;
  private mapBoardUI = new MapBoardUI();
  private minimapUI = new SurvivorMinimapUI();
  private summaryUI: SummaryUI;

  private myPlayerId = '';
  private currentHostId = '';
  private currentMapId: MapId = DEFAULT_MAP_ID;
  private currentLobby: RoomLobbySnapshot | null = null;
  private latestState: GameStateSnapshot | null = null;
  private inMatch = false;
  private armedPistolSlot: number | null = null;
  private orientedOnce = false;
  private lastInputSendAt = 0;
  private lastSessionTouchAt = 0;
  private lastFrameAt = performance.now();

  constructor() {
    this.network = new GameNetworkClient(
      (msg) => this.handleServerMessage(msg),
      (connected, label) => this.lobbyUI.setConnectionStatus(connected, label),
    );

    this.controls = new CrossPlatformControls(this.canvasEl, {
      onInteractPress: () => this.network.send({ type: 'INTERACT_PRESS' }),
      onToggleFlashlight: () => this.network.send({ type: 'TOGGLE_FLASHLIGHT' }),
      onUseItem: (slot) => this.handleSlotTrigger(slot),
      onFirePistol: () => this.handleFirePistolTrigger(),
      onGhostAttack: () => this.network.send({ type: 'GHOST_ATTACK' }),
      onGhostSkill: (skill) => this.network.send({ type: 'GHOST_SKILL', skillIndex: skill }),
      onUserGesture: () => this.audio.unlock(),
    });

    this.landscape = new LandscapeManager(
      this.viewportEl,
      this.summaryEl,
      (layout) => {
        this.controls.setViewportRotated(layout.rotated);
        this.minimapUI.setViewportSize(layout.logicalWidth, layout.logicalHeight);
        if (this.sceneRenderer) {
          this.sceneRenderer.resize(layout.logicalWidth, layout.logicalHeight);
        }
      },
      this.settingsOverlayEl,
    );

    this.settingsEditor = new TouchSettingsEditor(this.settingsOverlayEl, {
      isViewportRotated: () => this.landscape.layout.rotated,
      onApply: (cfg) => {
        this.controls.setLookSensitivity(cfg.lookSensitivity);
        this.minimapUI.setUserLayout(cfg.controls.minimap);
        if (this.sceneRenderer) {
          this.sceneRenderer.setVisualSettings(cfg.graphicsQuality, cfg.brightnessOffset);
        }
      },
      onVisibilityChange: (open) => {
        this.landscape.setSettingsOpen(open);
        if (open && document.pointerLockElement === this.canvasEl) {
          try {
            Promise.resolve(document.exitPointerLock?.()).catch(() => {});
          } catch {
            // ignore
          }
        }
      },
    });

    document.getElementById('btn-open-settings')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      const me = this.latestState?.players.find((p) => p.id === this.myPlayerId);
      const rolePreview = me && (me.role === 'ghost' || me.status === 'minion') ? 'ghost' : 'survivor';
      this.settingsEditor.show(rolePreview);
    });

    this.lobbyUI = new LobbyUI(this.lobbyEl, {
      onCreateRoom: (nickname) => this.network.send({ type: 'CREATE_ROOM', nickname }),
      onJoinRoom: (roomCode, nickname, reconnectToken) =>
        this.network.send({ type: 'JOIN_ROOM', roomCode, nickname, reconnectToken }),
      onLeaveRoom: () => {
        this.network.send({ type: 'LEAVE_ROOM' });
        this.network.clearSavedSession();
        this.currentLobby = null;
        this.lobbyUI.setSavedSession(null);
        this.lobbyUI.setLobbyState(null);
      },
      onToggleReady: (ready) => this.network.send({ type: 'SET_READY', ready }),
      onUpdateSettings: (settings) => this.network.send({ type: 'UPDATE_SETTINGS', settings }),
      onSelectGhost: (ghostType) => this.network.send({ type: 'SELECT_GHOST', ghostType }),
      onStartGame: () => this.network.send({ type: 'START_GAME' }),
      onUserGesture: () => this.audio.unlock(),
      onRequestLandscapeFullscreen: () => this.landscape.requestNativeLandscapeFullscreen(),
      onOpenSettings: () => this.settingsEditor.show('survivor'),
    });

    this.hudUI = new HudUI({
      onUseItem: (slot) => this.handleSlotTrigger(slot),
      onGhostAttack: () => this.network.send({ type: 'GHOST_ATTACK' }),
      onGhostSkill: (skill) => this.network.send({ type: 'GHOST_SKILL', skillIndex: skill }),
    });

    this.summaryUI = new SummaryUI(this.summaryEl, () => {
      this.network.send({ type: 'RETURN_TO_LOBBY' });
    });

    this.lobbyUI.setSavedSession(this.network.loadSavedSession());
    this.lobbyUI.show();
    this.network.connect();
    requestAnimationFrame((t) => this.loop(t));
  }

  private handleSlotTrigger(slot: number): void {
    const me = this.latestState?.players.find((p) => p.id === this.myPlayerId);
    if (!this.inMatch || !me || me.role !== 'survivor' || me.status !== 'alive' || me.hidingSpotId) return;
    const item = me.inventory?.[slot];
    if (!item) return;

    if (item === 'pistol') {
      // AC-78: Toggle pistol aiming stance (shows tactical crosshair + 3D pistol + mobile fire button)
      if ((me.interactProgress ?? 0) > 0) return;
      this.armedPistolSlot = this.armedPistolSlot === slot ? null : slot;
      this.syncPistolArmedState();
      return;
    }

    // Disarm pistol cleanly if consuming another slot so inventory index shifts never cause misfires
    if (this.armedPistolSlot !== null) {
      this.armedPistolSlot = null;
      this.syncPistolArmedState();
    }
    this.network.send({ type: 'USE_ITEM', slotIndex: slot });
  }

  private handleFirePistolTrigger(): void {
    if (!this.inMatch || this.armedPistolSlot === null) return;
    const me = this.latestState?.players.find((p) => p.id === this.myPlayerId);
    if (!me || me.role !== 'survivor' || me.status !== 'alive' || me.hidingSpotId) {
      this.armedPistolSlot = null;
      this.syncPistolArmedState();
      return;
    }
    if (me.inventory?.[this.armedPistolSlot] !== 'pistol') {
      this.armedPistolSlot = null;
      this.syncPistolArmedState();
      return;
    }

    const slot = this.armedPistolSlot;
    this.armedPistolSlot = null;
    this.syncPistolArmedState();

    this.sceneRenderer?.triggerPistolRecoil(performance.now() / 1000);
    this.audio.playLocalGunshot();
    this.network.send({
      type: 'FIRE_PISTOL',
      slotIndex: slot,
      yaw: this.controls.yaw,
      pitch: this.controls.pitch,
    });
  }

  private syncPistolArmedState(): void {
    const me = this.latestState?.players.find((p) => p.id === this.myPlayerId);
    if (
      !this.inMatch ||
      !me ||
      me.role !== 'survivor' ||
      me.status !== 'alive' ||
      Boolean(me.hidingSpotId) ||
      (me.interactProgress ?? 0) > 0 ||
      this.armedPistolSlot === null ||
      me.inventory?.[this.armedPistolSlot] !== 'pistol'
    ) {
      this.armedPistolSlot = null;
    }
    const armed = this.armedPistolSlot !== null;
    this.controls.setPistolArmed(armed);
    this.hudUI.setPistolArmedSlot(this.armedPistolSlot);
    this.sceneRenderer?.setPistolArmed(armed);
  }

  private ensureRenderer(): DormSceneRenderer {
    if (!this.sceneRenderer) {
      this.sceneRenderer = new DormSceneRenderer(this.canvasEl, this.currentMapId);
      const cfg = this.settingsEditor.getConfig();
      this.sceneRenderer.setVisualSettings(cfg.graphicsQuality, cfg.brightnessOffset);
    }
    return this.sceneRenderer;
  }

  private handleServerMessage(msg: S2CMessage): void {
    switch (msg.type) {
      case 'LOBBY_STATE': {
        this.currentLobby = msg.lobby;
        this.myPlayerId = msg.lobby.myPlayerId;
        this.currentHostId = msg.lobby.players.find((p) => p.isHost)?.id ?? '';
        const me = msg.lobby.players.find((p) => p.id === this.myPlayerId);
        if (me) {
          this.network.saveSession(msg.lobby.roomCode, me.nickname, msg.lobby.myReconnectToken);
        }
        this.inMatch = false;
        this.latestState = null;
        this.armedPistolSlot = null;
        this.syncPistolArmedState();
        this.sceneRenderer?.clearPistolViewmodel();
        this.hudUI.clearPickupHint();
        this.vhs.clearScare();
        this.vhs.clearNightVision();
        this.minimapUI.hide();
        this.controls.setActive(false);
        this.landscape.setEnforceLandscape(false);
        this.viewportEl.classList.add('hidden');
        this.summaryUI.hide();
        this.lobbyUI.setLobbyState(msg.lobby);
        this.lobbyUI.show();
        break;
      }

      case 'GAME_START': {
        this.myPlayerId = msg.myPlayerId;
        this.currentHostId = msg.hostId;
        this.currentMapId = msg.mapId ?? DEFAULT_MAP_ID;
        this.network.touchSession();
        this.inMatch = true;
        this.orientedOnce = false;
        this.armedPistolSlot = null;
        this.syncPistolArmedState();
        this.hudUI.clearPickupHint();
        this.lobbyUI.hide();
        this.summaryUI.hide();
        this.viewportEl.classList.remove('hidden');
        this.landscape.setEnforceLandscape(true);
        const renderer = this.ensureRenderer();
        renderer.loadMap(this.currentMapId);
        renderer.resetDynamicEntities();
        const { logicalWidth, logicalHeight, rotated } = this.landscape.layout;
        renderer.resize(logicalWidth, logicalHeight);
        this.minimapUI.setViewportSize(logicalWidth, logicalHeight);
        this.minimapUI.setUserLayout(this.settingsEditor.getConfig().controls.minimap);
        this.controls.setViewportRotated(rotated);
        this.controls.setActive(true);
        this.settingsEditor.applyToLiveDom();
        this.audio.unlock();
        break;
      }

      case 'GAME_STATE': {
        this.latestState = msg.state;
        if (msg.state.hostId) {
          this.currentHostId = msg.state.hostId;
        }
        const me = msg.state.players.find((p) => p.id === this.myPlayerId);
        if (me) {
          if (!this.orientedOnce) {
            this.controls.syncOrientationFromServer(me.yaw, me.pitch);
            this.orientedOnce = true;
          }
          this.controls.setRoleMode(me.role === 'ghost', me.status === 'minion');
          this.audio.updateListener(me.x, me.y, me.z, this.controls.yaw);
        }
        this.syncPistolArmedState();
        this.audio.processSoundPulses(msg.state.soundPulses);
        this.hudUI.update(msg.state, this.myPlayerId);
        this.mapBoardUI.update(msg.state, this.myPlayerId);
        break;
      }

      case 'JUMPSCARE': {
        this.vhs.triggerJumpscare(msg.payload);
        this.audio.playJumpscareScreech();
        break;
      }

      case 'TOAST': {
        this.hudUI.pushToast(msg.message, msg.level);
        break;
      }

      case 'ITEM_PICKUP_HINT': {
        this.hudUI.showPickupHint(msg.itemName, msg.description);
        break;
      }

      case 'PISTOL_FEEDBACK': {
        if (msg.hit) {
          this.hudUI.flashCrosshairHit();
          this.audio.playPistolHitConfirm();
        }
        break;
      }

      case 'GAME_OVER': {
        this.currentHostId = msg.hostId;
        this.inMatch = false;
        this.armedPistolSlot = null;
        this.syncPistolArmedState();
        this.sceneRenderer?.clearPistolViewmodel();
        this.hudUI.clearPickupHint();
        this.vhs.clearScare();
        this.vhs.clearNightVision();
        this.minimapUI.hide();
        this.controls.setActive(false);
        this.landscape.setEnforceLandscape(true);
        this.summaryUI.show(msg.summary, this.currentHostId === this.myPlayerId);
        break;
      }

      case 'ERROR': {
        if (!this.inMatch) {
          this.lobbyUI.setError(msg.message);
        } else {
          this.hudUI.pushToast(msg.message, 'danger');
        }
        break;
      }
    }
  }

  private loop(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrameAt) / 1000);
    this.lastFrameAt = now;

    if (this.inMatch && this.latestState) {
      // Send player input at 20Hz
      if (now - this.lastInputSendAt >= 50) {
        this.lastInputSendAt = now;
        const inp = this.controls.getSnapshot();
        this.network.send({
          type: 'PLAYER_INPUT',
          ...inp,
        });
      }

      // F-02: Periodically refresh savedAt during active match so browser refresh after >90s still offers reconnect
      if (now - this.lastSessionTouchAt >= 10_000) {
        this.lastSessionTouchAt = now;
        this.network.touchSession();
      }

      const renderer = this.ensureRenderer();
      renderer.syncAndRender(this.latestState, this.myPlayerId, this.controls.yaw, this.controls.pitch, now / 1000);
      const vision = renderer.getLastVisionProfile();

      this.minimapUI.update(this.latestState, this.myPlayerId, this.controls.yaw, now);

      this.vhs.update(
        this.latestState.elapsedSec,
        this.latestState.myVhsInterference,
        this.latestState.myHeartbeatIntensity,
        this.latestState.myBlindTimer,
        this.latestState.phase === 'FINAL_ESCAPE',
        this.latestState.activeHorrorEvent,
        vision?.nvMode ?? 'normal',
        vision?.nvBadgeLabel ?? '',
      );
      this.audio.updateHeartbeatAndAlarm(
        dt,
        this.latestState.myHeartbeatIntensity,
        this.latestState.phase === 'FINAL_ESCAPE' && !this.latestState.finalGateOpen,
        this.latestState.activeHorrorEvent,
      );
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

new LightsOut404App();
