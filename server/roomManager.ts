import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  DEFAULT_MAP_ID,
  EMPTY_ROOM_TTL_MS,
  GHOST_LIST,
  MAP_LIST,
  RECONNECT_GRACE_MS,
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  SERVER_TICK_MS,
  type GhostType,
} from '../shared/constants.js';
import { getMapData } from '../shared/mapData.js';
import type { C2SMessage, MatchSummaryPayload, RoomLobbySnapshot, RoomSettings, S2CMessage } from '../shared/protocol.js';
import { GameEngine, type MatchParticipantInit } from './gameEngine.js';

export interface ClientSession {
  id: string;
  nickname: string;
  reconnectToken: string;
  ws: WebSocket | null;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  selectedGhostType: GhostType;
}

export interface GameRoom {
  code: string;
  hostId: string;
  settings: RoomSettings;
  sessions: Map<string, ClientSession>;
  engine: GameEngine | null;
  lastSummary: MatchSummaryPayload | null;
  tickTimer: ReturnType<typeof setInterval> | null;
  emptySince: number | null;
}

export class RoomManager {
  readonly rooms = new Map<string, GameRoom>();
  private socketToPlayer = new Map<WebSocket, { roomCode: string; playerId: string }>();
  private gcTimer: ReturnType<typeof setInterval>;

  constructor() {
    this.gcTimer = setInterval(() => this.cleanupIdleRooms(), 10_000);
    this.gcTimer.unref();
  }

  dispose(): void {
    clearInterval(this.gcTimer);
    for (const room of this.rooms.values()) {
      if (room.tickTimer) clearInterval(room.tickTimer);
    }
    this.rooms.clear();
  }

  private generateRoomCode(): string {
    for (let i = 0; i < 100; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('NO_FREE_ROOM_CODE');
  }

  private send(ws: WebSocket | null, msg: S2CMessage): void {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Ignore broken socket errors
    }
  }

  private sanitizeNickname(raw: string): string {
    const trimmed = String(raw || '').trim().slice(0, 14);
    return trimmed.length > 0 ? trimmed : `舍友${Math.floor(10 + Math.random() * 90)}`;
  }

