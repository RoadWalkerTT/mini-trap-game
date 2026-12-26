/**
 * Mini Trap Game — Main Game Controller & UI Orchestrator
 */

import {
  createBoard,
  cloneBoard,
  knockBlock,
  getValidMoves,
  analyzeBoardStability,
  chooseAIMove,
  hexKey,
} from './physics.js';
import { ToyAudio } from './audio.js';
import { ToySpinner } from './spinner.js';
import { BoardRenderer } from './renderer.js';

const PLAYER_COLORS = ['#EC4899', '#3B82F6', '#10B981', '#F59E0B'];

const DEFAULT_CONFIG = {
  mode: 'spinner', // 'spinner' | 'free'
  players: [
    { name: '玩家 1', type: 'human', aiLevel: 'smart', color: PLAYER_COLORS[0], wins: 0 },
    { name: '玩家 2', type: 'human', aiLevel: 'smart', color: PLAYER_COLORS[1], wins: 0 },
  ],
};

class MiniTrapGame {
  constructor() {
    this.audio = new ToyAudio();
    this.config = structuredClone(DEFAULT_CONFIG);
    this.wobbleEnabled = true;

    this.board = null;
    this.starterIndex = 0;
    this.turnIndex = 0;
    this.turnCount = 1;
    this.phase = 'spin'; // 'spin' | 'spinning' | 'knock' | 'animating' | 'gameover'
    this.remainingQuota = [];
    this.activeFallback = false;
    this.logs = [];
    this.roundToken = 0;
    this.totalKnockedThisRound = 0;

    this._cacheElements();
    this._initComponents();
    this._bindUI();
    this.startNewRound();
  }

  _cacheElements() {
    this.el = {
      boardCanvas: document.getElementById('boardCanvas'),
      spinnerCanvas: document.getElementById('spinnerCanvas'),
      spinBtn: document.getElementById('spinBtn'),
      spinnerCard: document.getElementById('spinnerCard'),
      freeModeBadge: document.getElementById('freeModeBadge'),
      turnBanner: document.getElementById('turnBanner'),
      turnPlayerDot: document.getElementById('turnPlayerDot'),
      turnTitle: document.getElementById('turnTitle'),
      turnHint: document.getElementById('turnHint'),
      quotaChips: document.getElementById('quotaChips'),
      stabilityValue: document.getElementById('stabilityValue'),
      stabilityFill: document.getElementById('stabilityFill'),
      stabilityTag: document.getElementById('stabilityTag'),
      pinkCount: document.getElementById('pinkCount'),
      whiteCount: document.getElementById('whiteCount'),
      playerList: document.getElementById('playerList'),
      moveLog: document.getElementById('moveLog'),
      toast: document.getElementById('toast'),

      // Header buttons
      btnQuick2P: document.getElementById('btnQuick2P'),
      btnQuickAI: document.getElementById('btnQuickAI'),
      btnSetup: document.getElementById('btnSetup'),
      btnRestart: document.getElementById('btnRestart'),
      btnRules: document.getElementById('btnRules'),
      btnSound: document.getElementById('btnSound'),
      btnWobble: document.getElementById('btnWobble'),

      // Setup modal
      setupModal: document.getElementById('setupModal'),
      setupClose: document.getElementById('setupClose'),
      modeRadios: document.querySelectorAll('input[name="gameMode"]'),
      playerCountBtns: document.querySelectorAll('.count-btn'),
      playerSlots: document.getElementById('playerSlots'),
      btnStartMatch: document.getElementById('btnStartMatch'),

      // Rules modal
      rulesModal: document.getElementById('rulesModal'),
      rulesClose: document.getElementById('rulesClose'),
      rulesOk: document.getElementById('rulesOk'),

      // Game over modal
      gameOverModal: document.getElementById('gameOverModal'),
      gameOverBadge: document.getElementById('gameOverBadge'),
      gameOverTitle: document.getElementById('gameOverTitle'),
      gameOverSub: document.getElementById('gameOverSub'),
      gameOverStats: document.getElementById('gameOverStats'),
      btnRematch: document.getElementById('btnRematch'),
      btnChangeSetup: document.getElementById('btnChangeSetup'),
    };
  }

