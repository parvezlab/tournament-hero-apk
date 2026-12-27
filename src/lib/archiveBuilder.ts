import {
  db,
  type Match,
  type Player,
  type PreRegisteredPlayer,
  type SavedStanding,
  type SavedStandingAward,
  type SavedStandingDuo,
  type SavedStandingMatch,
  type StandingPlayer,
  type Tournament,
} from '../db';
import {
  computePartnerships,
  loadPartnershipRankingMode,
} from '../components/PartnershipSynergySection';

// Blueprint-synced volumetric bounds (mirrored in firestore.rules)
export const SAVED_STANDING_LIMITS = {
  maxNameLen: 150,
  maxSportLen: 80,
  maxNotesLen: 2000,
  maxStandings: 250,
  maxDuos: 150,
  maxMatchHistory: 300,
  maxAwards: 20,
} as const;

function getTeamName(
  playerMap: Map<number, string>,
  mainId: number | null | undefined,
  partnerId?: number | null
): string {
  if (mainId == null) return 'TBD';
  const main = playerMap.get(mainId) || 'Unknown';
  if (partnerId != null) {
    const partner = playerMap.get(partnerId) || 'Unknown';
    return `${main} + ${partner}`;
  }
  return main;
}

function getParticipantIds(m: Match, side: 1 | 2): number[] {
  const ids: number[] = [];
  if (side === 1) {
    if (m.player1Id != null) ids.push(m.player1Id);
    if (m.player1PartnerId != null) ids.push(m.player1PartnerId);
  } else {
    if (m.player2Id != null) ids.push(m.player2Id);
    if (m.player2PartnerId != null) ids.push(m.player2PartnerId);
  }
  return ids;
}

