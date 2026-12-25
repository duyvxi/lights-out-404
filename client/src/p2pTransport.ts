import Peer, { type DataConnection } from 'peerjs';
import {
  DEFAULT_MAP_ID,
  GHOST_LIST,
  MAP_LIST,
  RECONNECT_GRACE_MS,
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  SERVER_TICK_MS,
  type GhostType,
} from '../../shared/constants.js';
import { getMapData } from '../../shared/mapData.js';
import type {
  C2SMessage,
  MatchSummaryPayload,
  RoomLobbySnapshot,
  RoomSettings,
  S2CMessage,
} from '../../shared/protocol.js';
import { GameEngine, type MatchParticipantInit } from '../../server/gameEngine.js';

const PEER_PREFIX = 'lights-out-404-room-';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeNick(raw: string): string {
  const t = String(raw || '').trim().slice(0, 14);
  return t.length > 0 ? t : `舍友${Math.floor(10 + Math.random() * 90)}`;
}

interface HostMember {
  id: string;
  nickname: string;
  reconnectToken: string;
  conn: DataConnection | null; // null for local host browser tab
  isLocal: boolean;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  selectedGhostType: GhostType;
}

/**
 * Browser-side Host-Authoritative Room + WebRTC P2P Transport (AC-19 / WL-08).
 * Enables zero-backend GitHub Pages play: both solo AI ghost (instant offline) and 2-6P WebRTC rooms by 4-digit code.
 */
export class BrowserP2PTransport {
  private onMessageCb: (msg: S2CMessage) => void;
  private onStatusCb: (connected: boolean, label?: string) => void;

  // Host state (when this browser created the room)
  private hostPeer: Peer | null = null;
  private hostRoomCode = '';
  private hostPlayerId = '';
  private hostSettings: RoomSettings = {
    durationPreset: 'standard',
    ghostPlayerId: null,
    useAiGhost: false,
    mapId: DEFAULT_MAP_ID,
  };
  private hostMembers = new Map<string, HostMember>();
  private hostConnToId = new Map<DataConnection, string>();
  private hostEngine: GameEngine | null = null;
  private hostLastSummary: MatchSummaryPayload | null = null;
  private hostTickTimer: ReturnType<typeof setInterval> | null = null;

  // Guest state (when this browser joined someone else's 4-digit room)
  private guestPeer: Peer | null = null;
  private guestConn: DataConnection | null = null;
  private guestTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(
    onMessage: (msg: S2CMessage) => void,
    onStatus: (connected: boolean, label?: string) => void,
  ) {
    this.onMessageCb = onMessage;
    this.onStatusCb = onStatus;
  }

  connect(): void {
    // Static P2P mode is immediately ready to create/join rooms without waiting for a central WS server
    this.onStatusCb(true, 'P2P 跨网联机就绪（GitHub Pages 免服务器）');
  }

  send(msg: C2SMessage): void {
    if (msg.type === 'CREATE_ROOM') {
      this.createHostedRoom(msg.nickname);
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      // If reconnecting to our own local hosted room (unlikely on refresh, but handled cleanly)
      if (this.hostRoomCode && this.hostRoomCode === msg.roomCode) {
        this.handleHostMessage(this.hostPlayerId, msg);
        return;
      }
      this.joinRemoteRoom(msg.roomCode, msg.nickname, msg.reconnectToken);
      return;
    }

    if (msg.type === 'LEAVE_ROOM') {
      if (this.guestConn) {
        try {
          this.guestConn.send(JSON.stringify(msg));
        } catch {
          // ignore
        }
        this.teardownGuest();
      } else if (this.hostRoomCode) {
        this.teardownHost();
      }
      return;
    }

    if (this.hostRoomCode) {
      this.handleHostMessage(this.hostPlayerId, msg);
    } else if (this.guestConn && this.guestConn.open) {
      this.guestConn.send(JSON.stringify(msg));
    }
  }

  dispose(): void {
    this.teardownHost();
    this.teardownGuest();
  }

  // ==================== HOST SIDE ====================
  private createHostedRoom(nickname: string): void {
    this.teardownGuest();
    this.teardownHost();

    const code = String(1000 + Math.floor(Math.random() * 9000));
    const localId = makeId();
    this.hostRoomCode = code;
    this.hostPlayerId = localId;
    this.hostSettings = {
      durationPreset: 'standard',
      ghostPlayerId: null,
      useAiGhost: false,
      mapId: DEFAULT_MAP_ID,
    };
    this.hostMembers.set(localId, {
      id: localId,
      nickname: sanitizeNick(nickname),
      reconnectToken: makeId(),
      conn: null,
      isLocal: true,
      ready: true,
      connected: true,
      disconnectedAt: null,
      selectedGhostType: 'warden',
    });

    // Immediately show lobby locally (solo AI ghost works even if external signaling is slow/offline!)
    this.broadcastHostLobby();
    this.openHostSignaling(code, 0);
  }

