import {
  DURATION_PRESETS,
  GHOST_DEFS,
  GHOST_LIST,
  MAP_LIST,
  MAP_META,
  type DurationPreset,
  type GhostType,
  type MapId,
} from '../../../shared/constants.js';
import type { RoomLobbySnapshot, RoomSettings } from '../../../shared/protocol.js';
import type { SavedSession } from '../network.js';

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface LobbyCallbacks {
  onCreateRoom(nickname: string): void;
  onJoinRoom(roomCode: string, nickname: string, reconnectToken?: string): void;
  onLeaveRoom(): void;
  onToggleReady(ready: boolean): void;
  onUpdateSettings(settings: Partial<RoomSettings>): void;
  onSelectGhost(ghostType: GhostType): void;
  onStartGame(): void;
  onUserGesture(): void;
  onRequestLandscapeFullscreen(): void;
  onOpenSettings(): void;
}

export class LobbyUI {
  private root: HTMLElement;
  private cb: LobbyCallbacks;
  private nickname = '';
  private roomInput = '';
  private errorMsg = '';
  private lobby: RoomLobbySnapshot | null = null;
  private savedSession: SavedSession | null = null;
  private wsConnected = false;
  private statusLabel = '';

  constructor(root: HTMLElement, cb: LobbyCallbacks) {
    this.root = root;
    this.cb = cb;

    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom && /^\d{4}$/.test(urlRoom)) {
      this.roomInput = urlRoom;
    }
    try {
      this.nickname = localStorage.getItem('lights_out_404_nick') || '';
    } catch {
      // ignore
    }
  }

  setConnectionStatus(connected: boolean, label?: string): void {
    this.wsConnected = connected;
    if (label !== undefined) this.statusLabel = label;
    if (!this.lobby) this.render();
  }

  setSavedSession(saved: SavedSession | null): void {
    this.savedSession = saved;
    if (!this.lobby) this.render();
  }

  setError(message: string): void {
    this.errorMsg = message;
    this.render();
  }

  setLobbyState(lobby: RoomLobbySnapshot | null): void {
    this.lobby = lobby;
    this.errorMsg = '';
    this.render();
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.render();
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  private persistNick(nick: string): void {
    this.nickname = nick;
    try {
      localStorage.setItem('lights_out_404_nick', nick);
    } catch {
      // ignore
    }
  }

  render(): void {
    if (!this.lobby) {
      this.renderLanding();
    } else {
      this.renderRoom(this.lobby);
    }
  }

  private renderLanding(): void {
    const canRestore = this.savedSession && Date.now() - this.savedSession.savedAt < 90_000;
    this.root.innerHTML = `
      <div class="panel-card">
        <div class="lobby-header-row">
          <h1 class="game-title">熄灯 404</h1>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button id="btn-lobby-settings" class="btn secondary" style="padding:6px 10px;font-size:12px" type="button">⚙ 键位/灵敏度设置</button>
            <button id="btn-lobby-landscape" class="btn secondary mobile-only-btn" type="button">切换全屏横屏</button>
          </div>
        </div>
        <p class="game-subtitle">
          傍晚封校 · 废弃老校区三层立体综合体（6.9 倍超大场景）+ 经典 404 宿舍楼 · 3D 复古 VHS 1vN 恐怖追杀<br/>
          联机状态：${this.wsConnected ? `<span style="color:#9ee8a6">● ${esc(this.statusLabel || '已连接服务器')}</span>` : `<span style="color:#f5b942">● ${esc(this.statusLabel || '正在连接服务器...')}</span>`}
        </p>

        ${
          canRestore && this.savedSession
            ? `<div class="room-code-banner">
                 <div>检测到掉线对局：房间 <strong>${esc(this.savedSession.roomCode)}</strong>（${esc(this.savedSession.nickname)}）</div>
                 <button id="btn-restore" class="btn secondary">断线重连</button>
               </div>`
            : ''
        }

        <div class="section-title">01 / 舍友昵称</div>
        <input id="inp-nick" class="input-box" maxlength="14" placeholder="输入你的宿舍昵称（如：404号床王哥）" value="${esc(this.nickname)}" />

        <div class="section-title">02 / 创建或输入 4 位房间号加入</div>
        <div class="form-grid">
          <div>
            <button id="btn-create" class="btn primary" style="width:100%">创建宿舍房间（生成 4 位房号）</button>
          </div>
          <div style="display:flex;gap:8px">
            <input id="inp-room" class="input-box" maxlength="4" inputmode="numeric" placeholder="4位房间号 (如 4048)" value="${esc(this.roomInput)}" />
            <button id="btn-join" class="btn secondary" style="white-space:nowrap">加入房间</button>
          </div>
        </div>

        ${this.errorMsg ? `<div class="error-banner">${esc(this.errorMsg)}</div>` : ''}

        <div class="section-title">03 / 三段式逃生速览（10 秒上手）</div>
        <p class="game-subtitle" style="margin:6px 0 0">
          ① <b>跨区通电</b>：搜寻保险丝并拉起 3 处跨区配电闸（中庭公告栏/值班室按 E 可看 5 秒平面图，B1 管廊可拉下防爆铁闸拦鬼） →
          ② <b>寻钥破码</b>：找到宿管大门钥匙与门禁密码（团队共享） →
          ③ <b>双门冲刺</b>：拉响终局 30 秒红灯警报，正南主校门与东北后山铁栅门同步开启！<br/>
          * 被抓首次就近关入 3 处关押点之一等待营救；彻底阵亡将<b>倒戈化作伥鬼</b>纠缠减速舍友并为主鬼报点！
        </p>
      </div>
    `;

    const nickInput = this.root.querySelector('#inp-nick') as HTMLInputElement;
    const roomInput = this.root.querySelector('#inp-room') as HTMLInputElement;

    nickInput.addEventListener('input', () => this.persistNick(nickInput.value));
    roomInput.addEventListener('input', () => {
      this.roomInput = roomInput.value.replace(/\D/g, '').slice(0, 4);
      roomInput.value = this.roomInput;
    });

    this.root.querySelector('#btn-create')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.persistNick(nickInput.value);
      this.cb.onCreateRoom(nickInput.value || '宿舍房主');
    });

    this.root.querySelector('#btn-join')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.persistNick(nickInput.value);
      if (!/^\d{4}$/.test(roomInput.value)) {
        this.setError('请输入有效的 4 位数字房间号');
        return;
      }
      this.cb.onJoinRoom(roomInput.value, nickInput.value || '舍友');
    });

    this.root.querySelector('#btn-restore')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      if (this.savedSession) {
        this.cb.onJoinRoom(this.savedSession.roomCode, this.savedSession.nickname, this.savedSession.reconnectToken);
      }
    });

    this.root.querySelector('#btn-lobby-landscape')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onRequestLandscapeFullscreen();
    });

    this.root.querySelector('#btn-lobby-settings')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onOpenSettings();
    });
  }

  private renderRoom(lobby: RoomLobbySnapshot): void {
    const me = lobby.players.find((p) => p.id === lobby.myPlayerId);
    const isHost = Boolean(me?.isHost);
    const selectedGhost = lobby.selectedGhostType ?? 'warden';
    const selectedGhostDef = GHOST_DEFS[selectedGhost];
    const isDesignatedGhost = !lobby.settings.useAiGhost && lobby.settings.ghostPlayerId === lobby.myPlayerId;

    this.root.innerHTML = `
      <div class="panel-card">
        <div class="room-code-banner">
          <div>
            <div style="font-size:12px;color:#8a998c">房间号（发给舍友秒进）</div>
            <div class="room-code-num">${esc(lobby.roomCode)}</div>
          </div>
          <div class="btn-row" style="margin-top:0">
            <button id="btn-room-settings" class="btn secondary" type="button">⚙ 设置</button>
            <button id="btn-room-landscape" class="btn secondary mobile-only-btn" type="button">全屏横屏</button>
            <button id="btn-copy-link" class="btn secondary">复制直连网址</button>
            <button id="btn-leave" class="btn">退出房间</button>
          </div>
        </div>

        <div class="section-title">舍友名单（${lobby.players.length} / 6 人）</div>
        <div class="player-list">
          ${lobby.players
            .map(
              (p) => `
              <div class="player-chip">
                <span>${esc(p.nickname)} ${p.isHost ? '<small style="color:#f5b942">[房主]</small>' : ''}</span>
                <span style="color:${p.connected ? (p.ready ? '#9ee8a6' : '#f5b942') : '#e63946'}">
                  ${!p.connected ? '掉线' : p.ready ? '已就绪' : '未准备'}
                </span>
              </div>`,
            )
            .join('')}
        </div>

        <div class="section-title">选择场景地图${isHost ? '（房主可切换）' : '（由房主选定）'}</div>
        <div class="map-grid">
          ${MAP_LIST.map((mid) => {
            const m = MAP_META[mid];
            const selected = (lobby.settings.mapId ?? 'abandoned_campus') === mid;
            return `
              <button class="map-card ${selected ? 'selected' : ''}" data-map="${mid}" ${isHost ? '' : 'disabled'}>
                <h4><span>${esc(m.name)}</span><span class="map-badge">${esc(m.badge)}</span></h4>
                <p>${esc(m.description)}</p>
              </button>`;
          }).join('')}
        </div>

        <div class="section-title">对局设置${isHost ? '（房主可调）' : '（仅房主可修改）'}</div>
        <div class="settings-row">
          <select id="sel-duration" ${isHost ? '' : 'disabled'}>
            ${(['standard', 'quick'] as DurationPreset[])
              .map(
                (k) =>
                  `<option value="${k}" ${lobby.settings.durationPreset === k ? 'selected' : ''}>${DURATION_PRESETS[k].label}</option>`,
              )
              .join('')}
          </select>

          <select id="sel-ghost-player" ${isHost && !lobby.settings.useAiGhost ? '' : 'disabled'}>
            <option value="" ${lobby.settings.ghostPlayerId === null ? 'selected' : ''}>主鬼分配：每局随机</option>
            ${lobby.players
              .map(
                (p) =>
                  `<option value="${esc(p.id)}" ${lobby.settings.ghostPlayerId === p.id ? 'selected' : ''}>指定主鬼：${esc(p.nickname)}</option>`,
              )
              .join('')}
          </select>

          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input id="chk-ai-ghost" type="checkbox" ${lobby.settings.useAiGhost ? 'checked' : ''} ${isHost ? '' : 'disabled'} />
            启用 AI 巡逻鬼（单人测试/双人合作）
          </label>
        </div>

        <div class="section-title">秘密预设厉鬼（若本局你当鬼将启用，人类开局不可见）</div>
        ${
          isDesignatedGhost
            ? `<div id="lobby-ghost-assigned-banner" class="lobby-ghost-assigned-banner">
                 本局房主已指定你为【主鬼】 · 下方已展开你所选厉鬼的专属技能（仅你可见，对人类保密）
               </div>`
            : ''
        }
        <div class="ghost-grid">
          ${GHOST_LIST.map((gid) => {
            const g = GHOST_DEFS[gid];
            return `
              <button class="ghost-card ${selectedGhost === gid ? 'selected' : ''}" data-ghost="${gid}">
                <h4 style="color:${g.accentColor}">${esc(g.name)}</h4>
                <p>${esc(g.tagline)}</p>
              </button>`;
          }).join('')}
        </div>

        <div id="lobby-ghost-skills" class="lobby-ghost-skills ${isDesignatedGhost ? 'designated' : ''}" data-ghost="${selectedGhost}">
          <div class="lgs-header">
            <div class="lgs-title-group">
              <strong style="color:${selectedGhostDef.accentColor}">${esc(selectedGhostDef.name)} · 专属技能</strong>
              <span class="lgs-tagline">${esc(selectedGhostDef.tagline)}</span>
            </div>
            <span class="lgs-role-badge">${isDesignatedGhost ? '本局生效主鬼' : '当前选中预览'}</span>
          </div>
          <div class="lgs-grid">
            <div class="lgs-skill-item">
              <div class="lgs-skill-head">
                <span class="lgs-key">[Q] 技能一</span>
                <strong>${esc(selectedGhostDef.skill1.name)}</strong>
                <span class="lgs-meta">冷却 ${selectedGhostDef.skill1.cooldownSec}s · 持续 ${selectedGhostDef.skill1.durationSec}s</span>
              </div>
              <p>${esc(selectedGhostDef.skill1.description)}</p>
            </div>
            <div class="lgs-skill-item">
              <div class="lgs-skill-head">
                <span class="lgs-key">[R] 技能二</span>
                <strong>${esc(selectedGhostDef.skill2.name)}</strong>
                <span class="lgs-meta">冷却 ${selectedGhostDef.skill2.cooldownSec}s · 持续 ${selectedGhostDef.skill2.durationSec}s</span>
              </div>
              <p>${esc(selectedGhostDef.skill2.description)}</p>
            </div>
          </div>
        </div>

        ${this.errorMsg ? `<div class="error-banner">${esc(this.errorMsg)}</div>` : ''}

        <div class="btn-row">
          <button id="btn-ready" class="btn secondary">${me?.ready ? '取消准备' : '准备就绪'}</button>
          ${isHost ? '<button id="btn-start" class="btn primary">开始熄灯对局</button>' : ''}
        </div>
      </div>
    `;

    this.root.querySelector('#btn-copy-link')?.addEventListener('click', () => {
      const link = `${window.location.origin}${window.location.pathname}?room=${lobby.roomCode}`;
      navigator.clipboard?.writeText(link).catch(() => {});
      const btn = this.root.querySelector('#btn-copy-link') as HTMLButtonElement;
      if (btn) btn.textContent = '已复制房间链接';
    });

    this.root.querySelector('#btn-leave')?.addEventListener('click', () => {
      this.cb.onLeaveRoom();
    });

    this.root.querySelector('#btn-ready')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onToggleReady(!me?.ready);
    });

    this.root.querySelector('#btn-room-landscape')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onRequestLandscapeFullscreen();
    });

    this.root.querySelector('#btn-room-settings')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onOpenSettings();
    });

    this.root.querySelector('#btn-start')?.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onRequestLandscapeFullscreen();
      this.cb.onStartGame();
    });

    this.root.querySelector('#sel-duration')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value as DurationPreset;
      this.cb.onUpdateSettings({ durationPreset: val });
    });

    this.root.querySelector('#sel-ghost-player')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      this.cb.onUpdateSettings({ ghostPlayerId: val || null });
    });

    this.root.querySelector('#chk-ai-ghost')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.cb.onUpdateSettings({ useAiGhost: checked });
    });

    this.root.querySelectorAll('.map-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (!isHost) return;
        const mid = card.getAttribute('data-map') as MapId;
        this.cb.onUpdateSettings({ mapId: mid });
      });
    });

    this.root.querySelectorAll('.ghost-card').forEach((card) => {
      card.addEventListener('click', () => {
        const gid = card.getAttribute('data-ghost') as GhostType;
        this.cb.onSelectGhost(gid);
      });
    });
  }
}
