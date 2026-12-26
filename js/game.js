/**
 * Tabletop Party Toybox — Unified 9-Game Hub Controller
 * Coordinates 9 tabletop party games with shared 2-4 player roster, AI opponents,
 * fair first-turn rotation, synthesized toy audio, and accessible modals.
 */

import { ToyAudio } from './audio.js';
import { createMiniTrapController } from './games/mini-trap-game.js';
import {
  createJengaController,
  createNoahsArkController,
  createAppleTreeController,
  createRhinoHeroController,
} from './games/balance-games.js';
import {
  createPirateController,
  createCrocDentistController,
  createSpillBeansController,
} from './games/trigger-games.js';
import { createIcecoolController } from './games/icecool-game.js';

const GAME_FACTORIES = [
  createMiniTrapController,
  createJengaController,
  createNoahsArkController,
  createAppleTreeController,
  createRhinoHeroController,
  createPirateController,
  createCrocDentistController,
  createSpillBeansController,
  createIcecoolController,
];

const CATEGORIES = [
  { id: 'all', label: '全部 9 款' },
  { id: 'balance', label: '1. 抽積木／物理平衡' },
  { id: 'trigger', label: '2. 輪流觸發機關' },
  { id: 'flick', label: '3. 企鵝主題／手指彈射' },
];