export function buildDetailedSavedStanding(
  tournament: Tournament,
  players: Player[],
  matches: Match[],
  preRegistered: PreRegisteredPlayer[] = [],
  options?: { notes?: string; completedAt?: number }
): Omit<SavedStanding, 'id'> {
  const now = options?.completedAt || Date.now();
  const winPts = tournament.pointsPerWin ?? 2;
  const lossPts = tournament.pointsPerLoss ?? 1;
  const drawPts = tournament.pointsPerDraw ?? 0;
  const forfeitPts = tournament.pointsPerForfeit ?? 0;
  const calcMode = tournament.pointCalculationMode || 'fixed_match';
  const ptsPerSet = tournament.pointsPerSetWon ?? 1;
  const winBonus = tournament.winBonusPoints ?? 0;
  const tieRule = tournament.tieBreakerRule || 'h2h_first';

  const playerMap = new Map<number, string>();
  players.forEach((p) => {
    if (p.id != null) playerMap.set(p.id, p.name);
  });

  const clubById = new Map<number, PreRegisteredPlayer>();
  const clubByName = new Map<string, PreRegisteredPlayer>();
  preRegistered.forEach((pr) => {
    if (pr.id != null) clubById.set(pr.id, pr);
    clubByName.set(pr.name.toLowerCase(), pr);
  });

  const completedMatches = matches
    .filter((m) => m.status === 'completed')
    .sort((a, b) => (a.playedAt || a.lastUpdated || 0) - (b.playedAt || b.lastUpdated || 0) || a.round - b.round || a.matchOrder - b.matchOrder);

  let totalRallyPoints = 0;
  completedMatches.forEach((m) => {
    if (m.sets && m.sets.length > 0) {
      m.sets.forEach((s) => {
        totalRallyPoints += (s.s1 || 0) + (s.s2 || 0);
      });
    } else {
      totalRallyPoints += ((m.score1 || 0) + (m.score2 || 0)) * 11;
    }
  });

  interface InternalStat {
    id: number;
    name: string;
    group?: string;
    playerId?: string;
    played: number;
    wins: number;
    losses: number;
    draws: number;
    forfeitLosses: number;
    setsWon: number;
    setsLost: number;
    rallyFor: number;
    rallyAgainst: number;
    score: number;
    maxStreak: number;
    currentStreakType: 'W' | 'L' | 'D' | null;
    currentStreakLen: number;
    formArr: string[];
  }

  const statsMap = new Map<number, InternalStat>();
  players.forEach((p) => {
    if (p.id == null) return;
    const club = (p.clubPlayerId != null ? clubById.get(p.clubPlayerId) : undefined) || clubByName.get(p.name.toLowerCase());
    statsMap.set(p.id, {
      id: p.id,
      name: p.name,
      group: club?.group || club?.tags?.[0] || undefined,
      playerId: club?.playerId || undefined,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      forfeitLosses: 0,
      setsWon: 0,
      setsLost: 0,
      rallyFor: 0,
      rallyAgainst: 0,
      score: 0,
      maxStreak: 0,
      currentStreakType: null,
      currentStreakLen: 0,
      formArr: [],
    });
  });

  let runningWinStreak = new Map<number, number>();

  completedMatches.forEach((m) => {
    const t1 = getParticipantIds(m, 1);
    const t2 = getParticipantIds(m, 2);
    if (t1.length === 0 && t2.length === 0) return;

    let r1 = 0;
    let r2 = 0;
    if (m.sets && m.sets.length > 0) {
      m.sets.forEach((s) => {
        r1 += s.s1 || 0;
        r2 += s.s2 || 0;
      });
    } else {
      r1 = (m.score1 || 0) * 11;
      r2 = (m.score2 || 0) * 11;
    }

    const t1Won = m.winnerId != null && t1.includes(m.winnerId);
    const t2Won = m.winnerId != null && t2.includes(m.winnerId);
    const isDraw = m.winnerId == null;

    const applySide = (ids: number[], won: boolean, drew: boolean, sw: number, sl: number, rf: number, ra: number) => {
      ids.forEach((pid) => {
        const s = statsMap.get(pid);
        if (!s) return;
        s.played++;
        s.setsWon += sw;
        s.setsLost += sl;
        s.rallyFor += rf;
        s.rallyAgainst += ra;

        if (won) {
          s.wins++;
          s.score += calcMode === 'sets_won' ? sw * ptsPerSet + winBonus : winPts;
          const nextWin = (runningWinStreak.get(pid) || 0) + 1;
          runningWinStreak.set(pid, nextWin);
          s.maxStreak = Math.max(s.maxStreak, nextWin);
          s.formArr.push('W');
          if (s.currentStreakType === 'W') s.currentStreakLen++;
          else {
            s.currentStreakType = 'W';
            s.currentStreakLen = 1;
          }
        } else if (drew) {
          s.draws++;
          s.score += calcMode === 'sets_won' ? sw * ptsPerSet + drawPts : drawPts;
          runningWinStreak.set(pid, 0);
          s.formArr.push('D');
          if (s.currentStreakType === 'D') s.currentStreakLen++;
          else {
            s.currentStreakType = 'D';
            s.currentStreakLen = 1;
          }
        } else {
          s.losses++;
          if (m.isForfeit) {
            s.forfeitLosses++;
            s.score += forfeitPts;
          } else {
            s.score += calcMode === 'sets_won' ? sw * ptsPerSet : lossPts;
          }
          runningWinStreak.set(pid, 0);
          s.formArr.push('L');
          if (s.currentStreakType === 'L') s.currentStreakLen++;
          else {
            s.currentStreakType = 'L';
            s.currentStreakLen = 1;
          }
        }
      });
    };

    if (t1.length > 0 && t2.length > 0) {
      applySide(t1, t1Won, isDraw, m.score1 || 0, m.score2 || 0, r1, r2);
      applySide(t2, t2Won, isDraw, m.score2 || 0, m.score1 || 0, r2, r1);
    }
  });

  const rows = Array.from(statsMap.values());

  const h2hWins = (aId: number, bId: number) => {
    let aW = 0;
    let bW = 0;
    completedMatches.forEach((m) => {
      const t1 = getParticipantIds(m, 1);
      const t2 = getParticipantIds(m, 2);
      const direct = (t1.includes(aId) && t2.includes(bId)) || (t1.includes(bId) && t2.includes(aId));
      if (!direct || m.winnerId == null) return;
      if ((t1.includes(aId) && t1.includes(m.winnerId)) || (t2.includes(aId) && t2.includes(m.winnerId))) aW++;
      if ((t1.includes(bId) && t1.includes(m.winnerId)) || (t2.includes(bId) && t2.includes(m.winnerId))) bW++;
    });
    return aW - bW;
  };

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const sdA = a.setsWon - a.setsLost;
    const sdB = b.setsWon - b.setsLost;
    if (sdB !== sdA) return sdB - sdA;

    const rpdA = a.rallyFor - a.rallyAgainst;
    const rpdB = b.rallyFor - b.rallyAgainst;

    if (tieRule === 'rally_diff_first') {
      if (rpdB !== rpdA) return rpdB - rpdA;
      const h2h = h2hWins(b.id, a.id);
      if (h2h !== 0) return h2h;
    } else {
      const tiedOnScoreSd = rows.filter((r) => r.score === a.score && (r.setsWon - r.setsLost) === sdA).length;
      if (tiedOnScoreSd === 2) {
        const h2h = h2hWins(b.id, a.id);
        if (h2h !== 0) return h2h;
      }
      if (rpdB !== rpdA) return rpdB - rpdA;
    }

    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.rallyFor !== a.rallyFor) return b.rallyFor - a.rallyFor;
    if (b.setsWon !== a.setsWon) return b.setsWon - a.setsWon;
    if (a.forfeitLosses !== b.forfeitLosses) return a.forfeitLosses - b.forfeitLosses;
    return a.name.localeCompare(b.name);
  });

  const standings: StandingPlayer[] = rows.slice(0, SAVED_STANDING_LIMITS.maxStandings).map((r, idx) => {
    const prev = idx > 0 ? rows[idx - 1] : null;
    let rankBasis = 'Match Points';
    if (prev) {
      if (prev.score === r.score) {
        const prevSd = prev.setsWon - prev.setsLost;
        const rSd = r.setsWon - r.setsLost;
        if (prevSd !== rSd) rankBasis = 'Set Diff (SD)';
        else if ((prev.rallyFor - prev.rallyAgainst) !== (r.rallyFor - r.rallyAgainst)) rankBasis = 'Rally Diff (RPD)';
        else if (prev.wins !== r.wins) rankBasis = 'Wins';
        else rankBasis = 'Head-to-Head / RF';
      } else if (prev.wins !== r.wins) {
        rankBasis = 'Clear Wins';
      }
    }

    const rpd = r.rallyFor - r.rallyAgainst;
    const ratio = r.rallyAgainst > 0 ? Number((r.rallyFor / r.rallyAgainst).toFixed(2)) : r.rallyFor > 0 ? r.rallyFor : 0;
    const avgRpd = r.played > 0 ? Number((rpd / r.played).toFixed(1)) : 0;
    const winRate = r.played > 0 ? Math.round((r.wins / r.played) * 100) : 0;

    return {
      rank: idx + 1,
      name: r.name,
      score: r.score,
      winRate,
      maxStreak: r.maxStreak,
      pointsDiff: r.setsWon - r.setsLost,
      group: r.group,
      playerId: r.playerId,
      played: r.played,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      forfeitLosses: r.forfeitLosses,
      setsWon: r.setsWon,
      setsLost: r.setsLost,
      rallyFor: r.rallyFor,
      rallyAgainst: r.rallyAgainst,
      rallyDiff: rpd,
      rallyRatio: ratio,
      avgRpd,
      streak: r.currentStreakType ? `${r.currentStreakType}${r.currentStreakLen}` : '-',
      form: r.formArr.slice(-5).join(''),
      rankBasis,
    };
  });

  // Capture American Doubles Best Partnerships
  let duos: SavedStandingDuo[] | undefined;
  if (tournament.type === 'american_doubles') {
    const mode = loadPartnershipRankingMode();
    const computed = computePartnerships(players, matches, mode);
    if (computed.length > 0) {
      duos = computed.slice(0, SAVED_STANDING_LIMITS.maxDuos).map((d) => ({
        rank: d.rank,
        p1Name: d.p1Name,
        p2Name: d.p2Name,
        played: d.played,
        wins: d.wins,
        losses: d.losses,
        draws: d.draws,
        winRate: d.winRate,
        setsWon: d.setsFor,
        setsLost: d.setsAgainst,
        setDiff: d.setDiff,
        rallyFor: d.rallyFor,
        rallyAgainst: d.rallyAgainst,
        rallyDiff: d.rallyDiff,
        avgRpd: Number(d.avgRallyDiff.toFixed(1)),
        synergyScore: Number(d.synergyRating.toFixed(1)),
        rankBasis: d.tier,
      }));
    }
  }

  // Compact text-only Match History Ledger
  const matchHistory: SavedStandingMatch[] = completedMatches
    .slice(0, SAVED_STANDING_LIMITS.maxMatchHistory)
    .map((m) => {
      const p1 = getTeamName(playerMap, m.player1Id, m.player1PartnerId);
      const p2 = getTeamName(playerMap, m.player2Id, m.player2PartnerId);
      const t1 = getParticipantIds(m, 1);
      const t2 = getParticipantIds(m, 2);
      let winner: string | undefined;
      if (m.winnerId != null) {
        if (t1.includes(m.winnerId)) winner = p1;
        else if (t2.includes(m.winnerId)) winner = p2;
      }
      const setsStr = m.sets && m.sets.length > 0 ? m.sets.map((s) => `${s.s1}-${s.s2}`).join(', ') : undefined;
      return {
        round: m.round,
        matchOrder: m.matchOrder,
        p1,
        p2,
        score1: m.score1 || 0,
        score2: m.score2 || 0,
        sets: setsStr,
        winner,
        isForfeit: Boolean(m.isForfeit),
        playedAt: m.playedAt || m.lastUpdated || undefined,
      };
    });

  // Special Awards Snapshot
  const awards: SavedStandingAward[] = [];
  if (standings[0]) {
    awards.push({
      label: 'Champion',
      value: standings[0].name,
      sub: `${standings[0].score} pts • ${standings[0].wins ?? 0}W-${standings[0].losses ?? 0}L`,
    });
  }
  const bestRpd = [...standings].sort((a, b) => (b.rallyDiff ?? 0) - (a.rallyDiff ?? 0))[0];
  if (bestRpd && (bestRpd.played ?? 0) > 0) {
    const d = bestRpd.rallyDiff ?? 0;
    awards.push({
      label: 'Best Rally Diff',
      value: bestRpd.name,
      sub: `${d > 0 ? '+' : ''}${d} RPD`,
    });
  }
  const bestOffense = [...standings].sort((a, b) => (b.rallyFor ?? 0) - (a.rallyFor ?? 0))[0];
  if (bestOffense && (bestOffense.rallyFor ?? 0) > 0) {
    awards.push({
      label: 'Top Scorer',
      value: bestOffense.name,
      sub: `${bestOffense.rallyFor} rally pts`,
    });
  }
  const bestStreak = [...standings].sort((a, b) => b.maxStreak - a.maxStreak)[0];
  if (bestStreak && bestStreak.maxStreak >= 2) {
    awards.push({
      label: 'Best Win Streak',
      value: bestStreak.name,
      sub: `${bestStreak.maxStreak} wins in a row`,
    });
  }
  if (duos && duos[0]) {
    awards.push({
      label: 'Best Duo',
      value: `${duos[0].p1Name} + ${duos[0].p2Name}`,
      sub: `${duos[0].wins}W-${duos[0].losses}L • ${duos[0].rallyDiff > 0 ? '+' : ''}${duos[0].rallyDiff} RPD`,
    });
  }

  const tags: string[] = [];
  if (tournament.sport) tags.push(tournament.sport);
  tags.push(
    tournament.type === 'american_doubles'
      ? 'American Doubles'
      : tournament.type === 'single_elimination'
      ? 'Knockout'
      : 'Round Robin'
  );

  const avgRallyPerMatch =
    completedMatches.length > 0 ? Math.round(totalRallyPoints / completedMatches.length) : 0;

  return {
    tournamentName: tournament.name.slice(0, SAVED_STANDING_LIMITS.maxNameLen),
    sport: (tournament.sport || 'General').slice(0, SAVED_STANDING_LIMITS.maxSportLen),
    type: tournament.type,
    completedAt: now,
    standings,
    notes: (
      options?.notes ||
      `${tournament.name} — ${completedMatches.length}/${matches.length} ম্যাচ সম্পন্ন। আর্কাইভ তারিখ: ${new Date(now).toLocaleDateString()}`
    ).slice(0, SAVED_STANDING_LIMITS.maxNotesLen),
    lastUpdated: now,
    synced: false,
    bestOf: tournament.bestOf,
    sourceTournamentId: tournament.id,
    sourceCreatedAt: tournament.createdAt,
    totalPlayers: players.length,
    totalMatches: matches.length,
    completedMatches: completedMatches.length,
    totalRallyPoints,
    avgRallyPerMatch,
    champion: standings[0]?.name,
    runnerUp: standings[1]?.name,
    thirdPlace: standings[2]?.name,
    scoringRule: {
      pointsPerWin: winPts,
      pointsPerLoss: lossPts,
      pointsPerDraw: drawPts,
      pointsPerForfeit: forfeitPts,
      pointCalculationMode: calcMode,
      pointsPerSetWon: ptsPerSet,
      winBonusPoints: winBonus,
      tieBreakerRule: tieRule,
    },
    tags,
    duos,
    matchHistory,
    awards: awards.slice(0, SAVED_STANDING_LIMITS.maxAwards),
  };
}

