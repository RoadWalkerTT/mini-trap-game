/**
 * Local-only Persistence Layer (Zero PII, Zero Network, Schema-Versioned)
 * Safely persists player roster, win tally, preferences, and per-game rule modes
 * in browser localStorage with automatic fallback on corruption or quota errors.
 */

export const STORAGE_KEY = 'party_toybox_state_v1';
export const SCHEMA_VERSION = 1;

export function createDefaultPersistedState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    players: [
      { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
      { name: '玩家 2', type: 'human', aiLevel: 'smart', colorIdx: 1, wins: 0 },
    ],
    soundEnabled: true,
    wobbleEnabled: true,
    tabletopFlip: false,
    activeGameId: 'mini-trap',
    ruleModes: {}, // { [gameId]: 'classic' | 'advanced' }
  };
}

export function sanitizePersistedState(raw) {
  const defaults = createDefaultPersistedState();
  if (!raw || typeof raw !== 'object' || raw.schemaVersion !== SCHEMA_VERSION) {
    return defaults;
  }

  let players = defaults.players;
  if (Array.isArray(raw.players) && raw.players.length >= 2 && raw.players.length <= 4) {
    players = raw.players.map((p, idx) => ({
      name: typeof p?.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 12) : `玩家 ${idx + 1}`,
      type: p?.type === 'ai' ? 'ai' : 'human',
      aiLevel: p?.aiLevel === 'casual' ? 'casual' : 'smart',
      colorIdx: idx % 4,
      wins: Number.isFinite(p?.wins) && p.wins >= 0 ? Math.floor(p.wins) : 0,
    }));
  }

  const ruleModes = {};
  if (raw.ruleModes && typeof raw.ruleModes === 'object') {
    for (const [k, v] of Object.entries(raw.ruleModes)) {
      if (v === 'classic' || v === 'advanced') ruleModes[k] = v;
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    players,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : defaults.soundEnabled,
    wobbleEnabled: typeof raw.wobbleEnabled === 'boolean' ? raw.wobbleEnabled : defaults.wobbleEnabled,
    tabletopFlip: typeof raw.tabletopFlip === 'boolean' ? raw.tabletopFlip : defaults.tabletopFlip,
    activeGameId: typeof raw.activeGameId === 'string' && raw.activeGameId ? raw.activeGameId : defaults.activeGameId,
    ruleModes,
  };
}

export function loadPersistedState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return createDefaultPersistedState();
  }
  try {
    const rawStr = storage.getItem(STORAGE_KEY);
    if (!rawStr) return createDefaultPersistedState();
    return sanitizePersistedState(JSON.parse(rawStr));
  } catch {
    return createDefaultPersistedState();
  }
}

export function savePersistedState(state, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const clean = sanitizePersistedState({ ...state, schemaVersion: SCHEMA_VERSION });
    storage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearPersistedState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
