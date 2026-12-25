import { GHOST_DEFS, ITEM_DEFS } from '../../../shared/constants.js';
import { getFloorLabel, getMapData, getRoomAt } from '../../../shared/mapData.js';
import type { GameStateSnapshot } from '../../../shared/protocol.js';

export class HudUI {
  private phaseBanner = document.getElementById('phase-banner')!;
  private matchTimer = document.getElementById('match-timer')!;
  private roomIndicator = document.getElementById('room-indicator')!;
  private objectiveDetail = document.getElementById('objective-detail')!;
  private clueBanner = document.getElementById('clue-banner')!;
  private channelWrap = document.getElementById('channel-bar-wrap')!;
  private channelLabel = document.getElementById('channel-label')!;
  private channelFill = document.getElementById('channel-fill')!;
  private trappedOverlay = document.getElementById('trapped-overlay')!;
  private trappedTitle = document.getElementById('trapped-title');
  private trappedCountdown = document.getElementById('trapped-countdown')!;
  private escapedOverlay = document.getElementById('escaped-overlay')!;
  private toastStack = document.getElementById('toast-stack')!;
  private pickupBanner = document.getElementById('pickup-purpose-banner');
  private crosshairEl = document.getElementById('crosshair');

  private survivorBars = document.getElementById('survivor-bars')!;
  private staminaLabel = document.getElementById('stamina-label');
  private staminaFill = document.getElementById('stamina-fill')!;
  private batteryFill = document.getElementById('battery-fill')!;
  private fuseBadge = document.getElementById('fuse-badge')!;
  private inventoryBar = document.getElementById('inventory-bar')!;
  private slot0 = document.getElementById('slot-0') as HTMLButtonElement;
  private slot1 = document.getElementById('slot-1') as HTMLButtonElement;
  private tcSlot0 = document.getElementById('tc-slot-0') as HTMLButtonElement | null;
  private tcSlot1 = document.getElementById('tc-slot-1') as HTMLButtonElement | null;

  private ghostSkillBar = document.getElementById('ghost-skill-bar')!;
  private btnAttack = document.getElementById('btn-ghost-attack') as HTMLButtonElement;
  private btnSkill1 = document.getElementById('btn-ghost-skill1') as HTMLButtonElement;
  private btnSkill2 = document.getElementById('btn-ghost-skill2') as HTMLButtonElement;
  private pcHint = document.getElementById('pc-hint')!;

