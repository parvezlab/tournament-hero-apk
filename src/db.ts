import Dexie, { type Table } from 'dexie';

export interface Tournament {
  id?: number;
  name: string;
  sport: string;
  type: 'single_elimination' | 'round_robin' | 'american_doubles';
  status: 'draft' | 'active' | 'completed';
  bestOf: number; // 1, 3, 5, 7 etc.
  pointsPerWin?: number;      // default 2
  pointsPerLoss?: number;     // default 1
  pointsPerDraw?: number;     // default 0
  pointsPerForfeit?: number;  // default 0
  pointCalculationMode?: 'fixed_match' | 'sets_won'; // default 'fixed_match'
  pointsPerSetWon?: number;   // default 1
  winBonusPoints?: number;    // default 0
  tieBreakerRule?: 'h2h_first' | 'rally_diff_first'; // default 'h2h_first'
  rulesText?: string;         // custom rules and guidelines note
  createdAt: number;
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
}

export interface Player {
  id?: number;
  tournamentId: number;
  clubPlayerId?: number; // Linked to preRegisteredPlayers
  name: string;
  seed?: number;
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
}

export interface Match {
  id?: number;
  tournamentId: number;
  player1Id: number | null;
  player1PartnerId?: number | null; // For American Doubles
  player2Id: number | null;
  player2PartnerId?: number | null; // For American Doubles
  score1: number; // Total sets won by player 1
  score2: number; // Total sets won by player 2
  sets?: { s1: number; s2: number }[]; // Individual set scores
  winnerId: number | null;
  round: number;
  matchOrder: number;
  status: 'pending' | 'completed';
  nextMatchId?: number; // For brackets
  isForfeit?: boolean;
  isStarted?: boolean;
  playedAt?: number;
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
}

export interface PreRegisteredPlayer {
  id?: number;
  playerId?: string; // Dedicated unique ID e.g. 'PL-1001' or custom entered
  name: string;
  sport?: string;
  group?: string; // Kept for legacy/fallback compatibility
  tags?: string[]; // Multiple criteria tags e.g. ['Seven / 2026', 'Red House', 'U-14']
  class?: string; // e.g. 'Seven / 2026' or 'Class 7'
  dob?: string; // Date of birth e.g. '2012-05-15'
  photo?: string; // base64
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
}

export interface StandingPlayer {
  rank: number;
  name: string;
  score: number;
  winRate: number;
  maxStreak: number;
  pointsDiff: number;
  group?: string;
  playerId?: string;
  played?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  forfeitLosses?: number;
  setsWon?: number;
  setsLost?: number;
  rallyFor?: number;
  rallyAgainst?: number;
  rallyDiff?: number;
  rallyRatio?: number;
  avgRpd?: number;
  streak?: string;
  form?: string;
  rankBasis?: string;
}

export interface SavedStandingDuo {
  rank: number;
  p1Name: string;
  p2Name: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  setsWon: number;
  setsLost: number;
  setDiff: number;
  rallyFor: number;
  rallyAgainst: number;
  rallyDiff: number;
  avgRpd: number;
  synergyScore: number;
  rankBasis?: string;
}

export interface SavedStandingMatch {
  round: number;
  matchOrder: number;
  p1: string;
  p2: string;
  score1: number;
  score2: number;
  sets?: string;
  winner?: string;
  isForfeit?: boolean;
  playedAt?: number;
}

export interface SavedStandingAward {
  label: string;
  value: string;
  sub: string;
}

export interface SavedStanding {
  id?: number;
  tournamentName: string;
  sport: string;
  type: 'single_elimination' | 'round_robin' | 'american_doubles';
  completedAt: number;
  standings: StandingPlayer[];
  notes?: string;
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
  // Detailed archival snapshot (preserved after tournament deletion)
  bestOf?: number;
  sourceTournamentId?: number;
  sourceCreatedAt?: number;
  totalPlayers?: number;
  totalMatches?: number;
  completedMatches?: number;
  totalRallyPoints?: number;
  avgRallyPerMatch?: number;
  champion?: string;
  runnerUp?: string;
  thirdPlace?: string;
  scoringRule?: {
    pointsPerWin?: number;
    pointsPerLoss?: number;
    pointsPerDraw?: number;
    pointsPerForfeit?: number;
    pointCalculationMode?: 'fixed_match' | 'sets_won';
    pointsPerSetWon?: number;
    winBonusPoints?: number;
    tieBreakerRule?: 'h2h_first' | 'rally_diff_first';
  };
  tags?: string[];
  duos?: SavedStandingDuo[];
  matchHistory?: SavedStandingMatch[];
  awards?: SavedStandingAward[];
}

export interface Deletion {
  id?: number;
  targetId: number;
  collection: 'tournaments' | 'players' | 'matches' | 'preRegisteredPlayers' | 'podiumImages' | 'savedStandings';
  timestamp: number;
}

