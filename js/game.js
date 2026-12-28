/**
 * Tabletop Party Toybox — Unified 9-Game Hub Controller
 * Features:
 * - 9 modular games across 3 categories
 * - Local persistence (players, wins, preferences, per-game rule modes) with one-click clear
 * - Party Cup (3-round / 5-round multi-game tournament)
 * - Per-game Classic / Advanced rule mode toggle
 * - Tabletop Flip mode for face-to-face 2-player phone play
 * - Turn order modifiers (reverse, skip, extra turn) for Rhino Hero special cards
 * - Offline PWA Service Worker registration
 */

import { ToyAudio } from './audio.js';
import {
  loadPersistedState,
  savePersistedState,
  clearPersistedState,
  createDefaultPersistedState,
} from './storage.js';
import {
  createPartyCup,
  getCurrentCupGameId,
  recordCupRoundResult,
} from './party-cup.js';
import { GAME_FACTORIES, GAME_CATEGORIES } from './games/registry.js';

class PartyToyboxHub {
  constructor() {
    this.audio = new ToyAudio();
    const persisted = loadPersistedState();

    this.config = { players: persisted.players };
    this.audio.setEnabled(persisted.soundEnabled);
    this.wobbleEnabled = persisted.wobbleEnabled;
    this.tabletopFlip = persisted.tabletopFlip;
    this.ruleModes = persisted.ruleModes || {};

    this.games = GAME_FACTORIES.map((fn) => fn());
    this.activeCategory = 'all';
    this.activeGame = null;
    this.partyCup = null;

    this.starterIndex = 0;
    this.turnIndex = 0;
    this.turnDir = 1; // +1 forward, -1 reversed
    this.turnCount = 1;
    this.phase = 'active'; // 'active' | 'busy' | 'gameover'
    this.logs = [];
    this.roundToken = 0;
    this.turnToken = 0;
    this._lastFocusBeforeModal = null;

    this._cacheElements();
    this._syncToggleLabels();
    this._bindUI();
    this._renderCategoryTabs();

    const hashId = window.location.hash.replace(/^#/, '');
    const initialGame =
      this.games.find((g) => g.id === hashId) ||
      this.games.find((g) => g.id === persisted.activeGameId) ||
      this.games[0];
    this.selectGame(initialGame.id, { updateHash: false });
    this._registerServiceWorker();
  }

  _registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  _persist() {
    savePersistedState({
      players: this.config.players,
      soundEnabled: this.audio.enabled,
      wobbleEnabled: this.wobbleEnabled,
      tabletopFlip: this.tabletopFlip,
      activeGameId: this.activeGame?.id || 'mini-trap',
      ruleModes: this.ruleModes,
    });
  }

  _cacheElements() {
    this.el = {
      brandTitle: document.getElementById('brandTitle'),
      brandPill: document.getElementById('brandPill'),
      categoryTabs: document.getElementById('categoryTabs'),
      gamePicker: document.getElementById('gamePicker'),

      cupBanner: document.getElementById('cupBanner'),
      cupProgressText: document.getElementById('cupProgressText'),
      cupScoresStrip: document.getElementById('cupScoresStrip'),
      btnExitCup: document.getElementById('btnExitCup'),

      boardCanvas: document.getElementById('boardCanvas'),
      turnBanner: document.getElementById('turnBanner'),
      turnPlayerDot: document.getElementById('turnPlayerDot'),
      turnTitle: document.getElementById('turnTitle'),
      turnHint: document.getElementById('turnHint'),
      turnActionPill: document.getElementById('turnActionPill'),
      btnRuleMode: document.getElementById('btnRuleMode'),
      btnShowResult: document.getElementById('btnShowResult'),
      stabilityLabel: document.getElementById('stabilityLabel'),
      stabilityValue: document.getElementById('stabilityValue'),
      stabilityFill: document.getElementById('stabilityFill'),
      stabilityTag: document.getElementById('stabilityTag'),
      counterStrip: document.getElementById('counterStrip'),
      playerList: document.getElementById('playerList'),
      btnResetWins: document.getElementById('btnResetWins'),
      moveLog: document.getElementById('moveLog'),
      toast: document.getElementById('toast'),

      // Header buttons
      btnQuick2P: document.getElementById('btnQuick2P'),
      btnQuickAI: document.getElementById('btnQuickAI'),
      btnPartyCup: document.getElementById('btnPartyCup'),
      btnSetup: document.getElementById('btnSetup'),
      btnRestart: document.getElementById('btnRestart'),
      btnFlip: document.getElementById('btnFlip'),
      btnWobble: document.getElementById('btnWobble'),
      btnSound: document.getElementById('btnSound'),
      btnRules: document.getElementById('btnRules'),

      // Party Cup modal
      cupModal: document.getElementById('cupModal'),
      cupClose: document.getElementById('cupClose'),
      btnStartCup3: document.getElementById('btnStartCup3'),
      btnStartCup5: document.getElementById('btnStartCup5'),

      // Setup modal
      setupModal: document.getElementById('setupModal'),
      setupClose: document.getElementById('setupClose'),
      playerCountBtns: document.querySelectorAll('.count-btn'),
      playerSlots: document.getElementById('playerSlots'),
      btnClearStorage: document.getElementById('btnClearStorage'),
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

  _syncToggleLabels() {
    this.el.btnSound.setAttribute('aria-pressed', String(this.audio.enabled));
    this.el.btnSound.textContent = this.audio.enabled ? '音效：開' : '音效：關';

    this.el.btnWobble.setAttribute('aria-pressed', String(this.wobbleEnabled));
    this.el.btnWobble.textContent = this.wobbleEnabled ? '晃動警示：開' : '晃動警示：關';

    this.el.btnFlip.setAttribute('aria-pressed', String(this.tabletopFlip));
    this.el.btnFlip.textContent = this.tabletopFlip ? '面對面翻轉：開' : '面對面翻轉：關';
  }

  _bindUI() {
    this.el.btnQuick2P.addEventListener('click', () => this._applyQuickPreset('2p'));
    this.el.btnQuickAI.addEventListener('click', () => this._applyQuickPreset('ai'));

    this.el.btnPartyCup.addEventListener('click', () => this._openModal(this.el.cupModal));
    this.el.cupClose.addEventListener('click', () => this._closeModal(this.el.cupModal));
    this.el.btnStartCup3.addEventListener('click', () => this._startPartyCup(3));
    this.el.btnStartCup5.addEventListener('click', () => this._startPartyCup(5));
    this.el.btnExitCup.addEventListener('click', () => {
      this.partyCup = null;
      this._renderCupBanner();
      this.showToast('已結束派對車輪戰，回到自由選局。');
    });

    this.el.btnRestart.addEventListener('click', () => {
      this.startNewRound({ rotateStarter: false });
      this.showToast(`已重新開始「${this.activeGame.name}」！`);
    });

    this.el.btnResetWins.addEventListener('click', () => {
      this.config.players.forEach((p) => { p.wins = 0; });
      this._persist();
      this._updateUI();
      this.showToast('已將本機累計勝場歸零。');
    });

    this.el.btnSound.addEventListener('click', () => {
      this.audio.setEnabled(!this.audio.enabled);
      this._syncToggleLabels();
      this._persist();
    });

    this.el.btnWobble.addEventListener('click', () => {
      this.wobbleEnabled = !this.wobbleEnabled;
      this._syncToggleLabels();
      if (this.activeGame) this.activeGame.setWobble(this.wobbleEnabled);
      this._persist();
    });

    this.el.btnFlip.addEventListener('click', () => {
      this.tabletopFlip = !this.tabletopFlip;
      this._syncToggleLabels();
      this._persist();
      this._updateUI();
      this.showToast(this.tabletopFlip ? '面對面翻轉已開啟（2 人輪流自動翻轉橫幅）' : '已關閉面對面翻轉');
    });

    this.el.btnRuleMode.addEventListener('click', () => {
      if (!this.activeGame?.supportsAdvanced) return;
      const cur = this.getActiveRuleMode();
      const next = cur === 'advanced' ? 'classic' : 'advanced';
      this.ruleModes[this.activeGame.id] = next;
      this._persist();
      this.startNewRound({ rotateStarter: false });
      this.showToast(next === 'advanced' ? `已切換：${this.activeGame.advancedLabel}` : '已切換回：標準規則');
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

    this.el.btnClearStorage.addEventListener('click', () => {
      clearPersistedState();
      const def = createDefaultPersistedState();
      this.config = { players: def.players };
      this.audio.setEnabled(def.soundEnabled);
      this.wobbleEnabled = def.wobbleEnabled;
      this.tabletopFlip = def.tabletopFlip;
      this.ruleModes = {};
      this.partyCup = null;
      this._syncToggleLabels();
      this._renderCupBanner();
      this._closeModal(this.el.setupModal);
      this.startNewRound({ rotateStarter: false });
      this.showToast('已清除所有本機紀錄並還原預設值。');
    });

    this.el.btnStartMatch.addEventListener('click', () => this._applySetupAndStart());

    // Game over modal
    this.el.gameOverClose.addEventListener('click', () => this._closeModal(this.el.gameOverModal));
    this.el.btnShowResult.addEventListener('click', () => this._openModal(this.el.gameOverModal));
    this.el.btnRematch.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      if (this.partyCup && this.partyCup.active) {
        if (this.partyCup.finished) {
          this.partyCup = null;
          this._renderCupBanner();
          this.startNewRound({ rotateStarter: true });
        } else {
          const nextId = getCurrentCupGameId(this.partyCup);
          if (nextId) {
            this.selectGame(nextId, { updateHash: true, keepCup: true, rotateStarter: true });
          }
        }
        return;
      }
      this.startNewRound({ rotateStarter: true });
    });
    this.el.btnChangeSetup.addEventListener('click', () => {
      this._closeModal(this.el.gameOverModal);
      this._openSetupModal();
    });

    const allModals = [this.el.setupModal, this.el.rulesModal, this.el.gameOverModal, this.el.cupModal];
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

  getActiveRuleMode() {
    if (!this.activeGame?.supportsAdvanced) return 'classic';
    return this.ruleModes[this.activeGame.id] === 'advanced' ? 'advanced' : 'classic';
  }

  _startPartyCup(totalRounds) {
    this._closeModal(this.el.cupModal);
    const allIds = this.games.map((g) => g.id);
    this.partyCup = createPartyCup(allIds, this.config.players, { totalRounds });
    const firstGameId = getCurrentCupGameId(this.partyCup);
    this._renderCupBanner();
    this.selectGame(firstGameId, { updateHash: true, keepCup: true });
    this.showToast(`派對車輪戰開打！共 ${totalRounds} 戰隨機精選桌遊！`);
  }

  _renderCupBanner() {
    if (!this.partyCup || !this.partyCup.active) {
      this.el.cupBanner.hidden = true;
      return;
    }
    this.el.cupBanner.hidden = false;
    const r = Math.min(this.partyCup.currentRound + 1, this.partyCup.totalRounds);
    const statusText = this.partyCup.finished ? '已完賽' : `第 ${r} / ${this.partyCup.totalRounds} 戰`;
    this.el.cupProgressText.textContent = `派對車輪戰 · ${statusText}`;
    this.el.cupScoresStrip.innerHTML = this.config.players
      .map(
        (p, idx) =>
          `<span class="cup-score-pill avatar-c${p.colorIdx ?? idx % 4}">${this._escapeHtml(p.name)} ${this.partyCup.scores[idx] || 0} 分</span>`
      )
      .join('');
  }

  _renderCategoryTabs() {
    this.el.categoryTabs.innerHTML = GAME_CATEGORIES.map((cat) => {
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

  selectGame(gameId, { updateHash = true, keepCup = false, rotateStarter = false } = {}) {
    const nextGame = this.games.find((g) => g.id === gameId);
    if (!nextGame) return;

    if (!keepCup && this.partyCup) {
      this.partyCup = null;
      this._renderCupBanner();
    }

    this.roundToken++;
    if (this.activeGame) {
      this.activeGame.unmount();
    }

    this.activeGame = nextGame;
    this.el.brandTitle.textContent = nextGame.name;
    this.el.brandPill.textContent = `${nextGame.categoryLabel} · 2–4 PLAYERS`;
    this.el.turnActionPill.textContent = nextGame.badgeText;
    document.title = `${nextGame.name} (${nextGame.englishName}) — 9 合 1 派對桌遊網頁版`;

    if (updateHash && window.location.hash !== `#${nextGame.id}`) {
      history.replaceState(null, '', `#${nextGame.id}`);
    }

    this._renderGamePicker();
    this._persist();

    this.activeGame.mount(this.el.boardCanvas, {
      audio: this.audio,
      getCurrentPlayer: () => this.currentPlayer,
      getPlayers: () => this.config.players,
      onBusy: (flag) => {
        if (this.activeGame !== nextGame || this.phase === 'gameover') return;
        this.phase = flag ? 'busy' : 'active';
        this._updateUI();
      },
      onHintRefresh: () => {
        if (this.activeGame !== nextGame) return;
        this._updateUI();
      },
      onTelemetry: (data) => {
        if (this.activeGame !== nextGame) return;
        this._renderTelemetry(data);
      },
      onLog: (msg) => {
        if (this.activeGame !== nextGame) return;
        this._addLog(msg);
        this._renderLogs();
      },
      onToast: (msg) => {
        if (this.activeGame !== nextGame) return;
        this.showToast(msg);
      },
      onTurnComplete: (opts) => {
        if (this.activeGame !== nextGame) return;
        this._advanceTurn(opts);
      },
      onRoundEnd: (payload) => {
        if (this.activeGame !== nextGame) return;
        this._handleRoundEnd(payload);
      },
    });

    if (!rotateStarter) this.starterIndex = 0;
    this.el.boardCanvas.classList.remove('is-entering');
    void this.el.boardCanvas.offsetWidth;
    this.el.boardCanvas.classList.add('is-entering');
    this.startNewRound({ rotateStarter });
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
    this.turnDir = 1;
    this.turnCount = 1;
    this.phase = 'active';
    this.logs = [];
    this._closeModal(this.el.gameOverModal);

    const ruleMode = this.getActiveRuleMode();
    this.activeGame.startRound({
      players: this.config.players,
      currentPlayerIdx: this.turnIndex,
      wobbleEnabled: this.wobbleEnabled,
      ruleMode,
    });

    const modeTag = ruleMode === 'advanced' ? '（進階規則）' : '';
    this._addLog(`【${this.activeGame.name}${modeTag}】新局開始！由 ${this.currentPlayer.name} 先攻。`);
    this._renderCupBanner();
    this._beginTurn();
  }

  _beginTurn() {
    const token = this.roundToken;
    const myTurnToken = ++this.turnToken;
    this.phase = 'active';
    this.activeGame.setTurn({
      player: this.currentPlayer,
      playerIdx: this.turnIndex,
      players: this.config.players,
    });
    this._updateUI();

    if (this.currentPlayer.type === 'ai') {
      setTimeout(() => {
        if (token !== this.roundToken || myTurnToken !== this.turnToken || this.phase !== 'active') return;
        this.activeGame.triggerAIMove(this.currentPlayer);
      }, 620);
    }
  }

  _advanceTurn({ reverseOrder = false, skipCount = 0, staySamePlayer = false } = {}) {
    if (this.phase === 'gameover') return;
    const count = this.config.players.length;
    if (reverseOrder) {
      this.turnDir *= -1;
    }
    if (!staySamePlayer) {
      const steps = 1 + Math.max(0, skipCount);
      this.turnIndex = (this.turnIndex + this.turnDir * steps + count * 4) % count;
      if (this.turnIndex === this.starterIndex) {
        this.turnCount++;
      }
    }
    this._pulseTurnBanner();
    this._beginTurn();
  }

  _pulseTurnBanner() {
    this.el.turnBanner.classList.remove('is-switching');
    void this.el.turnBanner.offsetWidth;
    this.el.turnBanner.classList.add('is-switching');
  }

  _handleRoundEnd({
    loser = null,
    winner = null,
    winners: winnersArg = null,
    customTitle = null,
    customSub = null,
    summary = '',
    delayMs = 760,
  }) {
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
    this._persist();

    const winnerIndices = winners
      .map((w) => this.config.players.indexOf(w))
      .filter((idx) => idx !== -1);

    const winnerNames = winners.map((w) => w.name).join('、');
    let badgeText = `${this.activeGame.name} · 結算`;
    let titleText = customTitle || `${loser?.name || '玩家'} 觸發失敗！`;
    let subText =
      customSub ||
      (winners.length === 1 ? `本局勝出者：${winnerNames}` : `本局倖存勝出：${winnerNames}`);
    let ctaText = '輪換先手再戰！';

    if (this.partyCup && this.partyCup.active) {
      const cupRes = recordCupRoundResult(this.partyCup, winnerIndices, this.config.players);
      this._renderCupBanner();
      if (cupRes) {
        if (cupRes.finished) {
          badgeText = `派對車輪戰總決賽（${this.partyCup.totalRounds} 戰完結）`;
          const champStr = cupRes.championNames.join('、');
          titleText = cupRes.championNames.length > 1
            ? `並列總冠軍：${champStr}！`
            : `派對車輪戰總冠軍：${champStr}！`;
          subText = `最終積分 ${cupRes.maxScore} 分 · 本局勝出：${winnerNames}`;
          ctaText = '結束車輪戰並再開新局';
        } else {
          const nextGame = this.games.find((g) => g.id === cupRes.nextGameId);
          badgeText = `派對車輪戰 · 第 ${this.partyCup.currentRound} / ${this.partyCup.totalRounds} 戰完畢`;
          ctaText = `進入下一戰：${nextGame?.name || '下一款'}！`;
        }
      }
    }

    this.el.gameOverBadge.textContent = badgeText;
    this.el.gameOverTitle.textContent = titleText;
    this.el.gameOverSub.textContent = subText;
    this.el.btnRematch.textContent = ctaText;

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

    // Face-to-face Tabletop Flip rotates the turn banner 180° for Player 2 when enabled
    const shouldFlip = this.tabletopFlip && this.config.players.length === 2 && this.turnIndex === 1 && !isGameOver;
    this.el.turnBanner.classList.toggle('is-flipped', shouldFlip);

    this.el.turnTitle.textContent = `${player.name} 的回合${player.type === 'ai' ? '（AI 思考中）' : ''}`;

    // Per-game Classic / Advanced rule mode toggle
    const supportsAdv = Boolean(this.activeGame?.supportsAdvanced);
    this.el.btnRuleMode.hidden = !supportsAdv || isGameOver;
    if (supportsAdv) {
      const isAdv = this.getActiveRuleMode() === 'advanced';
      this.el.btnRuleMode.textContent = isAdv ? '進階規則：開' : '標準規則';
      this.el.btnRuleMode.classList.toggle('is-advanced', isAdv);
      this.el.btnRuleMode.setAttribute('aria-pressed', String(isAdv));
    }

    this.el.turnActionPill.hidden = isGameOver;
    this.el.btnShowResult.hidden = !isGameOver;

    if (isGameOver) {
      this.el.turnHint.textContent = '本局已結束！可檢視盤面或點擊右側再戰';
    } else if (this.phase === 'busy') {
      this.el.turnHint.textContent = '動作結算中...';
    } else if (player.type === 'ai') {
      this.el.turnHint.textContent = '電腦正在判斷最佳落點...';
    } else {
      this.el.turnHint.textContent = this.activeGame.getTurnHint();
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
            <div class="player-wins" title="本機累計勝場">${p.wins || 0} 勝</div>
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
    this.el.rulesList.innerHTML = this.activeGame.getRules()
      .map((rule) => `<li>${this._escapeHtml(rule)}</li>`)
      .join('');
  }

  _applyQuickPreset(preset) {
    this.partyCup = null;
    this._renderCupBanner();
    if (preset === '2p') {
      this.config = {
        players: [
          { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
          { name: '玩家 2', type: 'human', aiLevel: 'smart', colorIdx: 1, wins: 0 },
        ],
      };
      this.starterIndex = 0;
      this._persist();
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
      this._persist();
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
    this.partyCup = null;
    this._renderCupBanner();
    this.starterIndex = 0;
    this._persist();
    this._closeModal(this.el.setupModal);
    this.startNewRound({ rotateStarter: false });
    this.showToast(`已套用設定：${nextPlayers.length} 人對戰`);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__partyToybox = new PartyToyboxHub();
});