  private openHostSignaling(code: string, retryCount: number): void {
    try {
      const peer = new Peer(`${PEER_PREFIX}${code}`, {
        config: { iceServers: ICE_SERVERS },
      });
      this.hostPeer = peer;

      peer.on('open', () => {
        this.onStatusCb(true, `P2P 房号 ${code} 已注册（可发给舍友跨网直连）`);
      });

      peer.on('connection', (conn) => {
        conn.on('data', (raw) => {
          try {
            const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as C2SMessage;
            if (!parsed || typeof parsed.type !== 'string') return;
            this.handleRemoteGuestMessage(conn, parsed);
          } catch {
            // ignore malformed
          }
        });

        conn.on('close', () => this.handleRemoteGuestDisconnect(conn));
        conn.on('error', () => this.handleRemoteGuestDisconnect(conn));
      });

      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && retryCount < 4 && !this.hostEngine) {
          peer.destroy();
          const nextCode = String(1000 + Math.floor(Math.random() * 9000));
          this.hostRoomCode = nextCode;
          this.broadcastHostLobby();
          this.openHostSignaling(nextCode, retryCount + 1);
        }
      });
    } catch {
      // Degrade gracefully: local solo AI mode remains fully playable
    }
  }

  private sendToMember(member: HostMember, msg: S2CMessage): void {
    if (member.isLocal) {
      this.onMessageCb(msg);
      return;
    }
    if (member.conn && member.conn.open) {
      try {
        member.conn.send(JSON.stringify(msg));
      } catch {
        // ignore
      }
    }
  }

  private handleRemoteGuestMessage(conn: DataConnection, msg: C2SMessage): void {
    if (msg.type === 'JOIN_ROOM') {
      // Check reconnect token
      if (msg.reconnectToken) {
        const existing = [...this.hostMembers.values()].find((m) => m.reconnectToken === msg.reconnectToken);
        if (existing) {
          const expired =
            !existing.connected &&
            existing.disconnectedAt !== null &&
            Date.now() - existing.disconnectedAt > RECONNECT_GRACE_MS;
          if (!expired) {
            if (this.hostEngine && !this.hostEngine.players.has(existing.id)) {
              conn.send(JSON.stringify({ type: 'ERROR', code: 'MATCH_IN_PROGRESS', message: '对局已开始，你未参与本局' } satisfies S2CMessage));
              return;
            }
            if (existing.conn && existing.conn !== conn) {
              this.hostConnToId.delete(existing.conn);
              try {
                existing.conn.close();
              } catch {
                // ignore
              }
            }
            existing.conn = conn;
            existing.connected = true;
            existing.disconnectedAt = null;
            this.hostConnToId.set(conn, existing.id);
            if (this.hostEngine) {
              this.hostEngine.setPlayerConnected(existing.id, true);
              this.sendToMember(existing, {
                type: 'GAME_START',
                seed: this.hostEngine.seed,
                mapId: this.hostEngine.mapId,
                mapVersion: this.hostEngine.map.version,
                myPlayerId: existing.id,
                hostId: this.hostPlayerId,
              });
              if (this.hostLastSummary) {
                this.sendToMember(existing, {
                  type: 'GAME_OVER',
                  summary: this.hostLastSummary,
                  hostId: this.hostPlayerId,
                });
              } else {
                this.sendToMember(existing, {
                  type: 'GAME_STATE',
                  state: this.hostEngine.buildSnapshotForPlayer(existing.id),
                });
                this.sendToMember(existing, { type: 'TOAST', message: '断线重连成功，已回到原角色！', level: 'info' });
              }
            } else {
              this.broadcastHostLobby();
            }
            return;
          }
        }
      }

      if (this.hostEngine) {
        conn.send(JSON.stringify({ type: 'ERROR', code: 'MATCH_IN_PROGRESS', message: '该房间对局已开始' } satisfies S2CMessage));
        return;
      }

      // Prune expired disconnected members before checking cap
      const now = Date.now();
      for (const [id, m] of this.hostMembers.entries()) {
        if (!m.connected && m.disconnectedAt && now - m.disconnectedAt > RECONNECT_GRACE_MS) {
          this.hostMembers.delete(id);
        }
      }
      if (this.hostMembers.size >= ROOM_MAX_PLAYERS) {
        conn.send(JSON.stringify({ type: 'ERROR', code: 'ROOM_FULL', message: `房间已满（最多 ${ROOM_MAX_PLAYERS} 人）` } satisfies S2CMessage));
        return;
      }

      const id = makeId();
      const member: HostMember = {
        id,
        nickname: sanitizeNick(msg.nickname),
        reconnectToken: makeId(),
        conn,
        isLocal: false,
        ready: false,
        connected: true,
        disconnectedAt: null,
        selectedGhostType: 'warden',
      };
      this.hostMembers.set(id, member);
      this.hostConnToId.set(conn, id);
      this.broadcastHostLobby();
      return;
    }

    const memberId = this.hostConnToId.get(conn);
    if (!memberId) return;
    this.handleHostMessage(memberId, msg);
  }

  private handleRemoteGuestDisconnect(conn: DataConnection): void {
    const id = this.hostConnToId.get(conn);
    if (!id) return;
    this.hostConnToId.delete(conn);
    const m = this.hostMembers.get(id);
    if (!m) return;
    m.conn = null;
    m.connected = false;
    m.disconnectedAt = Date.now();
    if (this.hostEngine) {
      this.hostEngine.setPlayerConnected(id, false);
      for (const member of this.hostMembers.values()) {
        if (member.connected) {
          this.sendToMember(member, {
            type: 'TOAST',
            message: `【${m.nickname}】P2P 连接断开（90秒内可凭房号重连）`,
            level: 'warn',
          });
        }
      }
    } else {
      this.broadcastHostLobby();
    }
  }

  private handleHostMessage(playerId: string, msg: C2SMessage): void {
    const member = this.hostMembers.get(playerId);
    if (!member) return;

    switch (msg.type) {
      case 'LEAVE_ROOM':
        if (!member.isLocal) {
          if (member.conn) this.hostConnToId.delete(member.conn);
          this.hostMembers.delete(playerId);
          if (this.hostSettings.ghostPlayerId === playerId) this.hostSettings.ghostPlayerId = null;
          if (!this.hostEngine) this.broadcastHostLobby();
        }
        break;

      case 'SET_READY':
        if (!this.hostEngine) {
          member.ready = Boolean(msg.ready);
          this.broadcastHostLobby();
        }
        break;

      case 'UPDATE_SETTINGS':
        if (playerId !== this.hostPlayerId || this.hostEngine) return;
        if (msg.settings.durationPreset === 'standard' || msg.settings.durationPreset === 'quick') {
          this.hostSettings.durationPreset = msg.settings.durationPreset;
        }
        if (msg.settings.mapId && MAP_LIST.includes(msg.settings.mapId)) {
          this.hostSettings.mapId = msg.settings.mapId;
        }
        if (typeof msg.settings.useAiGhost === 'boolean') {
          this.hostSettings.useAiGhost = msg.settings.useAiGhost;
          if (this.hostSettings.useAiGhost) this.hostSettings.ghostPlayerId = null;
        }
        if (
          msg.settings.ghostPlayerId === null ||
          (typeof msg.settings.ghostPlayerId === 'string' && this.hostMembers.has(msg.settings.ghostPlayerId))
        ) {
          this.hostSettings.ghostPlayerId = msg.settings.ghostPlayerId;
          if (this.hostSettings.ghostPlayerId) this.hostSettings.useAiGhost = false;
        }
        this.broadcastHostLobby();
        break;

      case 'SELECT_GHOST':
        if (!this.hostEngine && GHOST_LIST.includes(msg.ghostType)) {
          member.selectedGhostType = msg.ghostType;
          this.broadcastHostLobby();
        }
        break;

      case 'START_GAME':
        if (playerId !== this.hostPlayerId || this.hostEngine) return;
        this.startHostedMatch();
        break;

      case 'RETURN_TO_LOBBY':
        if (playerId !== this.hostPlayerId) return;
        this.stopHostedMatch();
        this.broadcastHostLobby();
        break;

      case 'PLAYER_INPUT':
        this.hostEngine?.applyInput(playerId, {
          moveForward: msg.moveForward,
          moveRight: msg.moveRight,
          yaw: msg.yaw,
          pitch: msg.pitch,
          sprint: msg.sprint,
          crouch: msg.crouch,
          interactHeld: msg.interactHeld,
        });
        break;

      case 'TOGGLE_FLASHLIGHT':
        this.hostEngine?.toggleFlashlight(playerId);
        break;

      case 'INTERACT_PRESS':
        this.hostEngine?.handleInteractPress(playerId);
        break;

      case 'USE_ITEM':
        this.hostEngine?.handleUseItem(playerId, msg.slotIndex);
        break;

      case 'FIRE_PISTOL':
        this.hostEngine?.handleFirePistol(playerId, msg.slotIndex, msg.yaw, msg.pitch);
        break;

      case 'GHOST_ATTACK':
        this.hostEngine?.handleGhostAttack(playerId);
        break;

      case 'GHOST_SKILL':
        this.hostEngine?.handleGhostSkill(playerId, msg.skillIndex);
        break;
    }
  }

  private startHostedMatch(): void {
    const connected = [...this.hostMembers.values()].filter((m) => m.connected);
    if (!this.hostSettings.useAiGhost && connected.length < ROOM_MIN_PLAYERS) {
      const host = this.hostMembers.get(this.hostPlayerId);
      if (host) {
        this.sendToMember(host, {
          type: 'ERROR',
          code: 'NOT_ENOUGH_PLAYERS',
          message: `真人 1vN 至少需要 ${ROOM_MIN_PLAYERS} 名玩家（单人试玩请勾选【启用 AI 巡逻鬼】）`,
        });
      }
      return;
    }

    for (const [id, m] of this.hostMembers.entries()) {
      if (!m.connected) this.hostMembers.delete(id);
    }
    this.hostLastSummary = null;

    const participants: MatchParticipantInit[] = [];
    let chosenGhostType: GhostType = GHOST_LIST[Math.floor(Math.random() * GHOST_LIST.length)];

    if (this.hostSettings.useAiGhost) {
      for (const m of connected) {
        participants.push({ id: m.id, nickname: m.nickname, role: 'survivor', connected: true });
      }
      participants.push({ id: 'ai_ghost', nickname: '巡楼厉鬼（AI）', role: 'ghost', isAi: true, connected: true });
      chosenGhostType = 'warden';
    } else {
      let ghostMember = this.hostSettings.ghostPlayerId ? this.hostMembers.get(this.hostSettings.ghostPlayerId) : null;
      if (!ghostMember || !ghostMember.connected) {
        ghostMember = connected[Math.floor(Math.random() * connected.length)];
      }
      chosenGhostType = ghostMember.selectedGhostType;
      for (const m of connected) {
        participants.push({
          id: m.id,
          nickname: m.nickname,
          role: m.id === ghostMember.id ? 'ghost' : 'survivor',
          connected: true,
        });
      }
    }

    const seed = Math.floor(Math.random() * 0x7fffffff) + 1;
    const mapData = getMapData(this.hostSettings.mapId);
    this.hostEngine = new GameEngine(
      participants,
      chosenGhostType,
      this.hostSettings.durationPreset,
      seed,
      {
        onToast: (playerId, message, level) => {
          if (playerId) {
            const m = this.hostMembers.get(playerId);
            if (m) this.sendToMember(m, { type: 'TOAST', message, level });
          } else {
            for (const m of this.hostMembers.values()) {
              this.sendToMember(m, { type: 'TOAST', message, level });
            }
          }
        },
        onJumpscare: (playerId, payload) => {
          const m = this.hostMembers.get(playerId);
          if (m) this.sendToMember(m, { type: 'JUMPSCARE', payload });
        },
        onPickupHint: (playerId, itemName, description) => {
          const m = this.hostMembers.get(playerId);
          if (m) this.sendToMember(m, { type: 'ITEM_PICKUP_HINT', itemName, description });
        },
        onPistolFeedback: (playerId, hit) => {
          const m = this.hostMembers.get(playerId);
          if (m) this.sendToMember(m, { type: 'PISTOL_FEEDBACK', hit });
        },
        onGameOver: (summary) => {
          this.hostLastSummary = summary;
          for (const m of this.hostMembers.values()) {
            this.sendToMember(m, { type: 'GAME_OVER', summary, hostId: this.hostPlayerId });
          }
          if (this.hostTickTimer) {
            clearInterval(this.hostTickTimer);
            this.hostTickTimer = null;
          }
        },
      },
      this.hostSettings.mapId,
    );
    this.hostEngine.setHostId(this.hostPlayerId);

    for (const m of this.hostMembers.values()) {
      this.sendToMember(m, {
        type: 'GAME_START',
        seed,
        mapId: this.hostSettings.mapId,
        mapVersion: mapData.version,
        myPlayerId: m.id,
        hostId: this.hostPlayerId,
      });
    }

    this.broadcastHostGameState();
    this.hostTickTimer = setInterval(() => {
      if (!this.hostEngine) return;
      this.hostEngine.step(SERVER_TICK_MS / 1000);
      this.broadcastHostGameState();
    }, SERVER_TICK_MS);
  }

  private stopHostedMatch(): void {
    if (this.hostTickTimer) {
      clearInterval(this.hostTickTimer);
      this.hostTickTimer = null;
    }
    this.hostEngine = null;
    this.hostLastSummary = null;
  }

  private broadcastHostLobby(): void {
    for (const m of this.hostMembers.values()) {
      const lobby: RoomLobbySnapshot = {
        roomCode: this.hostRoomCode,
        inMatch: Boolean(this.hostEngine),
        players: [...this.hostMembers.values()].map((p) => ({
          id: p.id,
          nickname: p.nickname,
          isHost: p.id === this.hostPlayerId,
          ready: p.ready,
          connected: p.connected,
        })),
        settings: { ...this.hostSettings },
        myPlayerId: m.id,
        myReconnectToken: m.reconnectToken,
        selectedGhostType: m.selectedGhostType,
      };
      this.sendToMember(m, { type: 'LOBBY_STATE', lobby });
    }
  }

  private broadcastHostGameState(): void {
    if (!this.hostEngine) return;
    for (const m of this.hostMembers.values()) {
      if (!m.connected) continue;
      this.sendToMember(m, {
        type: 'GAME_STATE',
        state: this.hostEngine.buildSnapshotForPlayer(m.id),
      });
    }
  }

  private teardownHost(): void {
    this.stopHostedMatch();
    for (const c of this.hostConnToId.keys()) {
      try {
        c.close();
      } catch {
        // ignore
      }
    }
    this.hostConnToId.clear();
    this.hostMembers.clear();
    if (this.hostPeer) {
      this.hostPeer.destroy();
      this.hostPeer = null;
    }
    this.hostRoomCode = '';
    this.hostPlayerId = '';
  }

  // ==================== GUEST SIDE ====================
  private joinRemoteRoom(roomCode: string, nickname: string, reconnectToken?: string): void {
    this.teardownHost();
    this.teardownGuest();

    this.onStatusCb(true, `正在 P2P 连接房间 ${roomCode}...`);
    const peer = new Peer({ config: { iceServers: ICE_SERVERS } });
    this.guestPeer = peer;

    this.guestTimeout = setTimeout(() => {
      if (!this.guestConn || !this.guestConn.open) {
        this.teardownGuest();
        this.onMessageCb({
          type: 'ERROR',
          code: 'ROOM_NOT_FOUND',
          message: `连接房间 ${roomCode} 超时，请确认房主页面在线且房间号无误`,
        });
      }
    }, 9000);

    peer.on('open', () => {
      const conn = peer.connect(`${PEER_PREFIX}${roomCode}`, { reliable: true });
      this.guestConn = conn;

      conn.on('open', () => {
        if (this.guestTimeout) {
          clearTimeout(this.guestTimeout);
          this.guestTimeout = null;
        }
        this.onStatusCb(true, `已 P2P 接入房间 ${roomCode}`);
        conn.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode, nickname, reconnectToken } satisfies C2SMessage));
      });

      conn.on('data', (raw) => {
        try {
          const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as S2CMessage;
          this.onMessageCb(parsed);
        } catch {
          // ignore
        }
      });

      conn.on('close', () => {
        this.onStatusCb(false, '与房主 P2P 连接已断开');
        this.onMessageCb({
          type: 'TOAST',
          message: '与房主的 P2P 连接已断开，请刷新或重新输入房号重连',
          level: 'danger',
        });
      });

      conn.on('error', () => {
        this.onMessageCb({
          type: 'ERROR',
          code: 'P2P_ERROR',
          message: `与房间 ${roomCode} 的 P2P 连接出错`,
        });
      });
    });

    peer.on('error', (err) => {
      if (this.guestTimeout) {
        clearTimeout(this.guestTimeout);
        this.guestTimeout = null;
      }
      const msg =
        err.type === 'peer-unavailable'
          ? `房间号 ${roomCode} 不存在或房主已离开`
          : `P2P 信令连接失败 (${err.type})，请稍后重试`;
      this.onMessageCb({ type: 'ERROR', code: 'ROOM_NOT_FOUND', message: msg });
    });
  }

  private teardownGuest(): void {
    if (this.guestTimeout) {
      clearTimeout(this.guestTimeout);
      this.guestTimeout = null;
    }
    if (this.guestConn) {
      try {
        this.guestConn.close();
      } catch {
        // ignore
      }
      this.guestConn = null;
    }
    if (this.guestPeer) {
      this.guestPeer.destroy();
      this.guestPeer = null;
    }
  }
}
