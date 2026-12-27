/**
 * Mini Trap Game (敲冰塊陷阱) — Unified Hub Adapter
 * Supports:
 * - Standard mode ('classic'): pure turn-based knocking (any color).
 * - Advanced mode ('advanced'): alternating required color per turn (粉紅 -> 白色 -> 粉紅...)
 *   with automatic no-softlock fallback if a color is depleted!
 */

import {
  createBoard,
  cloneBoard,
  knockBlock,
  getValidMoves,
  analyzeBoardStability,
  chooseAIMove,
  hexKey,
} from '../physics.js';
import { BoardRenderer } from '../renderer.js';

export function createMiniTrapController() {
  let renderer = null;
  let api = null;
  let board = null;
  let ruleMode = 'classic';
  let requiredColor = 'any'; // 'any' | 'pink' | 'white'
  let wobbleEnabled = true;
  let interactive = true;
  let roundToken = 0;

  function getActiveValidKeys() {
    const all = getValidMoves(board);
    if (ruleMode !== 'advanced' || requiredColor === 'any') return all;
    const filtered = all.filter((k) => board.get(k)?.color === requiredColor);
    return filtered.length > 0 ? filtered : all;
  }

  function syncRendererAndTelemetry() {
    const stabilityInfo = analyzeBoardStability(board);
    const validKeys = interactive ? getActiveValidKeys() : [];
    renderer.setBoardState({
      board,
      validKeys,
      stabilityInfo,
      wobbleEnabled,
      interactive,
    });

    let pinkLeft = 0;
    let whiteLeft = 0;
    for (const c of board.values()) {
      if (c.standing && !c.isCenter) {
        if (c.color === 'pink') pinkLeft++;
        else whiteLeft++;
      }
    }

    let tagOverride = null;
    if (stabilityInfo.status !== 'collapsed' && stabilityInfo.safeMoveCount === 0) {
      tagOverride = '絕境必倒！';
    }

    api.onTelemetry({
      stability: stabilityInfo.stability,
      status: stabilityInfo.status,
      tagOverride,
      label: '中央結構穩定度',
      counters: [
        { label: '粉紅', value: String(pinkLeft), swatch: 'pink' },
        { label: '白色', value: String(whiteLeft), swatch: 'white' },
      ],
    });
  }

  function executeKnock(key) {
    const token = roundToken;
    const player = api.getCurrentPlayer();
    const cell = board.get(key);
    if (!cell || !cell.standing) return;

    interactive = false;
    api.onBusy(true);
    syncRendererAndTelemetry();

    const boardBefore = cloneBoard(board);

    renderer.animateHammerStrike(key, () => {
      if (token !== roundToken || !renderer) return;

      api.audio.playHammerHit();
      const result = knockBlock(board, key);
      if (!result.ok) {
        interactive = true;
        api.onBusy(false);
        syncRendererAndTelemetry();
        return;
      }

      renderer.spawnFallingWaves(result.waves, boardBefore);

      const cascadeCount = result.allFallen.length - 1;
      for (let i = 0; i < Math.min(cascadeCount, 8); i++) {
        api.audio.playBlockClatter(0.09 + i * 0.055, i % 4);
      }

      const colorName = cell.color === 'pink' ? '粉紅' : '白色';

      if (result.puppyFell) {
        const centerWaveIdx = Math.max(0, result.waves.findIndex((w) => w.includes(hexKey(0, 0))));
        api.audio.playPuppyFall(centerWaveIdx * 0.105);
        api.onLog(`${player.name} 敲掉了${colorName}冰塊，小狗失去支撐掉入陷阱！`);
        syncRendererAndTelemetry();

        const standingLeft = [...board.values()].filter((c) => c.standing).length;
        const modalDelay = 1080 + centerWaveIdx * 110;
        setTimeout(() => {
          if (token !== roundToken) return;
          api.onRoundEnd({
            loser: player,
            summary: `累計掉落 ${37 - standingLeft} / 37 塊`,
            delayMs: 0,
          });
        }, modalDelay);
        return;
      }

      if (cascadeCount > 0) {
        api.onLog(`${player.name} 敲掉${colorName}冰塊，連帶震落 ${cascadeCount} 塊冰！`);
      } else {
        api.onLog(`${player.name} 穩穩敲掉 1 塊${colorName}冰塊。`);
      }

      if (ruleMode === 'advanced') {
        requiredColor = requiredColor === 'pink' ? 'white' : 'pink';
      }

      syncRendererAndTelemetry();

      setTimeout(() => {
        if (token !== roundToken) return;
        api.onTurnComplete();
      }, 420);
    });
  }

  return {
    id: 'mini-trap',
    name: '敲冰塊陷阱',
    englishName: 'Mini Trap Game',
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    supportsAdvanced: true,
    advancedLabel: '進階：粉白交替限色模式',
    badgeText: '每回合敲 1 塊',
    getTurnHint: () => {
      if (ruleMode === 'advanced') {
        const keys = board ? getActiveValidKeys() : [];
        const hasReq = keys.some((k) => board.get(k)?.color === requiredColor);
        if (!hasReq) return '【進階限色】指定色已清空，本回合可任選 1 塊冰塊！';
        return requiredColor === 'pink'
          ? '【進階限色】本回合必須敲擊 1 塊「粉紅」冰塊！'
          : '【進階限色】本回合必須敲擊 1 塊「白色」冰塊！';
      }
      return '點擊盤面上任意 1 塊粉紅或白色冰塊敲落';
    },
    getRules: () => [
      '所有冰塊（含外圈）皆靠相鄰冰塊與剛性外框的「對側夾持（180°）」或「三向拱形支撐（120°）」維持平衡；單側懸空或失去對向壓力的冰塊會立刻連鎖崩塌。',
      ruleMode === 'advanced'
        ? '【進階規則】每回合粉紅與白色冰塊交替指定（若該色已清空自動改為任選），雙重考驗配色與結構計算！'
        : '【標準規則】純粹輪流自由挑選任意 1 塊非中央冰塊敲落。',
      '讓中央小狗失去平衡掉入陷阱的玩家落敗，其餘倖存玩家獲勝！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      renderer = new BoardRenderer(canvas, {
        onHexClick: (key) => {
          if (!interactive) return;
          if (key === hexKey(0, 0)) {
            api.audio.playBlockedBoop();
            renderer.triggerCenterBump();
            api.onToast('小狗正站在中間這塊冰上，不能直接敲擊喔！');
            return;
          }
          const valid = getActiveValidKeys();
          if (!valid.includes(key)) {
            api.audio.playBlockedBoop();
            const needText = requiredColor === 'pink' ? '粉紅' : '白色';
            api.onToast(`進階限色模式：本回合需敲擊「${needText}」冰塊！`);
            return;
          }
          executeKnock(key);
        },
      });
    },
    unmount() {
      roundToken++;
      if (renderer) {
        renderer.destroy();
        renderer = null;
      }
    },
    startRound({ wobbleEnabled: w, ruleMode: rm = 'classic' }) {
      roundToken++;
      wobbleEnabled = w;
      ruleMode = rm;
      requiredColor = ruleMode === 'advanced' ? 'pink' : 'any';
      board = createBoard();
      interactive = true;
      renderer.resetVisuals();
      syncRendererAndTelemetry();
    },
    setTurn({ player }) {
      const center = board.get(hexKey(0, 0));
      interactive = Boolean(center && center.standing && player.type === 'human');
      syncRendererAndTelemetry();
    },
    setWobble(flag) {
      wobbleEnabled = flag;
      syncRendererAndTelemetry();
    },
    triggerAIMove(player) {
      const valid = getActiveValidKeys();
      if (valid.length === 0) return;
      if (ruleMode === 'advanced') {
        // Filter safe moves within allowed color subset
        const safe = valid.filter((k) => !knockBlock(cloneBoard(board), k).puppyFell);
        const pick = safe.length > 0
          ? safe[Math.floor(Math.random() * safe.length)]
          : valid[Math.floor(Math.random() * valid.length)];
        executeKnock(pick);
        return;
      }
      const pick = chooseAIMove(board, player.aiLevel);
      if (pick) executeKnock(pick);
    },
  };
}
