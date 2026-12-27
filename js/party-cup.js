/**
 * Party Cup (派對車輪戰) — Multi-Game Tournament Engine
 * Drafts 3 or 5 distinct games from the 9-game roster, awards Cup Points per round,
 * and crowns the overall Party Cup Champion (or tied co-champions).
 */

export function createPartyCup(allGameIds, players, { totalRounds = 3, rng = Math.random } = {}) {
  const pool = [...allGameIds];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const rounds = Math.max(2, Math.min(pool.length, totalRounds));
  return {
    active: true,
    totalRounds: rounds,
    currentRound: 0, // 0-indexed
    schedule: pool.slice(0, rounds),
    scores: players.map(() => 0),
    history: [], // { round, gameId, winnerNames }
    finished: false,
  };
}

export function getCurrentCupGameId(cup) {
  if (!cup || !cup.active || cup.finished) return null;
  return cup.schedule[cup.currentRound] || null;
}

export function recordCupRoundResult(cup, winnerIndices, players) {
  if (!cup || !cup.active || cup.finished) return null;

  const uniqueWinners = [...new Set(winnerIndices)].filter((i) => i >= 0 && i < cup.scores.length);
  for (const idx of uniqueWinners) {
    cup.scores[idx] += 1;
  }

  const gameId = cup.schedule[cup.currentRound];
  const winnerNames = uniqueWinners.map((i) => players[i]?.name || `玩家 ${i + 1}`);
  cup.history.push({ round: cup.currentRound + 1, gameId, winnerNames });

  const isLastRound = cup.currentRound + 1 >= cup.totalRounds;
  if (isLastRound) {
    cup.finished = true;
  } else {
    cup.currentRound += 1;
  }

  const maxScore = Math.max(...cup.scores);
  const championIndices = cup.scores
    .map((sc, idx) => (sc === maxScore ? idx : -1))
    .filter((idx) => idx !== -1);

  return {
    finished: cup.finished,
    nextGameId: cup.finished ? null : cup.schedule[cup.currentRound],
    scores: [...cup.scores],
    championIndices,
    championNames: championIndices.map((i) => players[i]?.name || `玩家 ${i + 1}`),
    maxScore,
  };
}