export interface PodiumImage {
  id?: number;
  tournamentId: number;
  playerId: number;
  image: string; // base64
  lastUpdated?: number;
  uid?: string;
  synced?: boolean;
}

export class TournamentDB extends Dexie {
  tournaments!: Table<Tournament>;
  players!: Table<Player>;
  matches!: Table<Match>;
  preRegisteredPlayers!: Table<PreRegisteredPlayer>;
  deletions!: Table<Deletion>;
  podiumImages!: Table<PodiumImage>;
  savedStandings!: Table<SavedStanding>;

  constructor() {
    super('TournamentDB');
    this.version(16).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, playerId, name, sport, group, *tags, class, dob, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced',
      savedStandings: '++id, tournamentName, sport, type, completedAt, lastUpdated, synced'
    }).upgrade(async tx => {
      const now = Date.now();
      await tx.table('savedStandings').toCollection().modify(s => {
        if (s.synced === undefined) s.synced = false;
        if (!s.lastUpdated) s.lastUpdated = s.completedAt || now;
      });
    });
    this.version(15).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, playerId, name, sport, group, *tags, class, dob, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced',
      savedStandings: '++id, tournamentName, sport, type, completedAt, lastUpdated'
    }).upgrade(async tx => {
      // Auto-assign unique sequential playerId to existing players without one
      let counter = 1001;
      const existing = await tx.table('preRegisteredPlayers').toArray();
      const used = new Set<string>();
      for (const p of existing) {
        if (p.playerId != null && String(p.playerId).trim()) {
          used.add(String(p.playerId).toUpperCase().trim());
        }
      }
      for (const p of existing) {
        if (p.id == null) continue;
        const hasId = p.playerId != null && String(p.playerId).trim().length > 0;
        if (!hasId) {
          while (used.has(`PL-${counter}`)) {
            counter++;
          }
          const genId = `PL-${counter}`;
          used.add(genId);
          await tx.table('preRegisteredPlayers').update(p.id, { playerId: genId });
          counter++;
        }
      }
    });
    this.version(14).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, name, sport, group, *tags, class, dob, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced',
      savedStandings: '++id, tournamentName, sport, type, completedAt, lastUpdated'
    });
    this.version(13).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, name, sport, group, *tags, class, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced',
      savedStandings: '++id, tournamentName, sport, type, completedAt, lastUpdated'
    }).upgrade(async tx => {
      // Migrate existing group field to tags array if not already present
      await tx.table('preRegisteredPlayers').toCollection().modify(pr => {
        if (!pr.tags || !Array.isArray(pr.tags)) {
          pr.tags = pr.group ? [pr.group.trim()] : [];
        }
        if (pr.tags && pr.tags.length > 0 && !pr.group) {
          pr.group = pr.tags[0];
        }
      });
    });
    this.version(12).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, name, sport, group, class, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced',
      savedStandings: '++id, tournamentName, sport, type, completedAt, lastUpdated'
    }).upgrade(async tx => {
      const now = Date.now();
      // Mark existing items as unsynced so they get pushed to cloud if they weren't before
      await tx.table('tournaments').toCollection().modify(t => { 
        if (t.synced === undefined) t.synced = false; 
        if (!t.lastUpdated) t.lastUpdated = now;
      });
      await tx.table('players').toCollection().modify(p => { 
        if (p.synced === undefined) p.synced = false; 
        if (!p.lastUpdated) p.lastUpdated = now;
      });
      await tx.table('matches').toCollection().modify(m => { 
        if (m.synced === undefined) m.synced = false; 
        if (!m.lastUpdated) m.lastUpdated = now;
      });
      await tx.table('preRegisteredPlayers').toCollection().modify(pr => { 
        if (pr.synced === undefined) pr.synced = false; 
        if (!pr.lastUpdated) pr.lastUpdated = now;
      });
    });
    this.version(11).stores({
      tournaments: '++id, name, sport, type, status, createdAt, lastUpdated, synced',
      players: '++id, tournamentId, clubPlayerId, name, lastUpdated, synced',
      matches: '++id, tournamentId, player1Id, player2Id, round, status, isStarted, lastUpdated, synced',
      preRegisteredPlayers: '++id, name, sport, group, class, lastUpdated, synced',
      deletions: '++id, targetId, collection, timestamp',
      podiumImages: '++id, tournamentId, playerId, lastUpdated, synced'
    });
  }
}

export const db = new TournamentDB();

// Gracefully release connection on cross-tab version upgrades to avoid blocked opens
db.on('versionchange', () => {
  db.close({ disableAutoOpen: false });
});

// Single-flight IndexedDB connection manager and retry helpers
type DbErrorListener = (error: Error | null) => void;

const RETRY_BACKOFF_MS = [250, 650, 1400];
const MAX_AUTO_FAILURES = 3;
const FAILURE_COOLDOWN_MS = 10_000;

