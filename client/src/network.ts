import type { C2SMessage, S2CMessage } from '../../shared/protocol.js';

const STORAGE_KEY = 'lights_out_404_session';

export interface SavedSession {
  roomCode: string;
  nickname: string;
  reconnectToken: string;
  savedAt: number;
}

export class GameNetworkClient {
  private ws: WebSocket | null = null;
  private onMessageCb: (msg: S2CMessage) => void;
  private onStatusCb: (connected: boolean) => void;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingQueue: C2SMessage[] = [];
  private manualClose = false;

  constructor(onMessage: (msg: S2CMessage) => void, onStatus: (connected: boolean) => void) {
    this.onMessageCb = onMessage;
    this.onStatusCb = onStatus;
  }

  connect(): void {
    this.manualClose = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.onStatusCb(true);
      while (this.pendingQueue.length > 0) {
        const msg = this.pendingQueue.shift()!;
        this.send(msg);
      }
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as S2CMessage;
        this.onMessageCb(parsed);
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.onStatusCb(false);
      // F-02: Refresh savedAt on disconnect so the 90s reconnect window starts from disconnect time
      this.touchSession();
      if (!this.manualClose) {
        this.scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // handled on close
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
      const saved = this.loadSavedSession();
      if (saved && Date.now() - saved.savedAt < 90_000) {
        this.send({
          type: 'JOIN_ROOM',
          roomCode: saved.roomCode,
          nickname: saved.nickname,
          reconnectToken: saved.reconnectToken,
        });
      }
    }, 1500);
  }

  send(msg: C2SMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      if (msg.type !== 'PLAYER_INPUT') {
        this.pendingQueue.push(msg);
      }
      this.connect();
    }
  }

  saveSession(roomCode: string, nickname: string, reconnectToken: string): void {
    try {
      const payload: SavedSession = { roomCode, nickname, reconnectToken, savedAt: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }

  touchSession(): void {
    const saved = this.loadSavedSession();
    if (!saved) return;
    this.saveSession(saved.roomCode, saved.nickname, saved.reconnectToken);
  }

  loadSavedSession(): SavedSession | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedSession;
    } catch {
      return null;
    }
  }

  clearSavedSession(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  dispose(): void {
    this.manualClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }
}
