/**
 * Adapter Controller wrapping the original Mini Trap Game (敲冰塊陷阱)
 * into the unified 9-Game Tabletop Party Toybox architecture.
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
  let wobbleEnabled = true;
  let interactive = true;
  let roundToken = 0;

  function syncRendererAndTelemetry() {
    const stabilityInfo = analyzeBoardStability(board);
    const validKeys = interactive ? getValidMoves(board) : [];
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
    badgeText: '每回合敲 1 塊',
    turnHintHuman: '點擊盤面上任意 1 塊粉紅或白色冰塊敲落',
    rules: [
      '每位玩家輪流從盤面上自由挑選 1 塊粉紅或白色冰塊點擊敲落，中央小狗站立的冰塊不可直接敲擊。',
      '所有冰塊（含外圈）皆靠相鄰冰塊與剛性外框的「對側夾持（180°）」或「三向拱形支撐（120°）」維持平衡；單側懸空或失去對向壓力的冰塊會立刻連鎖崩塌。',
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
          const keys = getValidMoves(board);
          if (!keys.includes(key)) return;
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
    startRound({ wobbleEnabled: w }) {
      roundToken++;
      wobbleEnabled = w;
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
      const pick = chooseAIMove(board, player.aiLevel);
      if (pick) executeKnock(pick);
    },
  };
}