export async function archiveTournamentToDb(
  tournamentId: number,
  options?: { notes?: string; preferUpdateExisting?: boolean }
): Promise<{ id: number; updated: boolean; record: Omit<SavedStanding, 'id'> }> {
  const tournament = await db.tournaments.get(tournamentId);
  if (!tournament) throw new Error('Tournament not found.');
  const [players, matches, preRegistered] = await Promise.all([
    db.players.where('tournamentId').equals(tournamentId).toArray(),
    db.matches.where('tournamentId').equals(tournamentId).toArray(),
    db.preRegisteredPlayers.toArray(),
  ]);

  const record = buildDetailedSavedStanding(tournament, players, matches, preRegistered, {
    notes: options?.notes,
  });

  if (options?.preferUpdateExisting !== false) {
    const existingBySource = await db.savedStandings
      .filter((s) => s.sourceTournamentId === tournamentId || s.tournamentName === tournament.name)
      .first();
    if (existingBySource?.id != null) {
      await db.savedStandings.update(existingBySource.id, {
        ...record,
        synced: false,
        lastUpdated: Date.now(),
      });
      return { id: existingBySource.id, updated: true, record };
    }
  }

  const newId = (await db.savedStandings.add({
    ...record,
    synced: false,
    lastUpdated: Date.now(),
  })) as number;

  return { id: newId, updated: false, record };
}