  private armedPistolSlot: number | null = null;
  private pickupHintTimer: ReturnType<typeof setTimeout> | null = null;
  private hitConfirmTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: {
    onUseItem(slot: number): void;
    onGhostAttack(): void;
    onGhostSkill(skill: 1 | 2): void;
  }) {
    this.slot0.addEventListener('click', () => {
      callbacks.onUseItem(0);
      this.slot0.blur();
    });
    this.slot1.addEventListener('click', () => {
      callbacks.onUseItem(1);
      this.slot1.blur();
    });
    this.btnAttack.addEventListener('click', () => {
      callbacks.onGhostAttack();
      this.btnAttack.blur();
    });
    this.btnSkill1.addEventListener('click', () => {
      callbacks.onGhostSkill(1);
      this.btnSkill1.blur();
    });
    this.btnSkill2.addEventListener('click', () => {
      callbacks.onGhostSkill(2);
      this.btnSkill2.blur();
    });
  }

  pushToast(message: string, level: 'info' | 'warn' | 'danger'): void {
    const div = document.createElement('div');
    div.className = `toast-item ${level}`;
    div.textContent = message;
    this.toastStack.appendChild(div);
    while (this.toastStack.children.length > 4) {
      this.toastStack.removeChild(this.toastStack.firstChild!);
    }
    setTimeout(() => {
      div.remove();
    }, 4500);
  }

  /**
   * AC-80: Displays a 5-second smooth fade-in / fade-out item or objective purpose hint at the bottom of the screen.
   * Consecutive pickups cleanly replace the message and restart the 5-second timer.
   */
  showPickupHint(itemName: string, description: string): void {
    if (!this.pickupBanner) return;
    if (this.pickupHintTimer) {
      clearTimeout(this.pickupHintTimer);
      this.pickupHintTimer = null;
    }
    this.pickupBanner.textContent = `【${itemName}】${description}`;
    this.pickupBanner.setAttribute('data-item-name', itemName);
    this.pickupBanner.setAttribute('data-active', 'true');
    this.pickupBanner.classList.remove('hidden', 'showing');
    // Force reflow so rapid consecutive pickups replay the 5s fade-in/out cleanly
    void this.pickupBanner.offsetWidth;
    this.pickupBanner.classList.add('showing');
    this.pickupHintTimer = setTimeout(() => {
      this.clearPickupHint();
    }, 5000);
  }

  clearPickupHint(): void {
    if (this.pickupHintTimer) {
      clearTimeout(this.pickupHintTimer);
      this.pickupHintTimer = null;
    }
    if (!this.pickupBanner) return;
    this.pickupBanner.classList.remove('showing');
    this.pickupBanner.classList.add('hidden');
    this.pickupBanner.setAttribute('data-active', 'false');
  }

  setPistolArmedSlot(slotIndex: number | null): void {
    this.armedPistolSlot = slotIndex;
    const isArmed = slotIndex !== null;
    this.crosshairEl?.classList.toggle('pistol-aim', isArmed);
    this.slot0.classList.toggle('armed', slotIndex === 0);
    this.slot1.classList.toggle('armed', slotIndex === 1);
    this.tcSlot0?.classList.toggle('armed', slotIndex === 0);
    this.tcSlot1?.classList.toggle('armed', slotIndex === 1);
  }

  flashCrosshairHit(): void {
    if (!this.crosshairEl) return;
    if (this.hitConfirmTimer) {
      clearTimeout(this.hitConfirmTimer);
      this.hitConfirmTimer = null;
    }
    this.crosshairEl.classList.add('hit-confirm');
    this.hitConfirmTimer = setTimeout(() => {
      this.crosshairEl?.classList.remove('hit-confirm');
      this.hitConfirmTimer = null;
    }, 360);
  }

  update(state: GameStateSnapshot, selfId: string): void {
    // Match clock
    const rem = Math.max(0, Math.ceil(state.remainingSec));
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    this.matchTimer.textContent = `${mm}:${ss}`;

    const map = getMapData(state.mapId);
    const hasDualGates = map.exitGates.length > 1;

    // Phase banner & objective detail
    if (state.phase === 'POWER_OUT') {
      this.phaseBanner.textContent = '阶段一：拉闸通电';
      this.phaseBanner.classList.remove('danger');
      this.objectiveDetail.textContent = `修复配电闸 ${state.powerPanelsRepaired}/${state.powerPanelsRequired}（先拾取保险丝${map.mapBoards.length > 0 ? ' · 公告栏/值班室按 E 查图' : ''}）`;
    } else if (state.phase === 'KEY_HUNT') {
      this.phaseBanner.textContent = '阶段二：搜寻钥匙与门禁密码';
      this.phaseBanner.classList.remove('danger');
      this.objectiveDetail.textContent = `大门钥匙：${state.hasGateKey ? '已找到' : '未找到'} ｜ 门禁密码：${state.hasGatePassword ? '已找到' : '未找到'}`;
    } else if (state.phase === 'FINAL_ESCAPE') {
      this.phaseBanner.textContent = state.finalGateOpen
        ? hasDualGates
          ? '阶段三：双逃生门已开启！立刻冲出撤离！'
          : '阶段三：大铁门已升起！立刻冲出撤离！'
        : `终局警报：逃生大门开启倒计时 ${state.finalGateTimer.toFixed(1)}s`;
      this.phaseBanner.classList.add('danger');
      this.objectiveDetail.textContent = state.finalGateOpen
        ? hasDualGates
          ? '目标：冲出【正南主校门】或【东北后山铁栅门】！'
          : '目标：穿过 1F 一楼大厅大铁门！'
        : '全区红灯爆闪 · 主鬼狂暴加速 · 坚持 30 秒！';
    }

    if (state.clueHint && state.phase === 'KEY_HUNT') {
      this.clueBanner.textContent = state.clueHint;
      this.clueBanner.classList.remove('hidden');
    } else {
      this.clueBanner.classList.add('hidden');
    }

    const me = state.players.find((p) => p.id === selfId);
    if (!me) return;

    const room = getRoomAt(me.x, me.y, me.z, map);
    const floorTag = getFloorLabel(me.y);
    const roleTag =
      me.role === 'ghost' && me.ghostType
        ? `主鬼·${GHOST_DEFS[me.ghostType].name}`
        : me.status === 'minion'
          ? '倒戈伥鬼（减速报点）'
          : me.hidingSpotId
            ? '躲藏中（按 E 出来）'
            : '幸存舍友';
    this.roomIndicator.textContent = `${floorTag} · ${room?.name ?? '通道/楼梯间'} ｜ ${roleTag}`;

    // Trapped / Escaped overlays
    this.trappedOverlay.classList.toggle('hidden', me.status !== 'trapped');
    if (me.status === 'trapped') {
      if (this.trappedTitle) {
        this.trappedTitle.textContent = `你被困在【${room?.name ?? '禁闭关押点'}】！`;
      }
      this.trappedCountdown.textContent = `${me.trappedTimer.toFixed(1)}s 后将彻底阵亡并倒戈化作伥鬼……等待舍友撬门营救！`;
    }
    this.escapedOverlay.classList.toggle('hidden', me.status !== 'escaped');

    // Channel progress bar
    if (me.interactLabel && (me.interactProgress ?? 0) > 0) {
      this.channelWrap.classList.remove('hidden');
      this.channelLabel.textContent = me.interactLabel;
      this.channelFill.style.width = `${Math.min(100, Math.round((me.interactProgress ?? 0) * 100))}%`;
    } else {
      this.channelWrap.classList.add('hidden');
    }

    // Bottom HUD bars depending on role/status
    const isGhost = me.role === 'ghost';
    const isMinion = me.status === 'minion';

    this.survivorBars.classList.toggle('hidden', isGhost || isMinion);
    this.inventoryBar.classList.toggle('hidden', isGhost || isMinion);
    this.ghostSkillBar.classList.toggle('hidden', !isGhost && !isMinion);

    if (!isGhost && !isMinion) {
      this.pcHint.textContent =
        this.armedPistolSlot !== null
          ? '【手枪举枪瞄准中】左键 / 空格 向鬼开火（一次性）· 再按 1/2 收枪 · WASD移动 · Shift疾跑 · F手电'
          : '点击画面锁定视角 · WASD移动 · Shift疾跑 · C蹲伏 · E交互/躲藏 · F手电 · 1/2道具 · X急转180° · ESC解锁鼠标';
      this.staminaFill.style.width = `${Math.round(me.stamina ?? 100)}%`;
      const exhausted = Boolean(me.staminaExhausted);
      this.staminaFill.classList.toggle('exhausted', exhausted);
      if (this.staminaLabel) {
        this.staminaLabel.textContent = exhausted ? '喘息' : '体力';
        this.staminaLabel.classList.toggle('exhausted-text', exhausted);
      }
      this.batteryFill.style.width = `${Math.round(me.battery ?? 100)}%`;
      this.fuseBadge.classList.toggle('hidden', !me.hasFuse);
      const inv = me.inventory ?? [];
      const fmtSlot = (idx: number) => {
        const it = inv[idx];
        if (!it) return `[${idx + 1}] 空`;
        const short = ITEM_DEFS[it].shortName;
        return this.armedPistolSlot === idx && it === 'pistol' ? `[${idx + 1}] ${short}·瞄准` : `[${idx + 1}] ${short}`;
      };
      const text0 = fmtSlot(0);
      const text1 = fmtSlot(1);
      this.slot0.textContent = text0;
      this.slot1.textContent = text1;
      if (this.tcSlot0) this.tcSlot0.textContent = text0;
      if (this.tcSlot1) this.tcSlot1.textContent = text1;
    } else {
      const warpNote =
        isGhost && map.spectralNodes.length > 0
          ? (me.spectralWarpCd ?? 0) > 0
            ? ` · 紫圈灵异穿行冷却(${Math.ceil(me.spectralWarpCd ?? 0)}s)`
            : ' · 靠近紫圈按 E 跨区灵异穿行'
          : '';
      this.pcHint.textContent = isGhost
        ? `点击画面锁定视角 · WASD移动 · 左键/空格抓捕破门 · Q技能1 · R技能2 · E开门/穿行${warpNote} · X急转180° · ESC解锁鼠标`
        : '点击画面锁定视角 · WASD移动 · 左键/空格纠缠减速并向主鬼报点 · E开门 · X急转180°（注意躲避强光手电）';
      const atkCd = me.attackCd ?? 0;
      this.btnAttack.disabled = atkCd > 0;
      this.btnAttack.textContent = isMinion
        ? atkCd > 0
          ? `纠缠 (${atkCd.toFixed(1)}s)`
          : '[左键] 纠缠报点'
        : atkCd > 0
          ? `抓捕 (${atkCd.toFixed(1)}s)`
          : '[左键] 抓捕/破门';

      const tcAttack = document.getElementById('tc-attack') as HTMLButtonElement | null;
      if (tcAttack) {
        tcAttack.disabled = atkCd > 0;
        tcAttack.textContent = isMinion
          ? atkCd > 0
            ? `纠缠 ${atkCd.toFixed(1)}s`
            : '纠缠报点'
          : atkCd > 0
            ? `抓捕 ${atkCd.toFixed(1)}s`
            : '抓捕/破门';
      }

      this.btnSkill1.classList.toggle('hidden', !isGhost);
      this.btnSkill2.classList.toggle('hidden', !isGhost);

      if (isGhost && me.ghostType) {
        const gdef = GHOST_DEFS[me.ghostType];
        const cd1 = me.skill1Cd ?? 0;
        const cd2 = me.skill2Cd ?? 0;
        // F-04: Allow manual cancel button while disguised or invisible
        const canCancelS1 =
          (me.ghostType === 'mimic' && Boolean(me.disguiseAsPlayerId)) ||
          (me.ghostType === 'wraith' && me.invisible);
        this.btnSkill1.disabled = cd1 > 0 && !canCancelS1;
        this.btnSkill2.disabled = cd2 > 0;
        const cancelLabel = me.ghostType === 'mimic' ? '撕皮现形' : '立即现形';
        this.btnSkill1.textContent = canCancelS1
          ? `[Q] ${cancelLabel}`
          : cd1 > 0
            ? `[Q] ${gdef.skill1.name} (${Math.ceil(cd1)}s)`
            : `[Q] ${gdef.skill1.name}`;
        this.btnSkill2.textContent = cd2 > 0 ? `[R] ${gdef.skill2.name} (${Math.ceil(cd2)}s)` : `[R] ${gdef.skill2.name}`;

        const tc1 = document.getElementById('tc-skill1');
        const tc2 = document.getElementById('tc-skill2');
        if (tc1) tc1.textContent = canCancelS1 ? cancelLabel : cd1 > 0 ? `${Math.ceil(cd1)}s` : gdef.skill1.name;
        if (tc2) tc2.textContent = cd2 > 0 ? `${Math.ceil(cd2)}s` : gdef.skill2.name;
      }
    }
  }
}
