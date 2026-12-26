/**
 * Mini Trap Game — Main Game Controller & UI Orchestrator
 * Classic pure rule: players take turns knocking any 1 outer/inner block until the puppy falls.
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
import { BoardRenderer } from './renderer.js';

const DEFAULT_CONFIG = {
  players: [
    { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
    { name: '玩家 2', type: 'human', aiLevel: 'smart', colorIdx: 1, wins: 0 },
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
    this.phase = 'knock'; // 'knock' | 'animating' | 'gameover'
    this.logs = [];
    this.roundToken = 0;
    this._lastFocusBeforeModal = null;

    this._cacheElements();
    this._initComponents();
    this._bindUI();
    this.startNewRound();
  }

  _cacheElements() {
    this.el = {
      boardCanvas: document.getElementById('boardCanvas'),
      turnBanner: document.getElementById('turnBanner'),
      turnPlayerDot: document.getElementById('turnPlayerDot'),
      turnTitle: document.getElementById('turnTitle'),
      turnHint: document.getElementById('turnHint'),
      turnActionPill: document.getElementById('turnActionPill'),
      btnShowResult: document.getElementById('btnShowResult'),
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
      playerCountBtns: document.querySelectorAll('.count-btn'),
      playerSlots: document.getElementById('playerSlots'),
      btnStartMatch: document.getElementById('btnStartMatch'),

      // Rules modal
      rulesModal: document.getElementById('rulesModal'),
      rulesClose: document.getElementById('rulesClose'),
      rulesOk: document.getElementById('rulesOk'),

      // Game over modal
      gameOverModal: document.getElementById('gameOverModal'),
      gameOverClose: document.getElementById('gameOverClose'),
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
  }

  _bindUI() {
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
        this._draftPlayerCount = Number(btn.dataset.count);
        this._renderSetupDraft();
      });
    });

    this.el.btnStartMatch.addEventListener('click', () => this._applySetupAndStart());

    // Game over modal (dismissible so players can inspect the fallen board & move log)
    this.el.gameOverClose.addEventListener('click', () => this._closeModal(this.el.gameOverModal));
    this.el.btnShowResult.addEventListener('click', () => this._openModal(this.el.gameOverModal));
    this.el.btnRematch.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      this.startNewRound({ rotateStarter: true });
    });
    this.el.btnChangeSetup.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      this._openSetupModal();
    });

    // Backdrop click to close any open modal
    const allModals = [this.el.setupModal, this.el.rulesModal, this.el.gameOverModal];
    allModals.forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this._closeModal(modal);
      });
    });

    // Keyboard Escape closes the currently open modal
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      for (const modal of allModals) {
        if (!modal.hidden) {
          e.preventDefault();
          this._closeModal(modal);
          break;
        }
      }
    });
  }

  get currentPlayer() {
    return this.config.players[this.turnIndex];
  }

  _openModal(modal) {
    this._lastFocusBeforeModal = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    modal.hidden = false;
    const focusTarget = modal.querySelector('[data-autofocus], button, input, select');
    if (focusTarget instanceof HTMLElement) {
      focusTarget.focus();
    }
  }

  _closeModal(modal) {
    if (modal.hidden) return;
    modal.hidden = true;
    if (this._lastFocusBeforeModal && document.contains(this._lastFocusBeforeModal)) {
      this._lastFocusBeforeModal.focus();
    }
    this._lastFocusBeforeModal = null;
  }

  _applyQuickPreset(preset) {
    if (preset === '2p') {
      this.config = {
        players: [
          { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
          { name: '玩家 2', type: 'human', aiLevel: 'smart', colorIdx: 1, wins: 0 },
        ],
      };
      this.starterIndex = 0;
      this.startNewRound({ rotateStarter: false });
      this.showToast('已切換為「雙人同機對決」！');
    } else {
      this.config = {
        players: [
          { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
          { name: '小狗電腦', type: 'ai', aiLevel: 'smart', colorIdx: 1, wins: 0 },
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
    this.logs = [];

    this.renderer.resetVisuals();
    this._closeModal(this.el.gameOverModal);

    this._addLog(`新局開始！由 ${this.currentPlayer.name} 先攻，小心別讓小狗掉下去。`);
    this._beginTurn();
  }

  _beginTurn() {
    const token = this.roundToken;
    this.phase = 'knock';
    this._updateUI();

    if (this.currentPlayer.type === 'ai') {
      this._scheduleAIKnock(token);
    }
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

    const keys = getValidMoves(this.board);
    if (!keys.includes(key)) return;

    this._executeKnock(key);
  }

  _scheduleAIKnock(token) {
    setTimeout(() => {
      if (token !== this.roundToken || this.phase !== 'knock') return;
      const pick = chooseAIMove(this.board, this.currentPlayer.aiLevel);
      if (pick) {
        this._executeKnock(pick);
      }
    }, 620);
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

      this.renderer.spawnFallingWaves(result.waves, boardBefore);

      const cascadeCount = result.allFallen.length - 1;
      for (let i = 0; i < Math.min(cascadeCount, 8); i++) {
        this.audio.playBlockClatter(0.09 + i * 0.055, i % 4);
      }

      const colorName = cell.color === 'pink' ? '粉紅' : '白色';

      if (result.puppyFell) {
        const centerWaveIdx = Math.max(0, result.waves.findIndex((w) => w.includes(hexKey(0, 0))));
        this.audio.playPuppyFall(centerWaveIdx * 0.105);
        this._addLog(`${player.name} 敲掉了${colorName}冰塊，小狗失去支撐掉入陷阱！`);
        this.phase = 'gameover';
        this._updateUI();

        const modalDelay = 1080 + centerWaveIdx * 110;
        setTimeout(() => {
          if (token !== this.roundToken) return;
          this._finishRound(player);
        }, modalDelay);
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
        this._advanceTurn();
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

  _syncRenderer() {
    const stabilityInfo = analyzeBoardStability(this.board);
    const validKeys =
      this.phase === 'knock' && this.currentPlayer.type === 'human'
        ? getValidMoves(this.board)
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

    // Turn banner accent driven cleanly by data-player attribute (no inline style attributes)
    const pIdx = String(player.colorIdx ?? this.turnIndex % 4);
    this.el.turnBanner.dataset.player = pIdx;
    this.el.turnPlayerDot.dataset.player = pIdx;
    this.el.turnTitle.textContent = `${player.name} 的回合${player.type === 'ai' ? '（AI 思考中）' : ''}`;

    const isGameOver = this.phase === 'gameover';
    this.el.turnActionPill.hidden = isGameOver;
    this.el.btnShowResult.hidden = !isGameOver;

    if (this.phase === 'knock') {
      this.el.turnHint.textContent =
        player.type === 'human'
          ? '點擊盤面上任意 1 塊粉紅或白色冰塊敲落'
          : '電腦正在挑選要敲掉的冰塊...';
    } else if (isGameOver) {
      this.el.turnHint.textContent = '小狗掉進陷阱裡了！可檢視盤面或點擊右側再戰';
    } else {
      this.el.turnHint.textContent = '敲擊結算中...';
    }

    // Stability gauge
    const pct = stabilityInfo.stability;
    this.el.stabilityValue.textContent = `${pct}%`;
    this.el.stabilityFill.style.width = `${pct}%`;
    this.el.stabilityFill.dataset.status = stabilityInfo.status;

    let tagText = '結構穩固';
    if (stabilityInfo.status === 'collapsed') tagText = '已崩塌';
    else if (stabilityInfo.safeMoveCount === 0) tagText = '絕境必倒！';
    else if (stabilityInfo.status === 'danger') tagText = '隨時崩塌！';
    else if (stabilityInfo.status === 'warning') tagText = '開始鬆動';

    this.el.stabilityTag.textContent = tagText;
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

    // Player roster (uses semantic avatar-c0..c3 classes instead of inline style)
    this.el.playerList.innerHTML = this.config.players
      .map((p, idx) => {
        const active = idx === this.turnIndex && !isGameOver;
        const role = p.type === 'ai' ? (p.aiLevel === 'smart' ? 'AI 聰明' : 'AI 輕鬆') : '玩家';
        const cIdx = p.colorIdx ?? idx % 4;
        return `
          <div class="player-row ${active ? 'is-active' : ''}">
            <span class="player-avatar avatar-c${cIdx}">${idx + 1}</span>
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
      .slice(0, 7)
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
    this._draftPlayerCount = this.config.players.length;
    this._draftPlayers = [0, 1, 2, 3].map((i) => {
      const existing = this.config.players[i];
      if (existing) return { ...existing, colorIdx: i };
      return {
        name: `玩家 ${i + 1}`,
        type: 'human',
        aiLevel: 'smart',
        colorIdx: i,
        wins: 0,
      };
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
          <span class="player-avatar avatar-c${i}">${i + 1}</span>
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
    const nextPlayers = [];
    for (let i = 0; i < this._draftPlayerCount; i++) {
      const p = this._draftPlayers[i];
      const trimmed = (p.name || '').trim() || `玩家 ${i + 1}`;
      nextPlayers.push({
        name: trimmed,
        type: p.type,
        aiLevel: p.aiLevel || 'smart',
        colorIdx: i,
        wins: 0,
      });
    }

    this.config = {
      players: nextPlayers,
    };

    this.starterIndex = 0;
    this._closeModal(this.el.setupModal);
    this.startNewRound({ rotateStarter: false });
    this.showToast(`已套用設定：${nextPlayers.length} 人對戰`);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__miniTrapGame = new MiniTrapGame();
});