let openInFlight: Promise<boolean> | null = null;
let consecutiveFailures = 0;
let lastFailureAt = 0;
let lastDbError: Error | null = null;
const dbErrorListeners = new Set<DbErrorListener>();

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const notifyDbError = (err: Error | null) => {
  lastDbError = err;
  dbErrorListeners.forEach(listener => {
    try {
      listener(err);
    } catch {
      // ignore listener errors
    }
  });
};

export const getLastDbError = (): Error | null => lastDbError;

export const subscribeDbError = (listener: DbErrorListener): (() => void) => {
  dbErrorListeners.add(listener);
  listener(lastDbError);
  return () => {
    dbErrorListeners.delete(listener);
  };
};

export const isDbRecoveryError = (err: unknown): boolean => {
  if (!err) return false;
  const anyErr = err as { name?: string; message?: string; inner?: { name?: string; message?: string } };
  const name = anyErr.name || anyErr.inner?.name || '';
  const message = String(anyErr.message || anyErr.inner?.message || err);
  return (
    name === 'DatabaseClosedError' ||
    name === 'UnknownError' ||
    name === 'InvalidStateError' ||
    name === 'AbortError' ||
    name === 'OpenFailedError' ||
    /database has been closed|internal error|backing store|connection is closing|idbdatabase/i.test(message)
  );
};

export const ensureDbOpen = async (options?: { force?: boolean; reopen?: boolean }): Promise<boolean> => {
  const force = Boolean(options?.force);
  const reopen = Boolean(options?.reopen);

  if (db.isOpen() && !reopen) {
    if (consecutiveFailures > 0 || lastDbError) {
      consecutiveFailures = 0;
      notifyDbError(null);
    }
    return true;
  }

  if (openInFlight) {
    return openInFlight;
  }

  if (
    !force &&
    !reopen &&
    consecutiveFailures >= MAX_AUTO_FAILURES &&
    Date.now() - lastFailureAt < FAILURE_COOLDOWN_MS
  ) {
    return false;
  }

  openInFlight = (async () => {
    let lastError: unknown = null;
    const maxAttempts = reopen ? 3 : 2;

    if (reopen) {
      try {
        db.close({ disableAutoOpen: false });
      } catch {
        // ignore close errors during recovery
      }
      await sleep(150);
    }

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        if (!db.isOpen()) {
          await db.open();
        }
        consecutiveFailures = 0;
        lastFailureAt = 0;
        notifyDbError(null);
        return true;
      } catch (err) {
        lastError = err;
        const anyErr = err as { name?: string; message?: string };
        const isClosed =
          anyErr?.name === 'DatabaseClosedError' ||
          /database has been closed/i.test(String(anyErr?.message || ''));

        if (attempt < maxAttempts - 1) {
          // Only close between attempts for non-DatabaseClosedError states
          // so we don't abort a concurrent browser reopen.
          if (!isClosed) {
            try {
              db.close({ disableAutoOpen: false });
            } catch {
              // ignore
            }
          }
          await sleep(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
        }
      }
    }

    consecutiveFailures++;
    lastFailureAt = Date.now();
    const errorObj = lastError instanceof Error ? lastError : new Error(String(lastError || 'Unknown IndexedDB error'));
    notifyDbError(errorObj);
    console.warn('[IndexedDB] Unable to open local database:', errorObj.name, errorObj.message);
    return false;
  })().finally(() => {
    openInFlight = null;
  });

  return openInFlight;
};

export const withDbRetry = async <T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> => {
  await ensureDbOpen();
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (!isDbRecoveryError(err) || attempt === maxRetries) {
        throw err;
      }
      await sleep(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
      await ensureDbOpen({ force: true, reopen: true });
    }
  }
  throw lastError;
};

export const repairLocalDatabase = async (): Promise<boolean> => {
  if (openInFlight) {
    try {
      await openInFlight;
    } catch {
      // continue to explicit reset
    }
  }
  openInFlight = (async () => {
    try {
      await db.delete({ disableAutoOpen: false });
      await db.open();
      consecutiveFailures = 0;
      lastFailureAt = 0;
      notifyDbError(null);
      return true;
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err || 'Failed to reset local database'));
      notifyDbError(errorObj);
      console.warn('[IndexedDB] Local database reset failed:', errorObj.name, errorObj.message);
      return false;
    }
  })().finally(() => {
    openInFlight = null;
  });
  return openInFlight;
};

// Connection recovery for mobile tab sleep, bfcache, and app resume
if (typeof window !== 'undefined') {
  void ensureDbOpen();

  window.addEventListener('pageshow', () => {
    void ensureDbOpen();
  });

  window.addEventListener('focus', () => {
    void ensureDbOpen();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void ensureDbOpen();
    }
  });

  window.addEventListener('online', () => {
    void ensureDbOpen({ force: true });
  });
}