const DEFAULT_CONFIG = {
  players: [
    { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
    { name: '玩家 2', type: 'human', aiLevel: 'smart', colorIdx: 1, wins: 0 },
  ],
};

class PartyToyboxHub {
  constructor() {
    this.audio = new ToyAudio();
    this.config = structuredClone(DEFAULT_CONFIG);
    this.wobbleEnabled = true;

    this.games = GAME_FACTORIES.map((fn) => fn());
    this.activeCategory = 'all';
    this.activeGame = null;

    this.starterIndex = 0;
    this.turnIndex = 0;
    this.turnCount = 1;
    this.phase = 'active'; // 'active' | 'busy' | 'gameover'
    this.logs = [];
    this.roundToken = 0;
    this._lastFocusBeforeModal = null;

    this._cacheElements();
    this._bindUI();
    this._renderCategoryTabs();

    const hashId = window.location.hash.replace(/^#/, '');
    const initialGame = this.games.find((g) => g.id === hashId) || this.games[0];
    this.selectGame(initialGame.id, { updateHash: false });
  }

  _cacheElements() {
    this.el = {
      brandTitle: document.getElementById('brandTitle'),
      brandPill: document.getElementById('brandPill'),
      categoryTabs: document.getElementById('categoryTabs'),
      gamePicker: document.getElementById('gamePicker'),

      boardCanvas: document.getElementById('boardCanvas'),
      turnBanner: document.getElementById('turnBanner'),
      turnPlayerDot: document.getElementById('turnPlayerDot'),
      turnTitle: document.getElementById('turnTitle'),
      turnHint: document.getElementById('turnHint'),
      turnActionPill: document.getElementById('turnActionPill'),
      btnShowResult: document.getElementById('btnShowResult'),
      stabilityLabel: document.getElementById('stabilityLabel'),
      stabilityValue: document.getElementById('stabilityValue'),
      stabilityFill: document.getElementById('stabilityFill'),
      stabilityTag: document.getElementById('stabilityTag'),
      counterStrip: document.getElementById('counterStrip'),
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
      rulesTitle: document.getElementById('rulesTitle'),
      rulesList: document.getElementById('rulesList'),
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

  _bindUI() {
    this.el.btnQuick2P.addEventListener('click', () => this._applyQuickPreset('2p'));
    this.el.btnQuickAI.addEventListener('click', () => this._applyQuickPreset('ai'));

    this.el.btnRestart.addEventListener('click', () => {
      this.startNewRound({ rotateStarter: false });
      this.showToast(`已重新開始「${this.activeGame.name}」！`);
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
      if (this.activeGame) this.activeGame.setWobble(this.wobbleEnabled);
    });

    // Rules modal
    this.el.btnRules.addEventListener('click', () => {
      this._renderRulesModal();
      this._openModal(this.el.rulesModal);
    });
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

    // Game over modal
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

    const allModals = [this.el.setupModal, this.el.rulesModal, this.el.gameOverModal];
    allModals.forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this._closeModal(modal);
      });
    });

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

    window.addEventListener('hashchange', () => {
      const id = window.location.hash.replace(/^#/, '');
      if (id && this.activeGame?.id !== id && this.games.some((g) => g.id === id)) {
        this.selectGame(id, { updateHash: false });
      }
    });
  }

  get currentPlayer() {
    return this.config.players[this.turnIndex];
  }

  _renderCategoryTabs() {
    this.el.categoryTabs.innerHTML = CATEGORIES.map((cat) => {
      const active = cat.id === this.activeCategory;
      return `<button class="cat-tab ${active ? 'is-active' : ''}" type="button" data-cat="${cat.id}" aria-pressed="${active}">${this._escapeHtml(cat.label)}</button>`;
    }).join('');

    this.el.categoryTabs.querySelectorAll('.cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeCategory = btn.dataset.cat;
        this._renderCategoryTabs();
        this._renderGamePicker();
      });
    });
  }

  _renderGamePicker() {
    const filtered = this.activeCategory === 'all'
      ? this.games
      : this.games.filter((g) => g.category === this.activeCategory);

    this.el.gamePicker.innerHTML = filtered
      .map((g) => {
        const active = this.activeGame?.id === g.id;
        return `
          <button
            class="game-chip ${active ? 'is-active' : ''}"
            type="button"
            data-game="${g.id}"
            aria-pressed="${active}"
          >
            <span class="game-chip-name">${this._escapeHtml(g.name)}</span>
            <span class="game-chip-sub">${this._escapeHtml(g.englishName)}</span>
          </button>
        `;
      })
      .join('');

    this.el.gamePicker.querySelectorAll('.game-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectGame(btn.dataset.game);
      });
    });
  }

  selectGame(gameId, { updateHash = true } = {}) {
    const nextGame = this.games.find((g) => g.id === gameId);
    if (!nextGame) return;

    this.roundToken++;
    if (this.activeGame) {
      this.activeGame.unmount();
    }

    this.activeGame = nextGame;
    this.el.brandTitle.textContent = nextGame.name;
    this.el.brandPill.textContent = `${nextGame.categoryLabel} · 2–4 PLAYERS`;
    this.el.turnActionPill.textContent = nextGame.badgeText;
    document.title = `${nextGame.name} (${nextGame.englishName}) — 派對桌遊網頁版`;

    if (updateHash && window.location.hash !== `#${nextGame.id}`) {
      history.replaceState(null, '', `#${nextGame.id}`);
    }

    this._renderGamePicker();

    // Mount active game onto the shared high-DPI canvas
    this.activeGame.mount(this.el.boardCanvas, {
      audio: this.audio,
      getCurrentPlayer: () => this.currentPlayer,
      getPlayers: () => this.config.players,
      onBusy: (flag) => {
        if (this.phase === 'gameover') return;
        this.phase = flag ? 'busy' : 'active';
        this._updateUI();
      },
      onTelemetry: (data) => this._renderTelemetry(data),
      onLog: (msg) => {
        this._addLog(msg);
        this._renderLogs();
      },
      onToast: (msg) => this.showToast(msg),
      onTurnComplete: () => this._advanceTurn(),
      onRoundEnd: (payload) => this._handleRoundEnd(payload),
    });

    this.starterIndex = 0;
    this.startNewRound({ rotateStarter: false });
  }

  startNewRound({ rotateStarter = false } = {}) {
    if (!this.activeGame) return;
    this.roundToken++;

    if (rotateStarter && this.config.players.length > 1) {
      this.starterIndex = (this.starterIndex + 1) % this.config.players.length;
    } else if (this.starterIndex >= this.config.players.length) {
      this.starterIndex = 0;
    }

    this.turnIndex = this.starterIndex;
    this.turnCount = 1;
    this.phase = 'active';
    this.logs = [];
    this._closeModal(this.el.gameOverModal);

    this.activeGame.startRound({
      players: this.config.players,
      currentPlayerIdx: this.turnIndex,
      wobbleEnabled: this.wobbleEnabled,
    });

    this._addLog(`【${this.activeGame.name}】新局開始！由 ${this.currentPlayer.name} 先攻。`);
    this._beginTurn();
  }

  _beginTurn() {
    const token = this.roundToken;
    this.phase = 'active';
    this.activeGame.setTurn({
      player: this.currentPlayer,
      playerIdx: this.turnIndex,
      players: this.config.players,
    });
    this._updateUI();

    if (this.currentPlayer.type === 'ai') {
      setTimeout(() => {
        if (token !== this.roundToken || this.phase !== 'active') return;
        this.activeGame.triggerAIMove(this.currentPlayer);
      }, 620);
    }
  }

  _advanceTurn() {
    if (this.phase === 'gameover') return;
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

  _handleRoundEnd({ loser = null, winner = null, winners: winnersArg = null, customTitle = null, customSub = null, summary = '', delayMs = 760 }) {
    const token = this.roundToken;
    this.phase = 'gameover';
    let winners = [];

    if (Array.isArray(winnersArg) && winnersArg.length > 0) {
      winners = winnersArg;
    } else if (winner) {
      winners = [winner];
    } else if (loser) {
      winners = this.config.players.filter((p) => p !== loser);
    }

    winners.forEach((w) => {
      w.wins = (w.wins || 0) + 1;
    });

    const winnerNames = winners.map((w) => w.name).join('、');
    this.el.gameOverBadge.textContent = `${this.activeGame.name} · 結算`;
    this.el.gameOverTitle.textContent = customTitle || `${loser?.name || '玩家'} 觸發失敗！`;
    this.el.gameOverSub.textContent =
      customSub ||
      (winners.length === 1 ? `本局勝出者：${winnerNames}` : `本局倖存勝出：${winnerNames}`);

    this.el.gameOverStats.innerHTML = `
      <div class="stat-pill"><span>總回合數</span><strong>第 ${this.turnCount} 輪</strong></div>
      <div class="stat-pill"><span>本局紀錄</span><strong>${this._escapeHtml(summary || '對局結束')}</strong></div>
    `;

    this._updateUI();
    if (delayMs > 0) {
      setTimeout(() => {
        if (token !== this.roundToken || this.phase !== 'gameover') return;
        this._openModal(this.el.gameOverModal);
      }, delayMs);
    } else {
      this._openModal(this.el.gameOverModal);
    }
  }

  _renderTelemetry({ stability = 100, status = 'safe', tagOverride = null, label = '結構穩定度', counters = [] }) {
    this.el.stabilityLabel.textContent = label;
    this.el.stabilityValue.textContent = `${stability}%`;
    this.el.stabilityFill.style.width = `${stability}%`;
    this.el.stabilityFill.dataset.status = status;

    let tagText = tagOverride;
    if (!tagText) {
      if (status === 'collapsed') tagText = '已觸發／崩塌';
      else if (status === 'danger') tagText = '高度危險！';
      else if (status === 'warning') tagText = '開始緊張';
      else tagText = '狀態穩定';
    }
    this.el.stabilityTag.textContent = tagText;
    this.el.stabilityTag.dataset.status = status;

    this.el.counterStrip.innerHTML = counters
      .map(
        (c) => `
          <div class="counter-chip">
            <span class="hex-swatch swatch-${this._escapeHtml(c.swatch || 'pink')}"></span>
            <span>${this._escapeHtml(c.label)}</span>
            <strong>${this._escapeHtml(c.value)}</strong>
          </div>
        `
      )
      .join('');
  }

  _updateUI() {
    const player = this.currentPlayer;
    const isGameOver = this.phase === 'gameover';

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

    const pIdx = String(player.colorIdx ?? this.turnIndex % 4);
    this.el.turnBanner.dataset.player = pIdx;
    this.el.turnPlayerDot.dataset.player = pIdx;
    this.el.turnTitle.textContent = `${player.name} 的回合${player.type === 'ai' ? '（AI 思考中）' : ''}`;

    this.el.turnActionPill.hidden = isGameOver;
    this.el.btnShowResult.hidden = !isGameOver;

    if (isGameOver) {
      this.el.turnHint.textContent = '本局已結束！可檢視盤面或點擊右側再戰';
    } else if (this.phase === 'busy') {
      this.el.turnHint.textContent = '動作結算中...';
    } else if (player.type === 'ai') {
      this.el.turnHint.textContent = '電腦正在判斷最佳落點...';
    } else {
      this.el.turnHint.textContent = this.activeGame.turnHintHuman;
    }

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

    this._renderLogs();
  }

  _renderLogs() {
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

  _openModal(modal) {
    this._lastFocusBeforeModal = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    modal.hidden = false;
    const focusTarget = modal.querySelector('[data-autofocus], button, input, select');
    if (focusTarget instanceof HTMLElement) focusTarget.focus();
  }

  _closeModal(modal) {
    if (modal.hidden) return;
    modal.hidden = true;
    if (this._lastFocusBeforeModal && document.contains(this._lastFocusBeforeModal)) {
      this._lastFocusBeforeModal.focus();
    }
    this._lastFocusBeforeModal = null;
  }

  _renderRulesModal() {
    if (!this.activeGame) return;
    this.el.rulesTitle.textContent = `${this.activeGame.name}（${this.activeGame.englishName}）規則`;
    this.el.rulesList.innerHTML = this.activeGame.rules
      .map((rule) => `<li>${this._escapeHtml(rule)}</li>`)
      .join('');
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

    this.config = { players: nextPlayers };
    this.starterIndex = 0;
    this._closeModal(this.el.setupModal);
    this.startNewRound({ rotateStarter: false });
    this.showToast(`已套用設定：${nextPlayers.length} 人對戰`);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__partyToybox = new PartyToyboxHub();
});