  handleMessage(ws: WebSocket, msg: C2SMessage): void {
    if (msg.type === 'PING') {
      this.send(ws, { type: 'PONG', clientTime: msg.clientTime, serverTime: Date.now() });
      return;
    }

    if (msg.type === 'CREATE_ROOM') {
      this.detachSocket(ws);
      const code = this.generateRoomCode();
      const playerId = crypto.randomUUID();
      const session: ClientSession = {
        id: playerId,
        nickname: this.sanitizeNickname(msg.nickname),
        reconnectToken: crypto.randomBytes(12).toString('hex'),
        ws,
        ready: true,
        connected: true,
        disconnectedAt: null,
        selectedGhostType: 'warden',
      };
      const room: GameRoom = {
        code,
        hostId: playerId,
        settings: {
          durationPreset: 'standard',
          ghostPlayerId: null,
          useAiGhost: false,
          mapId: DEFAULT_MAP_ID,
        },
        sessions: new Map([[playerId, session]]),
        engine: null,
        lastSummary: null,
        tickTimer: null,
        emptySince: null,
      };
      this.rooms.set(code, room);
      this.socketToPlayer.set(ws, { roomCode: code, playerId });
      this.broadcastLobby(room);
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      const code = String(msg.roomCode || '').trim();
      const room = this.rooms.get(code);
      if (!room) {
        this.send(ws, { type: 'ERROR', code: 'ROOM_NOT_FOUND', message: `房间号 ${code} 不存在` });
        return;
      }

      // Check reconnect token first (supports 90s reconnect during match or lobby)
      if (msg.reconnectToken) {
        const existing = [...room.sessions.values()].find((s) => s.reconnectToken === msg.reconnectToken);
        if (existing) {
          const expired =
            !existing.connected &&
            existing.disconnectedAt !== null &&
            Date.now() - existing.disconnectedAt > RECONNECT_GRACE_MS;
          if (!expired) {
            // F-03: Never let a non-participant ghost-reconnect into an active match
            if (room.engine && !room.engine.players.has(existing.id)) {
              this.send(ws, { type: 'ERROR', code: 'MATCH_IN_PROGRESS', message: '该房间对局已开始，你未参与本局' });
              return;
            }
            this.detachSocket(ws);
            if (existing.ws && existing.ws !== ws) {
              this.socketToPlayer.delete(existing.ws);
              try {
                existing.ws.close();
              } catch {
                // ignore
              }
            }
            existing.ws = ws;
            existing.connected = true;
            existing.disconnectedAt = null;
            room.emptySince = null;
            this.socketToPlayer.set(ws, { roomCode: code, playerId: existing.id });
            if (room.engine) {
              room.engine.setPlayerConnected(existing.id, true);
              if (room.lastSummary) {
                // F-03: Match already ended -> replay GAME_OVER summary with current hostId
                this.send(ws, {
                  type: 'GAME_START',
                  seed: room.engine.seed,
                  mapId: room.engine.mapId,
                  mapVersion: room.engine.map.version,
                  myPlayerId: existing.id,
                  hostId: room.hostId,
                });
                this.send(ws, { type: 'GAME_OVER', summary: room.lastSummary, hostId: room.hostId });
              } else {
                this.send(ws, {
                  type: 'GAME_START',
                  seed: room.engine.seed,
                  mapId: room.engine.mapId,
                  mapVersion: room.engine.map.version,
                  myPlayerId: existing.id,
                  hostId: room.hostId,
                });
                this.send(ws, { type: 'GAME_STATE', state: room.engine.buildSnapshotForPlayer(existing.id) });
                this.send(ws, { type: 'TOAST', message: '断线重连成功，已回到原角色！', level: 'info' });
              }
            } else {
              this.broadcastLobby(room);
            }
            return;
          }
        }
      }

      if (room.engine) {
        this.send(ws, { type: 'ERROR', code: 'MATCH_IN_PROGRESS', message: '该房间对局已开始，暂不可新加入' });
        return;
      }
      // P2-06: Prune expired disconnected lobby sessions before checking room capacity
      const now = Date.now();
      for (const [pid, s] of room.sessions.entries()) {
        if (!s.connected && s.disconnectedAt && now - s.disconnectedAt > RECONNECT_GRACE_MS) {
          room.sessions.delete(pid);
        }
      }
      if (room.sessions.size >= ROOM_MAX_PLAYERS) {
        this.send(ws, {
          type: 'ERROR',
          code: 'ROOM_FULL',
          message: `房间已满（最多 ${ROOM_MAX_PLAYERS} 人）`,
        });
        return;
      }

      this.detachSocket(ws);
      const playerId = crypto.randomUUID();
      const session: ClientSession = {
        id: playerId,
        nickname: this.sanitizeNickname(msg.nickname),
        reconnectToken: crypto.randomBytes(12).toString('hex'),
        ws,
        ready: false,
        connected: true,
        disconnectedAt: null,
        selectedGhostType: 'warden',
      };
      room.sessions.set(playerId, session);
      room.emptySince = null;
      this.socketToPlayer.set(ws, { roomCode: code, playerId });
      this.broadcastLobby(room);
      return;
    }

    const ref = this.socketToPlayer.get(ws);
    if (!ref) {
      this.send(ws, { type: 'ERROR', code: 'NOT_IN_ROOM', message: '请先创建或加入房间' });
      return;
    }
    const room = this.rooms.get(ref.roomCode);
    if (!room) return;
    const session = room.sessions.get(ref.playerId);
    if (!session) return;

    switch (msg.type) {
      case 'LEAVE_ROOM':
        this.removePlayerPermanently(room, session.id);
        this.socketToPlayer.delete(ws);
        break;

      case 'SET_READY':
        if (!room.engine) {
          session.ready = Boolean(msg.ready);
          this.broadcastLobby(room);
        }
        break;

      case 'UPDATE_SETTINGS':
        if (room.hostId !== session.id || room.engine) return;
        if (msg.settings.durationPreset === 'standard' || msg.settings.durationPreset === 'quick') {
          room.settings.durationPreset = msg.settings.durationPreset;
        }
        if (msg.settings.mapId && MAP_LIST.includes(msg.settings.mapId)) {
          room.settings.mapId = msg.settings.mapId;
        }
        if (typeof msg.settings.useAiGhost === 'boolean') {
          room.settings.useAiGhost = msg.settings.useAiGhost;
          if (room.settings.useAiGhost) room.settings.ghostPlayerId = null;
        }
        if (msg.settings.ghostPlayerId === null || (typeof msg.settings.ghostPlayerId === 'string' && room.sessions.has(msg.settings.ghostPlayerId))) {
          room.settings.ghostPlayerId = msg.settings.ghostPlayerId;
          if (room.settings.ghostPlayerId) room.settings.useAiGhost = false;
        }
        this.broadcastLobby(room);
        break;

      case 'SELECT_GHOST':
        if (!room.engine && GHOST_LIST.includes(msg.ghostType)) {
          session.selectedGhostType = msg.ghostType;
          this.broadcastLobby(room);
        }
        break;

      case 'START_GAME':
        if (room.hostId !== session.id || room.engine) return;
        this.startMatch(room);
        break;

      case 'RETURN_TO_LOBBY':
        if (room.hostId !== session.id) return;
        this.stopMatch(room);
        this.broadcastLobby(room);
        break;

      case 'PLAYER_INPUT':
        room.engine?.applyInput(session.id, {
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
        room.engine?.toggleFlashlight(session.id);
        break;

      case 'INTERACT_PRESS':
        room.engine?.handleInteractPress(session.id);
        break;

      case 'USE_ITEM':
        room.engine?.handleUseItem(session.id, msg.slotIndex);
        break;

      case 'FIRE_PISTOL':
        room.engine?.handleFirePistol(session.id, msg.slotIndex, msg.yaw, msg.pitch);
        break;

      case 'GHOST_ATTACK':
        room.engine?.handleGhostAttack(session.id);
        break;

      case 'GHOST_SKILL':
        room.engine?.handleGhostSkill(session.id, msg.skillIndex);
        break;
    }
  }

  handleDisconnect(ws: WebSocket): void {
    const ref = this.socketToPlayer.get(ws);
    if (!ref) return;
    this.socketToPlayer.delete(ws);

    const room = this.rooms.get(ref.roomCode);
    if (!room) return;
    const session = room.sessions.get(ref.playerId);
    if (!session) return;

    session.ws = null;
    session.connected = false;
    session.disconnectedAt = Date.now();

    // F-03: Always transfer host if current host disconnects (both lobby and in-match)
    this.reassignHostIfNeeded(room);
    if (room.engine) {
      room.engine.setPlayerConnected(session.id, false);
      room.engine.setHostId(room.hostId);
      if (room.lastSummary) {
        for (const s of room.sessions.values()) {
          this.send(s.ws, { type: 'GAME_OVER', summary: room.lastSummary, hostId: room.hostId });
        }
      }
    } else {
      this.broadcastLobby(room);
    }

    const anyConnected = [...room.sessions.values()].some((s) => s.connected);
    if (!anyConnected) {
      room.emptySince = Date.now();
    }
  }

  private detachSocket(ws: WebSocket): void {
    if (this.socketToPlayer.has(ws)) {
      this.handleDisconnect(ws);
    }
  }

  private removePlayerPermanently(room: GameRoom, playerId: string): void {
    room.sessions.delete(playerId);
    if (room.settings.ghostPlayerId === playerId) {
      room.settings.ghostPlayerId = null;
    }
    if (room.sessions.size === 0) {
      this.stopMatch(room);
      this.rooms.delete(room.code);
      return;
    }
    this.reassignHostIfNeeded(room);
    if (!room.engine) {
      this.broadcastLobby(room);
    }
  }

  private reassignHostIfNeeded(room: GameRoom): void {
    const currentHost = room.sessions.get(room.hostId);
    if (currentHost && currentHost.connected) return;
    const next = [...room.sessions.values()].find((s) => s.connected) ?? [...room.sessions.values()][0];
    if (next) room.hostId = next.id;
  }

  private startMatch(room: GameRoom): void {
    const connectedSessions = [...room.sessions.values()].filter((s) => s.connected);
    if (!room.settings.useAiGhost && connectedSessions.length < ROOM_MIN_PLAYERS) {
      const host = room.sessions.get(room.hostId);
      this.send(host?.ws ?? null, {
        type: 'ERROR',
        code: 'NOT_ENOUGH_PLAYERS',
        message: `真人 1vN 至少需要 ${ROOM_MIN_PLAYERS} 名玩家（单人试玩请勾选【启用 AI 巡逻鬼】）`,
      });
      return;
    }

    // F-03: Remove disconnected lobby sessions before match start so they can't ghost-reconnect
    for (const [pid, s] of room.sessions.entries()) {
      if (!s.connected) {
        room.sessions.delete(pid);
      }
    }
    room.lastSummary = null;

    const participants: MatchParticipantInit[] = [];
    let chosenGhostType: GhostType = GHOST_LIST[Math.floor(Math.random() * GHOST_LIST.length)];

    if (room.settings.useAiGhost) {
      for (const s of connectedSessions) {
        participants.push({ id: s.id, nickname: s.nickname, role: 'survivor', connected: true });
      }
      participants.push({
        id: 'ai_ghost',
        nickname: '巡楼厉鬼（AI）',
        role: 'ghost',
        isAi: true,
        connected: true,
      });
      chosenGhostType = 'warden';
    } else {
      let ghostSession = room.settings.ghostPlayerId ? room.sessions.get(room.settings.ghostPlayerId) : null;
      if (!ghostSession || !ghostSession.connected) {
        ghostSession = connectedSessions[Math.floor(Math.random() * connectedSessions.length)];
      }
      chosenGhostType = ghostSession.selectedGhostType;
      for (const s of connectedSessions) {
        participants.push({
          id: s.id,
          nickname: s.nickname,
          role: s.id === ghostSession.id ? 'ghost' : 'survivor',
          connected: true,
        });
      }
    }

    const seed = Math.floor(Math.random() * 0x7fffffff) + 1;
    const mapData = getMapData(room.settings.mapId);
    room.engine = new GameEngine(
      participants,
      chosenGhostType,
      room.settings.durationPreset,
      seed,
      {
        onToast: (playerId, message, level) => {
          if (playerId) {
            const target = room.sessions.get(playerId);
            this.send(target?.ws ?? null, { type: 'TOAST', message, level });
          } else {
            for (const s of room.sessions.values()) {
              this.send(s.ws, { type: 'TOAST', message, level });
            }
          }
        },
        onJumpscare: (playerId, payload) => {
          const target = room.sessions.get(playerId);
          this.send(target?.ws ?? null, { type: 'JUMPSCARE', payload });
        },
        onPickupHint: (playerId, itemName, description) => {
          const target = room.sessions.get(playerId);
          this.send(target?.ws ?? null, { type: 'ITEM_PICKUP_HINT', itemName, description });
        },
        onPistolFeedback: (playerId, hit) => {
          const target = room.sessions.get(playerId);
          this.send(target?.ws ?? null, { type: 'PISTOL_FEEDBACK', hit });
        },
        onGameOver: (summary) => {
          room.lastSummary = summary;
          for (const s of room.sessions.values()) {
            this.send(s.ws, { type: 'GAME_OVER', summary, hostId: room.hostId });
          }
          if (room.tickTimer) {
            clearInterval(room.tickTimer);
            room.tickTimer = null;
          }
        },
      },
      room.settings.mapId,
    );
    room.engine.setHostId(room.hostId);

    for (const s of room.sessions.values()) {
      this.send(s.ws, {
        type: 'GAME_START',
        seed,
        mapId: room.settings.mapId,
        mapVersion: mapData.version,
        myPlayerId: s.id,
        hostId: room.hostId,
      });
    }

    // Immediate initial state push
    this.broadcastGameState(room);

    room.tickTimer = setInterval(() => {
      if (!room.engine) return;
      room.engine.step(SERVER_TICK_MS / 1000);
      this.broadcastGameState(room);
    }, SERVER_TICK_MS);
  }

  private stopMatch(room: GameRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    room.engine = null;
    room.lastSummary = null;
  }

  private broadcastLobby(room: GameRoom): void {
    for (const s of room.sessions.values()) {
      const lobby: RoomLobbySnapshot = {
        roomCode: room.code,
        inMatch: Boolean(room.engine),
        players: [...room.sessions.values()].map((p) => ({
          id: p.id,
          nickname: p.nickname,
          isHost: p.id === room.hostId,
          ready: p.ready,
          connected: p.connected,
        })),
        settings: { ...room.settings },
        myPlayerId: s.id,
        myReconnectToken: s.reconnectToken,
        selectedGhostType: s.selectedGhostType,
      };
      this.send(s.ws, { type: 'LOBBY_STATE', lobby });
    }
  }

  private broadcastGameState(room: GameRoom): void {
    if (!room.engine) return;
    for (const s of room.sessions.values()) {
      if (!s.connected || !s.ws) continue;
      const state = room.engine.buildSnapshotForPlayer(s.id);
      this.send(s.ws, { type: 'GAME_STATE', state });
    }
  }

  private cleanupIdleRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      // Expire disconnected sessions past grace window in lobby
      if (!room.engine) {
        for (const [pid, s] of room.sessions.entries()) {
          if (!s.connected && s.disconnectedAt && now - s.disconnectedAt > RECONNECT_GRACE_MS) {
            room.sessions.delete(pid);
          }
        }
      }
      if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        this.stopMatch(room);
        this.rooms.delete(code);
      }
    }
  }
}
