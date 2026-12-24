import type { MatchSummaryPayload } from '../../../shared/protocol.js';

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export class SummaryUI {
  private root: HTMLElement;
  private onReturnLobby: () => void;

  constructor(root: HTMLElement, onReturnLobby: () => void) {
    this.root = root;
    this.onReturnLobby = onReturnLobby;
  }

  show(summary: MatchSummaryPayload, isHost: boolean): void {
    this.root.classList.remove('hidden');
    const winColor = summary.winner === 'survivors' ? '#9ee8a6' : '#e63946';
    const winHeading = summary.winner === 'survivors' ? '幸存舍友逃出生天！' : '深夜宿舍全员沦陷！';
    const mm = String(Math.floor(summary.durationSec / 60)).padStart(2, '0');
    const ss = String(summary.durationSec % 60).padStart(2, '0');

    this.root.innerHTML = `
      <div class="panel-card">
        <h1 class="game-title" style="color:${winColor}">${winHeading}</h1>
        <p class="game-subtitle">${esc(summary.reason)}</p>

        <div class="room-code-banner">
          <div>
            <div style="font-size:12px;color:#8a998c">本局隐藏厉鬼真身揭晓</div>
            <div style="font-size:22px;font-weight:700;color:#ef4444">${esc(summary.revealedGhostName)}</div>
          </div>
          <div style="text-align:right;font-size:13px">
            <div>对局时长：<b>${mm}:${ss}</b></div>
            <div>逃生人数：<b>${summary.escapedCount} / ${summary.totalSurvivors}</b></div>
          </div>
        </div>

        <div class="section-title">本局全员战绩</div>
        <div class="player-list">
          ${summary.players
            .map((p) => {
              const statusText =
                p.role === 'ghost'
                  ? '本局主鬼'
                  : p.finalStatus === 'escaped'
                    ? '成功逃生'
                    : p.finalStatus === 'minion'
                      ? '倒戈化作伥鬼'
                      : '未能撤离';
              const statusColor =
                p.role === 'ghost'
                  ? '#ef4444'
                  : p.finalStatus === 'escaped'
                    ? '#9ee8a6'
                    : '#f5b942';
              return `
                <div class="player-chip">
                  <span>${esc(p.nickname)}${p.isAi ? ' [AI]' : ''}</span>
                  <span style="color:${statusColor}">${statusText}</span>
                </div>`;
            })
            .join('')}
        </div>

        <div class="btn-row">
          ${
            isHost
              ? '<button id="btn-back-lobby" class="btn primary">返回房间再来一局</button>'
              : '<div style="font-size:13px;color:#8a998c">等待房主点击返回房间开启下一局……</div>'
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back-lobby')?.addEventListener('click', () => {
      this.onReturnLobby();
    });
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}