/**
 * Guarantees every SavedStanding written to Firestore satisfies the blueprint
 * & firestore.rules volumetric bounds.
 */
export function sanitizeSavedStandingForFirestore(
  s: SavedStanding,
  uid: string,
  syncTime: number
): Record<string, any> {
  const cleanType =
    s.type === 'single_elimination' || s.type === 'american_doubles' || s.type === 'round_robin'
      ? s.type
      : 'round_robin';

  const result: Record<string, any> = {
    ...s,
    tournamentName: String(s.tournamentName || 'Untitled Event').trim().slice(0, SAVED_STANDING_LIMITS.maxNameLen),
    sport: String(s.sport || 'General').trim().slice(0, SAVED_STANDING_LIMITS.maxSportLen),
    type: cleanType,
    completedAt: typeof s.completedAt === 'number' && Number.isFinite(s.completedAt) ? s.completedAt : syncTime,
    standings: Array.isArray(s.standings) ? s.standings.slice(0, SAVED_STANDING_LIMITS.maxStandings) : [],
    uid,
    lastUpdated: s.lastUpdated || syncTime,
    synced: true,
  };

  if (s.notes != null) {
    result.notes = String(s.notes).slice(0, SAVED_STANDING_LIMITS.maxNotesLen);
  }
  if (Array.isArray(s.duos)) {
    result.duos = s.duos.slice(0, SAVED_STANDING_LIMITS.maxDuos);
  }
  if (Array.isArray(s.matchHistory)) {
    result.matchHistory = s.matchHistory.slice(0, SAVED_STANDING_LIMITS.maxMatchHistory);
  }
  if (Array.isArray(s.awards)) {
    result.awards = s.awards.slice(0, SAVED_STANDING_LIMITS.maxAwards);
  }

  return result;
}