  _initComponents() {
    this.renderer = new BoardRenderer(this.el.boardCanvas, {
      onHexClick: (key) => this._handleBoardClick(key),
    });

    this.spinner = new ToySpinner(this.el.spinnerCanvas, {
      onTick: (speedRatio) => this.audio.playSpinnerTick(speedRatio),
      onResult: (wedge) => this._handleSpinnerResult(wedge),
    });
  }

  _bindUI() {
    const triggerSpin = () => {
      if (this.phase !== 'spin') return;
      if (this.currentPlayer.type !== 'human') return;
      this._beginSpin();
    };

    this.el.spinBtn.addEventListener('click', triggerSpin);
    this.el.spinnerCanvas.addEventListener('click', triggerSpin);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !this._isAnyModalOpen()) {
        if (this.phase === 'spin' && this.currentPlayer.type === 'human') {
          e.preventDefault();
          this._beginSpin();
        }
      }
    });

    this.el.btnQuick2P.addEventListener('click', () => {
      this._applyQuickPreset('2p');
    });

    this.el.btnQuickAI.addEventListener('click', () => {
      this._applyQuickPreset('ai');
    });

    this.el.btnRestart.addEventListener('click', () => {
      this.startNewRound({ rotateStarter: false });
      this.showToast('已重新排列 37 塊冰塊！');
    });

    this.el.btnSound.addEventListener('click', () => {
      const next = !this.audio.enabled;
      this.audio.setEnabled(next);
      this.el.btnSound.setAttribute('aria-pressed', String(next));
      this.el.btnSound.textContent = next ? '音效：開' : '音效：關';
    });

    this.el.btnWobble.addEventListener('click', () => {
      this.wobbleEnabled = !this.wobbleEnabled;
      this.el.btnWobble.setAttribute('aria-pressed', String(this.wobbleEnabled));
      this.el.btnWobble.textContent = this.wobbleEnabled ? '晃動警示：開' : '晃動警示：關';
      this._syncRenderer();
    });

    // Rules modal
    this.el.btnRules.addEventListener('click', () => this._openModal(this.el.rulesModal));
    this.el.rulesClose.addEventListener('click', () => this._closeModal(this.el.rulesModal));
    this.el.rulesOk.addEventListener('click', () => this._closeModal(this.el.rulesModal));

    // Setup modal
    this.el.btnSetup.addEventListener('click', () => this._openSetupModal());
    this.el.setupClose.addEventListener('click', () => this._closeModal(this.el.setupModal));

    this.el.playerCountBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const count = Number(btn.dataset.count);
        this._draftPlayerCount = count;
        this._renderSetupDraft();
      });
    });

    this.el.btnStartMatch.addEventListener('click', () => this._applySetupAndStart());

    // Game over modal
    this.el.btnRematch.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      this.startNewRound({ rotateStarter: true });
    });
    this.el.btnChangeSetup.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      this._openSetupModal();
    });

    // Backdrop click to close modals
    [this.el.setupModal, this.el.rulesModal].forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this._closeModal(modal);
      });
    });
  }

  get currentPlayer() {
    return this.config.players[this.turnIndex];
  }

  _isAnyModalOpen() {
    return (
      !this.el.setupModal.hidden ||
      !this.el.rulesModal.hidden ||
      !this.el.gameOverModal.hidden
    );
  }

  _openModal(modal) {
    modal.hidden = false;
  }

  _closeModal(modal) {
    modal.hidden = true;
  }

  _applyQuickPreset(preset) {
    const mode = this.config.mode;
    if (preset === '2p') {
      this.config = {
        mode,
        players: [
          { name: '玩家 1', type: 'human', aiLevel: 'smart', color: PLAYER_COLORS[0], wins: 0 },
          { name: '玩家 2', type: 'human', aiLevel: 'smart', color: PLAYER_COLORS[1], wins: 0 },
        ],
      };
      this.starterIndex = 0;
      this.startNewRound({ rotateStarter: false });
      this.showToast('已切換為「雙人同機對決」！');
    } else {
      this.config = {
        mode,
        players: [
          { name: '玩家 1', type: 'human', aiLevel: 'smart', color: PLAYER_COLORS[0], wins: 0 },
          { name: '小狗電腦', type: 'ai', aiLevel: 'smart', color: PLAYER_COLORS[1], wins: 0 },
        ],
      };
      this.starterIndex = 0;
      this.startNewRound({ rotateStarter: false });
      this.showToast('已切換為「單人對戰 AI」！');
    }
  }

  startNewRound({ rotateStarter = false } = {}) {
    this.roundToken++;
    this.board = createBoard();
    if (rotateStarter && this.config.players.length > 1) {
      this.starterIndex = (this.starterIndex + 1) % this.config.players.length;
    } else if (this.starterIndex >= this.config.players.length) {
      this.starterIndex = 0;
    }
    this.turnIndex = this.starterIndex;
    this.turnCount = 1;
    this.totalKnockedThisRound = 0;
    this.logs = [];
    this.remainingQuota = [];
    this.activeFallback = false;

    this.renderer.resetVisuals();
    this.spinner.resetHighlight();
    this._closeModal(this.el.gameOverModal);

    this._addLog(`新局開始！由 ${this.currentPlayer.name} 先攻，小心別讓小狗掉下去。`);
    this._beginTurn();
  }

  _beginTurn() {
    const token = this.roundToken;
    this.activeFallback = false;
    this.spinner.resetHighlight();

    if (this.config.mode === 'free') {
      this.phase = 'knock';
      this.remainingQuota = ['any'];
    } else {
      this.phase = 'spin';
      this.remainingQuota = [];
    }

    this._updateUI();

    if (this.currentPlayer.type === 'ai') {
      if (this.phase === 'spin') {
        setTimeout(() => {
          if (token !== this.roundToken || this.phase !== 'spin') return;
          this._beginSpin();
        }, 550);
      } else if (this.phase === 'knock') {
        this._scheduleAIKnock(token);
      }
    }
  }

  _beginSpin() {
    if (this.phase !== 'spin') return;
    this.phase = 'spinning';
    this._updateUI();
    this.spinner.spin();
  }

  _handleSpinnerResult(wedge) {
    const token = this.roundToken;
    if (this.phase !== 'spinning') return;

    const player = this.currentPlayer;

    if (wedge.quota.length === 0) {
      this.audio.playHappyChime();
      this._addLog(`${player.name} 轉到「${wedge.label}」，安全跳過本回合！`);
      this.showToast(`${player.name} 幸運跳過回合！`);
      this.phase = 'animating';
      this._updateUI();

      setTimeout(() => {
        if (token !== this.roundToken) return;
        this._advanceTurn();
      }, 950);
      return;
    }

    this.remainingQuota = [...wedge.quota];
    this.phase = 'knock';
    this.audio.playHappyChime();
    this._addLog(`${player.name} 轉到「${wedge.label}」。`);

    // Check if any required color is already depleted -> inform cleanly
    this._computeCurrentValidKeys();
    if (this.activeFallback) {
      this.showToast('場上該色冰塊已清空，自動改為任選 1 塊！');
    }

    this._updateUI();

    if (player.type === 'ai') {
      this._scheduleAIKnock(token);
    }
  }

  /**
   * Compute union of valid hex keys for the current remainingQuota.
   * Allows order-independent knocking when quota is ['pink', 'white'].
   */
  _computeCurrentValidKeys() {
    if (this.phase !== 'knock' || this.remainingQuota.length === 0) {
      this.activeFallback = false;
      return [];
    }

    const uniqueColors = [...new Set(this.remainingQuota)];
    const union = new Set();
    let fallback = false;

    for (const reqColor of uniqueColors) {
      const res = getValidMoves(this.board, reqColor);
      if (res.fallbackUsed) fallback = true;
      for (const k of res.keys) union.add(k);
    }

    this.activeFallback = fallback;
    return [...union];
  }

  _handleBoardClick(key) {
    if (this.phase !== 'knock') return;
    if (this.currentPlayer.type !== 'human') return;

    if (key === hexKey(0, 0)) {
      this.audio.playBlockedBoop();
      this.renderer.triggerCenterBump();
      this.showToast('小狗正站在中間這塊冰上，不能直接敲擊喔！');
      return;
    }

    const validKeys = this._computeCurrentValidKeys();
    if (!validKeys.includes(key)) {
      this.audio.playBlockedBoop();
      const needed = this._formatQuotaText(this.remainingQuota);
      this.showToast(`目前需要敲擊：${needed}`);
      return;
    }

    this._executeKnock(key);
  }

  _scheduleAIKnock(token) {
    setTimeout(() => {
      if (token !== this.roundToken || this.phase !== 'knock') return;
      const reqColor = this.remainingQuota[0] || 'any';
      // If quota has both pink & white, evaluate both and pick safest first
      let pick = null;
      if (this.remainingQuota.length > 1) {
        const candidates = [...new Set(this.remainingQuota)];
        const choiceColor = candidates[Math.floor(Math.random() * candidates.length)];
        pick = chooseAIMove(this.board, choiceColor, this.currentPlayer.aiLevel);
      } else {
        pick = chooseAIMove(this.board, reqColor, this.currentPlayer.aiLevel);
      }
      if (pick) {
        this._executeKnock(pick);
      }
    }, 680);
  }

  _executeKnock(key) {
    const token = this.roundToken;
    const player = this.currentPlayer;
    const cell = this.board.get(key);
    if (!cell || !cell.standing) return;

    this.phase = 'animating';
    this._updateUI();

    const boardBefore = cloneBoard(this.board);

    this.renderer.animateHammerStrike(key, () => {
      if (token !== this.roundToken) return;

      this.audio.playHammerHit();
      const result = knockBlock(this.board, key);
      if (!result.ok) {
        this.phase = 'knock';
        this._updateUI();
        return;
      }

      this.totalKnockedThisRound += result.allFallen.length;
      this.renderer.spawnFallingWaves(result.waves, boardBefore);

      // Play staggered clatter for cascading blocks
      const cascadeCount = result.allFallen.length - 1;
      for (let i = 0; i < Math.min(cascadeCount, 8); i++) {
        this.audio.playBlockClatter(0.09 + i * 0.055, i % 4);
      }

      // Consume matching quota item
      const knockedColor = cell.color;
      const exactIdx = this.remainingQuota.indexOf(knockedColor);
      if (exactIdx !== -1) {
        this.remainingQuota.splice(exactIdx, 1);
      } else {
        const anyIdx = this.remainingQuota.indexOf('any');
        if (anyIdx !== -1) this.remainingQuota.splice(anyIdx, 1);
        else this.remainingQuota.shift();
      }

      const colorName = knockedColor === 'pink' ? '粉紅' : '白色';

      if (result.puppyFell) {
        this.audio.playPuppyFall();
        this._addLog(`💥 ${player.name} 敲掉了${colorName}冰塊，小狗失去支撐掉入陷阱！`);
        this.phase = 'gameover';
        this._updateUI();

        setTimeout(() => {
          if (token !== this.roundToken) return;
          this._finishRound(player);
        }, 1080);
        return;
      }

      if (cascadeCount > 0) {
        this._addLog(`${player.name} 敲掉${colorName}冰塊，連帶震落 ${cascadeCount} 塊冰！`);
      } else {
        this._addLog(`${player.name} 穩穩敲掉 1 塊${colorName}冰塊。`);
      }

      this._updateUI();

      setTimeout(() => {
        if (token !== this.roundToken) return;
        if (this.remainingQuota.length > 0) {
          this.phase = 'knock';
          this._computeCurrentValidKeys();
          if (this.activeFallback) {
            this.showToast('場上該色冰塊已清空，改為任選 1 塊！');
          }
          this._updateUI();
          if (player.type === 'ai') {
            this._scheduleAIKnock(token);
          }
        } else {
          this._advanceTurn();
        }
      }, 420);
    });
  }

  _advanceTurn() {
    this.turnIndex = (this.turnIndex + 1) % this.config.players.length;
    if (this.turnIndex === this.starterIndex) {
      this.turnCount++;
    }
    this._pulseTurnBanner();
    this._beginTurn();
  }

  _pulseTurnBanner() {
    this.el.turnBanner.classList.remove('is-switching');
    // Force reflow to replay turn switch pulse animation
    void this.el.turnBanner.offsetWidth;
    this.el.turnBanner.classList.add('is-switching');
  }

  _finishRound(loser) {
    const winners = this.config.players.filter((p) => p !== loser);
    winners.forEach((w) => {
      w.wins = (w.wins || 0) + 1;
    });

    const winnerNames = winners.map((w) => w.name).join('、');
    this.el.gameOverBadge.textContent = '陷阱觸發！';
    this.el.gameOverTitle.textContent = `${loser.name} 讓小狗掉下去了！`;
    this.el.gameOverSub.textContent =
      winners.length === 1
        ? `本局勝出者：${winnerNames}`
        : `本局倖存勝出：${winnerNames}`;

    const standingLeft = [...this.board.values()].filter((c) => c.standing).length;
    this.el.gameOverStats.innerHTML = `
      <div class="stat-pill"><span>總回合數</span><strong>第 ${this.turnCount} 輪</strong></div>
      <div class="stat-pill"><span>累計掉落</span><strong>${37 - standingLeft} / 37 塊</strong></div>
    `;

    this._updateUI();
    this._openModal(this.el.gameOverModal);
  }

  _formatQuotaText(quota) {
    if (!quota || quota.length === 0) return '完成';
    return quota
      .map((c) => (c === 'pink' ? '粉紅 ×1' : c === 'white' ? '白色 ×1' : '任選 ×1'))
      .join(' + ');
  }

  _syncRenderer() {
    const stabilityInfo = analyzeBoardStability(this.board);
    const validKeys = this.phase === 'knock' && this.currentPlayer.type === 'human'
      ? this._computeCurrentValidKeys()
      : [];

    this.renderer.setBoardState({
      board: this.board,
      validKeys,
      stabilityInfo,
      wobbleEnabled: this.wobbleEnabled,
      interactive: this.phase === 'knock' && this.currentPlayer.type === 'human',
    });

    return stabilityInfo;
  }

  _updateUI() {
    const stabilityInfo = this._syncRenderer();
    const player = this.currentPlayer;

    // Mode toggle visibility
    const isFree = this.config.mode === 'free';
    this.el.spinnerCard.hidden = isFree;
    this.el.freeModeBadge.hidden = !isFree;

    // Quick preset pill sync
    const isQuick2P =
      this.config.players.length === 2 &&
      this.config.players[0].type === 'human' &&
      this.config.players[1].type === 'human';
    const isQuickAI =
      this.config.players.length === 2 &&
      this.config.players[0].type === 'human' &&
      this.config.players[1].type === 'ai';

    this.el.btnQuick2P.classList.toggle('is-active', isQuick2P);
    this.el.btnQuick2P.setAttribute('aria-pressed', String(isQuick2P));
    this.el.btnQuickAI.classList.toggle('is-active', isQuickAI);
    this.el.btnQuickAI.setAttribute('aria-pressed', String(isQuickAI));

    // Turn banner dynamic color accent for instant Pass & Play turn clarity
    this.el.turnBanner.style.setProperty('--active-player-color', player.color);
    this.el.turnBanner.style.setProperty('--active-player-glow', `${player.color}44`);
    this.el.turnPlayerDot.style.backgroundColor = player.color;
    this.el.turnTitle.textContent = `${player.name} 的回合${player.type === 'ai' ? '（AI 思考中）' : ''}`;

    if (this.phase === 'spin') {
      this.el.turnHint.textContent = player.type === 'human'
        ? '點擊右側轉盤（或按空白鍵）決定要敲哪種冰塊'
        : '電腦正在轉動轉盤...';
    } else if (this.phase === 'spinning') {
      this.el.turnHint.textContent = '轉盤旋轉中，準備迎接命運...';
    } else if (this.phase === 'knock') {
      const label = this.activeFallback ? '任選 1 塊冰塊' : this._formatQuotaText(this.remainingQuota);
      this.el.turnHint.textContent = player.type === 'human'
        ? `請點擊盤面敲擊：${label}`
        : `電腦正在瞄準冰塊（${label}）...`;
    } else if (this.phase === 'gameover') {
      this.el.turnHint.textContent = '小狗掉進陷阱裡了！';
    } else {
      this.el.turnHint.textContent = '敲擊結算中...';
    }

    // Spin button state
    const canSpin = this.phase === 'spin' && player.type === 'human';
    this.el.spinBtn.disabled = !canSpin;
    this.el.spinBtn.textContent = this.phase === 'spinning' ? '轉動中...' : '轉動轉盤！';
    this.el.spinnerCanvas.classList.toggle('is-ready', canSpin);

    // Remaining quota chips
    if (this.phase === 'knock' && this.remainingQuota.length > 0) {
      this.el.quotaChips.innerHTML = this.remainingQuota
        .map((c) => {
          const eff = this.activeFallback ? 'any' : c;
          const cls = eff === 'pink' ? 'chip-pink' : eff === 'white' ? 'chip-white' : 'chip-any';
          const text = eff === 'pink' ? '敲粉紅 ×1' : eff === 'white' ? '敲白色 ×1' : '任選 ×1';
          return `<span class="quota-chip ${cls}">${text}</span>`;
        })
        .join('');
    } else {
      this.el.quotaChips.innerHTML = '';
    }

    // Stability gauge
    const pct = stabilityInfo.stability;
    this.el.stabilityValue.textContent = `${pct}%`;
    this.el.stabilityFill.style.width = `${pct}%`;
    this.el.stabilityFill.dataset.status = stabilityInfo.status;

    const statusLabels = {
      safe: '結構穩固',
      warning: '開始鬆動',
      danger: '隨時崩塌！',
      collapsed: '已崩塌',
    };
    this.el.stabilityTag.textContent = statusLabels[stabilityInfo.status] || '結構穩固';
    this.el.stabilityTag.dataset.status = stabilityInfo.status;

    // Remaining pink & white non-center block counts
    let pinkLeft = 0;
    let whiteLeft = 0;
    for (const c of this.board.values()) {
      if (c.standing && !c.isCenter) {
        if (c.color === 'pink') pinkLeft++;
        else whiteLeft++;
      }
    }
    this.el.pinkCount.textContent = String(pinkLeft);
    this.el.whiteCount.textContent = String(whiteLeft);

    // Player roster
    this.el.playerList.innerHTML = this.config.players
      .map((p, idx) => {
        const active = idx === this.turnIndex && this.phase !== 'gameover';
        const role = p.type === 'ai' ? (p.aiLevel === 'smart' ? 'AI 聰明' : 'AI 輕鬆') : '玩家';
        return `
          <div class="player-row ${active ? 'is-active' : ''}">
            <span class="player-avatar" style="background:${p.color}">${idx + 1}</span>
            <div class="player-meta">
              <div class="player-name">${this._escapeHtml(p.name)}</div>
              <div class="player-role">${role}</div>
            </div>
            <div class="player-wins" title="累計勝場">${p.wins || 0} 勝</div>
          </div>
        `;
      })
      .join('');

    // Recent log feed
    this.el.moveLog.innerHTML = this.logs
      .slice(0, 5)
      .map((entry) => `<li>${this._escapeHtml(entry)}</li>`)
      .join('');
  }

  _addLog(text) {
    this.logs.unshift(text);
    if (this.logs.length > 20) this.logs.pop();
  }

  showToast(message) {
    clearTimeout(this._toastTimer);
    this.el.toast.textContent = message;
    this.el.toast.classList.add('is-visible');
    this._toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('is-visible');
    }, 2400);
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Setup Modal Logic ---
  _openSetupModal() {
    this._draftMode = this.config.mode;
    this._draftPlayerCount = this.config.players.length;
    this._draftPlayers = [0, 1, 2, 3].map((i) => {
      const existing = this.config.players[i];
      if (existing) return { ...existing };
      return {
        name: i === 0 ? '玩家 1' : `玩家 ${i + 1}`,
        type: i === 0 ? 'human' : 'human',
        aiLevel: 'smart',
        color: PLAYER_COLORS[i],
        wins: 0,
      };
    });

    this.el.modeRadios.forEach((radio) => {
      radio.checked = radio.value === this._draftMode;
    });

    this._renderSetupDraft();
    this._openModal(this.el.setupModal);
  }

  _renderSetupDraft() {
    this.el.playerCountBtns.forEach((btn) => {
      btn.classList.toggle('is-selected', Number(btn.dataset.count) === this._draftPlayerCount);
    });

    const rows = [];
    for (let i = 0; i < this._draftPlayerCount; i++) {
      const p = this._draftPlayers[i];
      const roleVal = p.type === 'human' ? 'human' : `ai-${p.aiLevel}`;
      rows.push(`
        <div class="setup-player-row" data-idx="${i}">
          <span class="player-avatar" style="background:${PLAYER_COLORS[i]}">${i + 1}</span>
          <input
            type="text"
            class="setup-name-input"
            maxlength="12"
            value="${this._escapeHtml(p.name)}"
            aria-label="玩家 ${i + 1} 名稱"
          />
          <select class="setup-role-select" aria-label="玩家 ${i + 1} 類型">
            <option value="human" ${roleVal === 'human' ? 'selected' : ''}>真人玩家</option>
            <option value="ai-smart" ${roleVal === 'ai-smart' ? 'selected' : ''}>電腦 AI（聰明）</option>
            <option value="ai-casual" ${roleVal === 'ai-casual' ? 'selected' : ''}>電腦 AI（輕鬆）</option>
          </select>
        </div>
      `);
    }

    this.el.playerSlots.innerHTML = rows.join('');

    this.el.playerSlots.querySelectorAll('.setup-player-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      const nameInput = row.querySelector('.setup-name-input');
      const roleSelect = row.querySelector('.setup-role-select');

      nameInput.addEventListener('input', () => {
        this._draftPlayers[idx].name = nameInput.value;
      });

      roleSelect.addEventListener('change', () => {
        const val = roleSelect.value;
        if (val === 'human') {
          this._draftPlayers[idx].type = 'human';
        } else {
          this._draftPlayers[idx].type = 'ai';
          this._draftPlayers[idx].aiLevel = val === 'ai-casual' ? 'casual' : 'smart';
        }
      });
    });
  }

  _applySetupAndStart() {
    const selectedMode = [...this.el.modeRadios].find((r) => r.checked)?.value || 'spinner';
    const nextPlayers = [];
    for (let i = 0; i < this._draftPlayerCount; i++) {
      const p = this._draftPlayers[i];
      const trimmed = (p.name || '').trim() || `玩家 ${i + 1}`;
      nextPlayers.push({
        name: trimmed,
        type: p.type,
        aiLevel: p.aiLevel || 'smart',
        color: PLAYER_COLORS[i],
        wins: 0,
      });
    }

    this.config = {
      mode: selectedMode,
      players: nextPlayers,
    };

    this.starterIndex = 0;
    this._closeModal(this.el.setupModal);
    this.startNewRound({ rotateStarter: false });
    this.showToast(`已套用設定：${nextPlayers.length} 人${selectedMode === 'spinner' ? '經典轉盤' : '自由策略'}模式`);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__miniTrapGame = new MiniTrapGame();
});
