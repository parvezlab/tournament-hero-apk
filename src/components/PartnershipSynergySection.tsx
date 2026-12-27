import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Flame,
  Info,
  LayoutGrid,
  Loader2,
  Search,
  Share2,
  Shield,
  Sparkles,
  Table2,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { format } from 'date-fns';
import type { Match, Player } from '../db';
import { cn } from '../lib/utils';
import {
  copyTextSafely,
  downloadPartnershipsExcel,
  formatPartnershipsAsText,
  formatPartnershipsAsTSV,
  renderPartnershipsPosterBlob,
  triggerBlobDownload,
  type PartnershipExportRow,
  type PartnershipMatchDetail,
} from '../lib/standingsExport';

function formatSigned(val: number): string {
  return val > 0 ? `+${val}` : `${val}`;
}

function formatRatio(won: number, lost: number): string {
  if (won === 0 && lost === 0) return '—';
  if (lost === 0) return 'MAX';
  return (won / lost).toFixed(2);
}

export type PartnershipRankingMode = 'rpd_first' | 'sd_first';

const PARTNERSHIP_MODE_STORAGE_KEY = 'th_partnership_ranking_mode_v1';

export function loadPartnershipRankingMode(): PartnershipRankingMode {
  try {
    const saved = localStorage.getItem(PARTNERSHIP_MODE_STORAGE_KEY);
    if (saved === 'sd_first' || saved === 'rpd_first') return saved;
  } catch {
    // ignore storage errors
  }
  return 'rpd_first';
}

export function savePartnershipRankingMode(mode: PartnershipRankingMode): void {
  try {
    localStorage.setItem(PARTNERSHIP_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function computePartnerships(
  players: Player[],
  matches: Match[],
  rankingMode: PartnershipRankingMode = 'rpd_first'
): PartnershipExportRow[] {
  const playerMap = new Map<number, string>();
  players.forEach(p => {
    if (p.id !== undefined) playerMap.set(p.id, p.name);
  });

  const list: Omit<PartnershipExportRow, 'rank'>[] = [];

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const p1 = players[i];
      const p2 = players[j];
      if (!p1.id || !p2.id) continue;

      let played = 0;
      let pending = 0;
      let wins = 0;
      let losses = 0;
      let draws = 0;
      let setsFor = 0;
      let setsAgainst = 0;
      let rallyFor = 0;
      let rallyAgainst = 0;
      let cleanSweeps = 0;
      let clutchWins = 0;
      let closeLosses = 0;

      const duoMatches = matches
        .filter(m => {
          const inTeam1 =
            (m.player1Id === p1.id && m.player1PartnerId === p2.id) ||
            (m.player1Id === p2.id && m.player1PartnerId === p1.id);
          const inTeam2 =
            (m.player2Id === p1.id && m.player2PartnerId === p2.id) ||
            (m.player2Id === p2.id && m.player2PartnerId === p1.id);
          return inTeam1 || inTeam2;
        })
        .sort(
          (a, b) =>
            (a.playedAt || a.lastUpdated || a.matchOrder || 0) -
            (b.playedAt || b.lastUpdated || b.matchOrder || 0)
        );

      if (duoMatches.length === 0) continue;

      const chronoResults: ('W' | 'L' | 'D')[] = [];
      const matchDetails: PartnershipMatchDetail[] = [];

      duoMatches.forEach(m => {
        const inTeam1 =
          (m.player1Id === p1.id && m.player1PartnerId === p2.id) ||
          (m.player1Id === p2.id && m.player1PartnerId === p1.id);

        const oppIds = inTeam1
          ? [m.player2Id, m.player2PartnerId].filter((id): id is number => Boolean(id))
          : [m.player1Id, m.player1PartnerId].filter((id): id is number => Boolean(id));
        const opponentNames =
          oppIds.length > 0 ? oppIds.map(id => playerMap.get(id) || 'TBD').join(' + ') : 'TBD';

        if (m.status !== 'completed') {
          pending++;
          matchDetails.push({
            matchId: m.id,
            round: m.round || 1,
            opponentNames,
            scoreText: 'vs',
            setScoresText: 'Upcoming',
            result: 'PENDING',
            rallyFor: 0,
            rallyAgainst: 0,
            isCleanSweep: false,
            isClutch: false,
          });
          return;
        }

        played++;
        const mySets = inTeam1 ? m.score1 : m.score2;
        const oppSets = inTeam1 ? m.score2 : m.score1;
        const t1Won =
          m.score1 > m.score2 ||
          (m.winnerId !== null && (m.winnerId === m.player1Id || m.winnerId === m.player1PartnerId));
        const t2Won =
          m.score2 > m.score1 ||
          (m.winnerId !== null && (m.winnerId === m.player2Id || m.winnerId === m.player2PartnerId));
        const won = (inTeam1 && t1Won) || (!inTeam1 && t2Won);
        const lost = (inTeam1 && t2Won) || (!inTeam1 && t1Won);
        const isDraw = !won && !lost && m.winnerId === null && m.score1 === m.score2;

        setsFor += mySets;
        setsAgainst += oppSets;

        let mrFor = 0;
        let mrAgainst = 0;
        const setParts: string[] = [];
        if (m.sets && m.sets.length > 0) {
          m.sets.forEach(s => {
            const rf = inTeam1 ? s.s1 : s.s2;
            const ra = inTeam1 ? s.s2 : s.s1;
            mrFor += rf;
            mrAgainst += ra;
            setParts.push(`${rf}-${ra}`);
          });
        } else {
          mrFor = mySets * 11;
          mrAgainst = oppSets * 11;
        }
        rallyFor += mrFor;
        rallyAgainst += mrAgainst;

        const mRallyDiff = mrFor - mrAgainst;
        const isClutch =
          won &&
          ((oppSets > 0 && mySets - oppSets === 1) ||
            (oppSets === 0 && !m.isForfeit && mRallyDiff > 0 && mRallyDiff <= 2));
        const isCleanSweep = won && oppSets === 0 && mySets > 0 && !m.isForfeit && !isClutch;
        const isCloseLoss =
          lost &&
          ((mySets > 0 && oppSets - mySets === 1) ||
            (mySets === 0 && mRallyDiff < 0 && Math.abs(mRallyDiff) <= 2));

        if (won) {
          wins++;
          chronoResults.push('W');
          if (isCleanSweep) cleanSweeps++;
          if (isClutch) clutchWins++;
        } else if (lost) {
          losses++;
          chronoResults.push('L');
          if (isCloseLoss) closeLosses++;
        } else if (isDraw) {
          draws++;
          chronoResults.push('D');
        }

        matchDetails.push({
          matchId: m.id,
          round: m.round || 1,
          opponentNames,
          scoreText: `${mySets}-${oppSets}`,
          setScoresText: setParts.length > 0 ? setParts.join(', ') : m.isForfeit ? 'Walkover' : '—',
          result: won ? 'W' : isDraw ? 'D' : 'L',
          rallyFor: mrFor,
          rallyAgainst: mrAgainst,
          isCleanSweep,
          isClutch,
          isForfeit: Boolean(m.isForfeit),
        });
      });

      if (played === 0) continue;

      const winRate = Math.round((wins / played) * 100);
      const setDiff = setsFor - setsAgainst;
      const rallyDiff = rallyFor - rallyAgainst;
      const avgRallyDiff = rallyDiff / played;
      const avgPointsFor = rallyFor / played;

      // Balanced Synergy Rating (0-100):
      // 1) Win% component: up to 55 pts
      // 2) Dominance (Avg RPD): up to 25 pts (centered around 0)
      // 3) Sample Confidence (matches played): up to 12 pts (reaches max at 4+ matches)
      // 4) Clean Sweeps / Clutch bonus: up to 8 pts
      const winPart = (winRate / 100) * 55;
      const domPart = Math.max(0, Math.min(25, 12.5 + avgRallyDiff * 1.4));
      const confPart = Math.min(12, played * 3);
      const bonusPart = Math.min(8, cleanSweeps * 3 + clutchWins * 2);
      const synergyRating = Math.round(Math.min(100, Math.max(5, winPart + domPart + confPart + bonusPart)));

      let tier: PartnershipExportRow['tier'] = 'C-TIER';
      if (played < 2 && winRate === 100) tier = 'NEW';
      else if (synergyRating >= 80 && winRate >= 65) tier = 'S-TIER';
      else if (synergyRating >= 65 && winRate >= 50) tier = 'A-TIER';
      else if (synergyRating >= 50) tier = 'B-TIER';
      else tier = 'C-TIER';

      let streakType: 'W' | 'L' | 'D' | 'NONE' = 'NONE';
      let streakCount = 0;
      if (chronoResults.length > 0) {
        streakType = chronoResults[chronoResults.length - 1];
        for (let k = chronoResults.length - 1; k >= 0; k--) {
          if (chronoResults[k] === streakType) streakCount++;
          else break;
        }
      }

      const synergyBreakdown = `Win ${Math.round(winPart)}/55 + Dom ${Math.round(domPart)}/25 + Exp ${Math.round(confPart)}/12 + Bonus ${Math.round(bonusPart)}/8`;

      list.push({
        p1Id: p1.id,
        p2Id: p2.id,
        p1Name: p1.name,
        p2Name: p2.name,
        played,
        pending,
        wins,
        losses,
        draws,
        winRate,
        setsFor,
        setsAgainst,
        setDiff,
        setRatio: formatRatio(setsFor, setsAgainst),
        rallyFor,
        rallyAgainst,
        rallyDiff,
        rallyRatio: formatRatio(rallyFor, rallyAgainst),
        avgRallyDiff,
        avgPointsFor,
        cleanSweeps,
        clutchWins,
        closeLosses,
        streakLabel: streakType === 'NONE' ? '—' : `${streakType}${streakCount}`,
        streakType,
        streakCount,
        last5: chronoResults.slice(-5),
        synergyRating,
        tier,
        synergyBreakdown,
        matches: matchDetails,
      });
    }
  }

  // Compute leave-one-out player totals for non-circular Chemistry Lift calculation
  const playerTotals = new Map<number, { rpd: number; played: number }>();
  list.forEach(item => {
    if (item.p1Id !== undefined) {
      const t = playerTotals.get(item.p1Id) || { rpd: 0, played: 0 };
      t.rpd += item.rallyDiff;
      t.played += item.played;
      playerTotals.set(item.p1Id, t);
    }
    if (item.p2Id !== undefined) {
      const t = playerTotals.get(item.p2Id) || { rpd: 0, played: 0 };
      t.rpd += item.rallyDiff;
      t.played += item.played;
      playerTotals.set(item.p2Id, t);
    }
  });

  // Track each player's best partner according to active Ranking Mode:
  // - rpd_first: Wins → Win% → Rally Diff (RPD) → Set Diff (SD) → Rally For → Played → Synergy
  // - sd_first:  Wins → Win% → Set Diff (SD) → Rally Diff (RPD) → Rally For → Played → Synergy
  const compareByOfficial = (a: Omit<PartnershipExportRow, 'rank'>, b: Omit<PartnershipExportRow, 'rank'>) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    if (rankingMode === 'sd_first') {
      if (b.setDiff !== a.setDiff) return b.setDiff - a.setDiff;
      if (b.rallyDiff !== a.rallyDiff) return b.rallyDiff - a.rallyDiff;
    } else {
      if (b.rallyDiff !== a.rallyDiff) return b.rallyDiff - a.rallyDiff;
      if (b.setDiff !== a.setDiff) return b.setDiff - a.setDiff;
    }
    if (b.rallyFor !== a.rallyFor) return b.rallyFor - a.rallyFor;
    if (b.played !== a.played) return b.played - a.played;
    return b.synergyRating - a.synergyRating;
  };

  const bestPartnerOf = new Map<number, number>();
  const playerIds = Array.from(playerTotals.keys());
  playerIds.forEach(pid => {
    const myDuos = list.filter(item => item.p1Id === pid || item.p2Id === pid).sort(compareByOfficial);
    if (myDuos.length > 0) {
      const best = myDuos[0];
      const partnerId = best.p1Id === pid ? best.p2Id : best.p1Id;
      if (partnerId !== undefined) bestPartnerOf.set(pid, partnerId);
    }
  });

  const enriched = list.map(item => {
    const totalRallies = item.rallyFor + item.rallyAgainst;
    const pointSharePct = totalRallies > 0 ? Math.round((item.rallyFor / totalRallies) * 1000) / 10 : 50;

    // Non-circular Chemistry Lift:
    // Compares this duo's Avg RPD against each player's Avg RPD with ALL OTHER partners.
    // Positive lift = true synergy above solo baseline (filters out strong solo-player carry bias).
    const t1 = item.p1Id !== undefined ? playerTotals.get(item.p1Id) : undefined;
    const t2 = item.p2Id !== undefined ? playerTotals.get(item.p2Id) : undefined;
    const lifts: number[] = [];
    if (t1 && t1.played > item.played) {
      const otherAvg1 = (t1.rpd - item.rallyDiff) / (t1.played - item.played);
      lifts.push(item.avgRallyDiff - otherAvg1);
    }
    if (t2 && t2.played > item.played) {
      const otherAvg2 = (t2.rpd - item.rallyDiff) / (t2.played - item.played);
      lifts.push(item.avgRallyDiff - otherAvg2);
    }
    const chemistryLift =
      lifts.length > 0
        ? Math.round((lifts.reduce((a, b) => a + b, 0) / lifts.length) * 10) / 10
        : Math.round(item.avgRallyDiff * 10) / 10;

    const isMutualBest =
      item.p1Id !== undefined &&
      item.p2Id !== undefined &&
      bestPartnerOf.get(item.p1Id) === item.p2Id &&
      bestPartnerOf.get(item.p2Id) === item.p1Id;

    return {
      ...item,
      pointSharePct,
      chemistryLift,
      isMutualBest,
    };
  });

  // Official ranking order (matches original Tournament Hero standard + clean tie-breakers):
  // 1. Most Wins → 2. Highest Win% → 3. Best Rally Diff → 4. Set Diff → 5. Rally For → 6. Most Played → 7. Synergy Score
  const sorted = enriched.sort(compareByOfficial);

  return sorted.map((item, idx) => ({ rank: idx + 1, ...item }));
}

function getDuoEdgeReason(
  first: PartnershipExportRow,
  second: PartnershipExportRow | undefined,
  rankingMode: PartnershipRankingMode
): string {
  if (!second) return 'Sole completed duo so far';
  if (first.wins !== second.wins) return `+${first.wins - second.wins} more win${first.wins - second.wins > 1 ? 's' : ''}`;
  if (first.winRate !== second.winRate) return `+${first.winRate - second.winRate}% higher win rate`;
  if (rankingMode === 'sd_first') {
    if (first.setDiff !== second.setDiff) return `+${first.setDiff - second.setDiff} better set diff (SD)`;
    if (first.rallyDiff !== second.rallyDiff) return `+${first.rallyDiff - second.rallyDiff} better rally diff (RPD)`;
  } else {
    if (first.rallyDiff !== second.rallyDiff) return `+${first.rallyDiff - second.rallyDiff} better rally diff (RPD)`;
    if (first.setDiff !== second.setDiff) return `+${first.setDiff - second.setDiff} better set diff (SD)`;
  }
  if (first.rallyFor !== second.rallyFor) return `+${first.rallyFor - second.rallyFor} more rally pts scored`;
  if (first.played !== second.played) return `${first.played - second.played} more match${first.played - second.played > 1 ? 'es' : ''} played`;
  if (first.synergyRating !== second.synergyRating) return `+${first.synergyRating - second.synergyRating} higher synergy score`;
  return 'Dead-even on all stats';
}

function getTierStyles(tier: PartnershipExportRow['tier'], isPrint?: boolean): string {
  switch (tier) {
    case 'S-TIER':
      return isPrint
        ? 'bg-yellow-100 text-yellow-900 border-yellow-400'
        : 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40';
    case 'A-TIER':
      return isPrint
        ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'B-TIER':
      return isPrint
        ? 'bg-blue-100 text-blue-900 border-blue-300'
        : 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    case 'C-TIER':
      return isPrint
        ? 'bg-amber-100 text-amber-900 border-amber-300'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    default:
      return isPrint
        ? 'bg-gray-100 text-gray-700 border-gray-300'
        : 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30';
  }
}

type PartnerSortKey = 'official' | 'chemistry' | 'pointShare' | 'synergy' | 'winRate' | 'wins' | 'setDiff' | 'rallyDiff' | 'avgRallyDiff' | 'played' | 'sweeps';

export function PartnershipSynergySection({
  players,
  matches,
  isPrint,
  tournamentName = 'Tournament',
}: {
  players: Player[];
  matches: Match[];
  isPrint?: boolean;
  tournamentName?: string;
}) {
  const [rankingMode, setRankingMode] = useState<PartnershipRankingMode>(() => loadPartnershipRankingMode());
  const [sortBy, setSortBy] = useState<PartnerSortKey>('official');
  const [minMatches, setMinMatches] = useState<1 | 2 | 3>(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) return 'cards';
    return 'table';
  });
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [showMissingPairs, setShowMissingPairs] = useState(false);
  const [showMatrix, setShowMatrix] = useState(() => players.length <= 8);
  const [isExporting, setIsExporting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [posterTheme, setPosterTheme] = useState<'epic' | 'print'>(isPrint ? 'print' : 'epic');
  const [posterPreview, setPosterPreview] = useState<{
    url: string;
    blob: Blob;
    fileName: string;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (posterPreview?.url) URL.revokeObjectURL(posterPreview.url);
    };
  }, [posterPreview?.url]);

  const handleChangeRankingMode = (next: PartnershipRankingMode) => {
    setRankingMode(next);
    savePartnershipRankingMode(next);
    setSortBy('official');
  };

  const allPartnerships = useMemo(
    () => computePartnerships(players, matches, rankingMode),
    [players, matches, rankingMode]
  );

  const pairCoverage = useMemo(() => {
    const validPlayers = players.filter(p => p.id !== undefined);
    const totalPossible = (validPlayers.length * (validPlayers.length - 1)) / 2;
    const makePairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

    const scheduledKeys = new Set<string>();
    const completedKeys = new Set<string>();
    matches.forEach(m => {
      const pairsInMatch: [number | null | undefined, number | null | undefined][] = [
        [m.player1Id, m.player1PartnerId],
        [m.player2Id, m.player2PartnerId],
      ];
      pairsInMatch.forEach(([a, b]) => {
        if (a && b && a !== b) {
          const k = makePairKey(a, b);
          scheduledKeys.add(k);
          if (m.status === 'completed') completedKeys.add(k);
        }
      });
    });

    const missingPairs: string[] = [];
    for (let i = 0; i < validPlayers.length; i++) {
      for (let j = i + 1; j < validPlayers.length; j++) {
        const p1 = validPlayers[i];
        const p2 = validPlayers[j];
        if (!p1.id || !p2.id) continue;
        if (!scheduledKeys.has(makePairKey(p1.id, p2.id))) {
          missingPairs.push(`${p1.name} + ${p2.name}`);
        }
      }
    }

    return {
      totalPossible,
      scheduledCount: scheduledKeys.size,
      completedCount: completedKeys.size,
      missingPairs,
      allScheduled: totalPossible > 0 && scheduledKeys.size >= totalPossible,
      allCompleted: totalPossible > 0 && completedKeys.size >= totalPossible,
    };
  }, [players, matches]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(prev => (prev === msg ? null : prev)), 2800);
  };

  const filteredSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPartnerships
      .filter(p => p.played >= minMatches)
      .filter(p => {
        if (!q) return true;
        return (
          p.p1Name.toLowerCase().includes(q) ||
          p.p2Name.toLowerCase().includes(q) ||
          p.tier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'synergy': return b.synergyRating - a.synergyRating || b.wins - a.wins || b.winRate - a.winRate || b.rallyDiff - a.rallyDiff;
          case 'chemistry': return (b.chemistryLift ?? -999) - (a.chemistryLift ?? -999) || b.winRate - a.winRate || b.rallyDiff - a.rallyDiff;
          case 'pointShare': return (b.pointSharePct ?? 0) - (a.pointSharePct ?? 0) || b.wins - a.wins || b.rallyDiff - a.rallyDiff;
          case 'winRate': return b.winRate - a.winRate || b.wins - a.wins || b.rallyDiff - a.rallyDiff;
          case 'wins': return b.wins - a.wins || b.winRate - a.winRate || b.rallyDiff - a.rallyDiff;
          case 'setDiff': return b.setDiff - a.setDiff || b.rallyDiff - a.rallyDiff || b.winRate - a.winRate;
          case 'rallyDiff': return b.rallyDiff - a.rallyDiff || b.setDiff - a.setDiff || b.winRate - a.winRate;
          case 'avgRallyDiff': return b.avgRallyDiff - a.avgRallyDiff || b.played - a.played;
          case 'played': return b.played - a.played || b.wins - a.wins;
          case 'sweeps': return b.cleanSweeps - a.cleanSweeps || b.wins - a.wins;
          default: return a.rank - b.rank;
        }
      });
  }, [allPartnerships, minMatches, searchQuery, sortBy]);

  const partnerMatrix = useMemo(() => {
    const validPlayers = players.filter(p => p.id !== undefined);
    const duoMap = new Map<string, PartnershipExportRow>();
    const makeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    allPartnerships.forEach(d => {
      if (d.p1Id !== undefined && d.p2Id !== undefined) {
        duoMap.set(makeKey(d.p1Id, d.p2Id), d);
      }
    });

    const bestPartnerByPlayer = new Map<number, { partnerId: number; partnerName: string; duo: PartnershipExportRow }>();
    validPlayers.forEach(p => {
      if (p.id === undefined) return;
      const myDuos = allPartnerships.filter(d => d.p1Id === p.id || d.p2Id === p.id);
      if (myDuos.length > 0) {
        const best = myDuos[0]; // already sorted by Official Rank
        const partnerId = best.p1Id === p.id ? best.p2Id! : best.p1Id!;
        const partnerName = best.p1Id === p.id ? best.p2Name : best.p1Name;
        bestPartnerByPlayer.set(p.id, { partnerId, partnerName, duo: best });
      }
    });

    return { validPlayers, duoMap, makeKey, bestPartnerByPlayer };
  }, [players, allPartnerships]);

  if (allPartnerships.length === 0) return null;

  const topDuo = allPartnerships[0];
  const secondDuo = allPartnerships[1];
  const topEdgeReason = getDuoEdgeReason(topDuo, secondDuo, rankingMode);
  const topLiftDuo = [...allPartnerships].sort(
    (a, b) => (b.chemistryLift ?? -999) - (a.chemistryLift ?? -999) || b.winRate - a.winRate || b.rallyDiff - a.rallyDiff
  )[0];
  const liftDiffersFromTop =
    topLiftDuo &&
    !(topLiftDuo.p1Id === topDuo.p1Id && topLiftDuo.p2Id === topDuo.p2Id) &&
    (topLiftDuo.chemistryLift ?? 0) > (topDuo.chemistryLift ?? 0);
  const mostDominant = [...allPartnerships].sort((a, b) => b.avgRallyDiff - a.avgRallyDiff || b.rallyDiff - a.rallyDiff)[0];
  const mostPlayed = [...allPartnerships].sort((a, b) => b.played - a.played || b.wins - a.wins)[0];
  const clutchKing = [...allPartnerships].sort(
    (a, b) => b.cleanSweeps * 2 + b.clutchWins - (a.cleanSweeps * 2 + a.clutchWins) || b.winRate - a.winRate
  )[0];

  const generatePartnershipsPoster = async (
    overrideMode?: PartnershipRankingMode,
    overrideTheme?: 'epic' | 'print'
  ) => {
    const modeToUse = overrideMode ?? rankingMode;
    const themeToUse = overrideTheme ?? posterTheme;
    const rowsForPoster =
      overrideMode && overrideMode !== rankingMode
        ? computePartnerships(players, matches, modeToUse)
        : filteredSorted.length > 0
          ? filteredSorted
          : allPartnerships;
    return renderPartnershipsPosterBlob(
      rowsForPoster,
      tournamentName,
      themeToUse,
      format(new Date(), 'MMM d, yyyy • h:mm a'),
      { rankingModeLabel: modeToUse === 'sd_first' ? 'Set Diff First' : 'RPD First' }
    );
  };

  const handleExportPNG = async (action: 'share' | 'download' | 'preview' | 'copy-image') => {
    setIsExporting(true);
    try {
      const result = await generatePartnershipsPoster();
      if (action === 'preview') {
        if (posterPreview?.url) URL.revokeObjectURL(posterPreview.url);
        setPosterPreview({
          url: URL.createObjectURL(result.blob),
          blob: result.blob,
          fileName: result.fileName,
          width: result.width,
          height: result.height,
        });
        return;
      }
      if (action === 'download') {
        triggerBlobDownload(result.blob, result.fileName);
        notify('পার্টনারশিপ PNG সেভ হয়েছে (Zero Crop)।');
        return;
      }
      if (action === 'copy-image') {
        try {
          if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': result.blob })]);
            notify('পার্টনারশিপ PNG ইমেজ কপি হয়েছে!');
            return;
          }
          throw new Error('Clipboard image unsupported');
        } catch {
          triggerBlobDownload(result.blob, result.fileName);
          notify('ব্রাউজারে ইমেজ কপি সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
        }
        return;
      }
      const file = new File([result.blob], result.fileName, { type: 'image/png' });
      try {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${tournamentName} - Partnership Synergy`,
          });
          return;
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
      triggerBlobDownload(result.blob, result.fileName);
      notify('শেয়ার সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
    } catch {
      notify('PNG তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setIsExporting(false);
    }
  };

  const refreshPosterPreview = async (
    nextMode: PartnershipRankingMode,
    nextTheme: 'epic' | 'print'
  ) => {
    if (nextMode !== rankingMode) {
      setRankingMode(nextMode);
      savePartnershipRankingMode(nextMode);
      setSortBy('official');
    }
    setPosterTheme(nextTheme);
    if (!posterPreview) return;
    setIsExporting(true);
    try {
      const result = await generatePartnershipsPoster(nextMode, nextTheme);
      URL.revokeObjectURL(posterPreview.url);
      setPosterPreview({
        url: URL.createObjectURL(result.blob),
        blob: result.blob,
        fileName: result.fileName,
        width: result.width,
        height: result.height,
      });
    } catch {
      notify('প্রিভিউ আপডেট করতে সমস্যা হয়েছে।');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyText = async () => {
    const ok = await copyTextSafely(
      formatPartnershipsAsText(filteredSorted.length > 0 ? filteredSorted : allPartnerships, tournamentName)
    );
    notify(ok ? 'পার্টনারশিপ রিপোর্ট টেক্সট কপি হয়েছে!' : 'কপি করা যায়নি।');
  };

  const handleCopyTSV = async () => {
    const ok = await copyTextSafely(
      formatPartnershipsAsTSV(filteredSorted.length > 0 ? filteredSorted : allPartnerships, tournamentName)
    );
    notify(ok ? 'Excel/Sheets (TSV) কপি হয়েছে!' : 'কপি করা যায়নি।');
  };

  const renderMatchHistory = (p: PartnershipExportRow) => (
    <div
      className={cn(
        'p-3.5 space-y-3 border-t text-left',
        isPrint ? 'bg-gray-50 border-gray-200 text-black' : 'bg-[#0C0D10] border-[#2A2B2F]'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-mono text-[#8E9299]">
          <Info size={12} className="text-[#F27D26]" />
          <span>Synergy Formula:</span>
          <strong className={isPrint ? 'text-black' : 'text-amber-300'}>{p.synergyBreakdown}</strong>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span>Set Ratio: <strong className={isPrint ? 'text-black' : 'text-amber-400'}>{p.setRatio}</strong></span>
          <span>Rally Ratio: <strong className={isPrint ? 'text-black' : 'text-blue-400'}>{p.rallyRatio}</strong></span>
          <span>Avg Pts: <strong className={isPrint ? 'text-black' : 'text-white'}>{p.avgPointsFor.toFixed(1)}</strong></span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {p.matches.map((m, i) => (
          <div
            key={`${m.matchId ?? i}`}
            className={cn(
              'rounded-xl px-3 py-2 border flex items-center justify-between gap-2',
              m.result === 'PENDING'
                ? isPrint ? 'bg-white border-dashed border-gray-300' : 'bg-[#151619]/60 border-dashed border-[#2A2B2F]'
                : isPrint ? 'bg-white border-gray-200' : 'bg-[#151619] border-[#2A2B2F]'
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'w-5 h-5 rounded text-[10px] font-mono font-black flex items-center justify-center shrink-0',
                    m.result === 'W'
                      ? 'bg-green-500/20 text-green-400'
                      : m.result === 'L'
                        ? 'bg-red-500/20 text-red-400'
                        : m.result === 'D'
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-[#2A2B2F] text-[#8E9299]'
                  )}
                >
                  {m.result === 'PENDING' ? '•' : m.result}
                </span>
                <span className={cn('text-xs font-bold truncate', isPrint ? 'text-black' : 'text-white')}>
                  vs {m.opponentNames}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px] font-mono text-[#8E9299]">
                <span>R{m.round}</span>
                <span>• {m.setScoresText}</span>
                {m.isCleanSweep && <span className="text-amber-400 font-bold">SWEEP</span>}
                {m.isClutch && <span className="text-purple-400 font-bold">CLUTCH</span>}
              </div>
            </div>
            <span
              className={cn(
                'text-xs font-mono font-black shrink-0',
                m.result === 'W' ? 'text-green-400' : m.result === 'L' ? 'text-red-400' : 'text-[#8E9299]'
              )}
            >
              {m.scoreText}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'rounded-3xl border p-4 sm:p-6 space-y-4 transition-colors',
        isPrint ? 'bg-white border-gray-300 text-black' : 'bg-[#151619] border-[#2A2B2F] text-white'
      )}
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b pb-3.5 border-gray-200/20">
        <div>
          <h3 className="text-sm sm:text-base font-black italic uppercase tracking-tight flex items-center gap-2 text-[#F27D26]">
            <Users size={18} /> American Doubles Partnership Analytics
          </h3>
          <p className="text-[11px] text-[#8E9299] mt-0.5">
            কোন জুটি সবচেয়ে শক্তিশালী, ডমিন্যান্ট ও ক্ল্যাচ পারফরমার তা এক নজরে তুলনা করুন ({allPartnerships.length} টি জুটি)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 no-print">
          {toastMsg && (
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
              <Check size={11} /> {toastMsg}
            </span>
          )}
          <button
            onClick={() => handleExportPNG('preview')}
            disabled={isExporting}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 disabled:opacity-60',
              isPrint ? 'bg-gray-100 border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white hover:bg-[#2A2B2F]'
            )}
            title="পার্টনারশিপ টেবিলের PNG ইমেজ প্রিভিউ"
          >
            {isExporting ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} className="text-[#F27D26]" />}
            Image
          </button>
          <button
            onClick={() => handleExportPNG('share')}
            disabled={isExporting}
            className="h-8 px-2.5 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 disabled:opacity-60"
          >
            {isExporting ? <Loader2 size={12} className="animate-spin" /> : <Share2 size={12} />} Share PNG
          </button>
          <button
            onClick={() => handleExportPNG('download')}
            disabled={isExporting}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1',
              isPrint ? 'bg-gray-100 border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white hover:bg-[#2A2B2F]'
            )}
          >
            <Download size={12} /> PNG
          </button>
          <button
            onClick={handleCopyText}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1',
              isPrint ? 'bg-gray-100 border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white hover:bg-[#2A2B2F]'
            )}
          >
            <Copy size={12} /> Text
          </button>
          <button
            onClick={handleCopyTSV}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1',
              isPrint ? 'bg-gray-100 border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white hover:bg-[#2A2B2F]'
            )}
          >
            <Table2 size={12} /> TSV
          </button>
          <button
            onClick={() => {
              downloadPartnershipsExcel(allPartnerships, tournamentName);
              notify('Partnerships Excel ডাউনলোড হয়েছে!');
            }}
            className={cn(
              'h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 text-emerald-400',
              isPrint ? 'bg-gray-100 border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F] hover:bg-[#2A2B2F]'
            )}
          >
            <FileSpreadsheet size={12} /> Excel
          </button>
        </div>
      </div>

      {/* Ranking Mode Toggle: RPD First vs Set Diff First */}
      <div
        className={cn(
          'rounded-2xl border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2',
          isPrint ? 'bg-gray-50 border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F]'
        )}
      >
        <div className="flex items-center gap-2 text-[11px]">
          <Sparkles size={13} className="text-[#F27D26] shrink-0" />
          <span className={cn('font-bold uppercase tracking-wider font-mono text-[10px]', isPrint ? 'text-gray-700' : 'text-[#8E9299]')}>
            Tie-Break Rule:
          </span>
          <span className={cn('text-[11px]', isPrint ? 'text-gray-700' : 'text-[#D1D5DB]')}>
            {rankingMode === 'rpd_first'
              ? 'জয় সমান হলে পয়েন্ট ব্যবধান (RPD) আগে'
              : 'জয় সমান হলে সেট ব্যবধান (SD) আগে'}
          </span>
        </div>
        <div className={cn('no-print inline-flex p-0.5 rounded-xl border self-start sm:self-auto', isPrint ? 'bg-gray-100 border-gray-300' : 'bg-[#151619] border-[#2A2B2F]')}>
          <button
            type="button"
            onClick={() => handleChangeRankingMode('rpd_first')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap',
              rankingMode === 'rpd_first'
                ? 'bg-[#F27D26] text-white shadow'
                : 'text-[#8E9299] hover:text-white'
            )}
          >
            RPD First
          </button>
          <button
            type="button"
            onClick={() => handleChangeRankingMode('sd_first')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap',
              rankingMode === 'sd_first'
                ? 'bg-sky-500 text-white shadow'
                : 'text-[#8E9299] hover:text-white'
            )}
          >
            Set Diff First
          </button>
        </div>
      </div>

      {/* Unique Pair Coverage Bar */}
      {pairCoverage.totalPossible > 0 && (
        <div
          className={cn(
            'rounded-2xl border p-3 space-y-2',
            pairCoverage.allScheduled
              ? isPrint ? 'bg-emerald-50 border-emerald-200' : 'bg-emerald-500/5 border-emerald-500/25'
              : isPrint ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/5 border-amber-500/25'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={cn('font-bold flex items-center gap-1', pairCoverage.allScheduled ? 'text-emerald-400' : 'text-amber-400')}>
                <Users size={13} />
                Pair Coverage: {pairCoverage.scheduledCount}/{pairCoverage.totalPossible} scheduled
              </span>
              <span className="text-[#8E9299] font-mono text-[10px]">
                • Completed: <strong className={isPrint ? 'text-black' : 'text-white'}>{pairCoverage.completedCount}/{pairCoverage.totalPossible}</strong>
              </span>
              {pairCoverage.allScheduled ? (
                <span className="text-[10px] font-bold text-emerald-400">
                  (সকল খেলোয়াড় সবার সাথে জোড়া হয়েছে)
                </span>
              ) : (
                <span className="text-[10px] font-bold text-amber-400">
                  ({pairCoverage.missingPairs.length} টি জুটির ম্যাচ বাকি/বাদ পড়েছে)
                </span>
              )}
            </div>
            {pairCoverage.missingPairs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMissingPairs(v => !v)}
                className="no-print text-[10px] font-bold underline text-amber-400 hover:text-amber-300"
              >
                {showMissingPairs ? 'Hide missing pairs' : 'Show missing pairs'}
              </button>
            )}
          </div>
          <div className={cn('w-full h-1.5 rounded-full overflow-hidden', isPrint ? 'bg-gray-200' : 'bg-[#0A0A0A]')}>
            <div
              className={cn(
                'h-full rounded-full transition-all',
                pairCoverage.allCompleted ? 'bg-emerald-400' : 'bg-gradient-to-r from-[#F27D26] to-amber-400'
              )}
              style={{ width: `${Math.min(100, Math.round((pairCoverage.completedCount / pairCoverage.totalPossible) * 100))}%` }}
            />
          </div>
          {showMissingPairs && pairCoverage.missingPairs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {pairCoverage.missingPairs.map(mp => (
                <span
                  key={mp}
                  className={cn(
                    'text-[10px] font-mono px-2 py-0.5 rounded-md border',
                    isPrint ? 'bg-white border-amber-300 text-amber-900' : 'bg-[#0A0A0A] border-amber-500/30 text-amber-200'
                  )}
                >
                  {mp}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top 2 Best Performing Duos Spotlight */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* #1 Best Duo */}
        <div
          className={cn(
            'rounded-2xl p-4 border relative overflow-hidden space-y-2',
            isPrint ? 'bg-orange-50 border-orange-300' : 'bg-gradient-to-br from-[#F27D26]/15 via-[#151619] to-[#0A0A0A] border-[#F27D26]/40'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#F27D26] flex items-center gap-1.5 font-black">
              <Trophy size={13} /> #1 Best Performing Duo
            </span>
            <span className={cn('text-[9px] font-mono font-black px-1.5 py-0.5 rounded border', getTierStyles(topDuo.tier, isPrint))}>
              {topDuo.tier}
            </span>
          </div>
          <p className={cn('text-base sm:text-lg font-black leading-tight', isPrint ? 'text-black' : 'text-white')}>
            {topDuo.p1Name} <span className="text-[#F27D26]">+</span> {topDuo.p2Name}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
            <span className="text-emerald-400 font-bold">{topDuo.wins}W-{topDuo.losses}L ({topDuo.winRate}%)</span>
            <span className={isPrint ? 'text-gray-700' : 'text-[#D1D5DB]'}>Sets {topDuo.setsFor}-{topDuo.setsAgainst}</span>
            <span className={topDuo.rallyDiff >= 0 ? 'text-teal-400 font-bold' : 'text-rose-400 font-bold'}>
              RPD {formatSigned(topDuo.rallyDiff)} ({topDuo.rallyFor}-{topDuo.rallyAgainst})
            </span>
            <span className="text-sky-400 font-bold">Pt% {(topDuo.pointSharePct ?? 50).toFixed(1)}%</span>
            <span className={(topDuo.chemistryLift ?? 0) >= 0 ? 'text-purple-400 font-bold' : 'text-rose-400 font-bold'}>
              Lift {formatSigned(topDuo.chemistryLift ?? 0)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#8E9299]">
            <span>
              Lead over #2: <strong className="text-[#F27D26]">{topEdgeReason}</strong>
            </span>
            {topDuo.isMutualBest && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                ✓ Mutual Best Partner
              </span>
            )}
          </div>
        </div>

        {/* #2 Best Duo */}
        {secondDuo ? (
          <div
            className={cn(
              'rounded-2xl p-4 border relative overflow-hidden space-y-2',
              isPrint ? 'bg-slate-50 border-slate-300' : 'bg-gradient-to-br from-slate-400/10 via-[#151619] to-[#0A0A0A] border-slate-400/30'
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5 font-black">
                <Award size={13} className="text-slate-300" /> #2 Best Performing Duo
              </span>
              <span className={cn('text-[9px] font-mono font-black px-1.5 py-0.5 rounded border', getTierStyles(secondDuo.tier, isPrint))}>
                {secondDuo.tier}
              </span>
            </div>
            <p className={cn('text-base sm:text-lg font-black leading-tight', isPrint ? 'text-black' : 'text-white')}>
              {secondDuo.p1Name} <span className="text-slate-400">+</span> {secondDuo.p2Name}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
              <span className="text-emerald-400 font-bold">{secondDuo.wins}W-{secondDuo.losses}L ({secondDuo.winRate}%)</span>
              <span className={isPrint ? 'text-gray-700' : 'text-[#D1D5DB]'}>Sets {secondDuo.setsFor}-{secondDuo.setsAgainst}</span>
              <span className={secondDuo.rallyDiff >= 0 ? 'text-teal-400 font-bold' : 'text-rose-400 font-bold'}>
                RPD {formatSigned(secondDuo.rallyDiff)} ({secondDuo.rallyFor}-{secondDuo.rallyAgainst})
              </span>
              <span className="text-sky-400 font-bold">Pt% {(secondDuo.pointSharePct ?? 50).toFixed(1)}%</span>
              <span className={(secondDuo.chemistryLift ?? 0) >= 0 ? 'text-purple-400 font-bold' : 'text-rose-400 font-bold'}>
                Lift {formatSigned(secondDuo.chemistryLift ?? 0)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#8E9299]">
              <span>
                Avg RPD <strong className="text-teal-400">{secondDuo.avgRallyDiff > 0 ? `+${secondDuo.avgRallyDiff.toFixed(1)}` : secondDuo.avgRallyDiff.toFixed(1)}</strong> / match • Synergy {secondDuo.synergyRating}
              </span>
              {secondDuo.isMutualBest && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                  ✓ Mutual Best
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className={cn('rounded-2xl p-4 border flex items-center justify-center text-xs text-[#8E9299]', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
            আরও ম্যাচ শেষ হলে #2 সেরা জুটি এখানে দেখাবে।
          </div>
        )}
      </div>

      {/* Logical Verdict / Solo-Carry Check */}
      {allPartnerships.length >= 2 && (
        <div
          className={cn(
            'rounded-xl px-3.5 py-2 border text-[11px] flex flex-wrap items-center justify-between gap-2',
            liftDiffersFromTop
              ? isPrint ? 'bg-purple-50 border-purple-200 text-purple-900' : 'bg-purple-500/10 border-purple-500/30 text-purple-200'
              : isPrint ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
          )}
        >
          <span className="flex items-center gap-1.5">
            <Sparkles size={13} className={liftDiffersFromTop ? 'text-purple-400 shrink-0' : 'text-emerald-400 shrink-0'} />
            {liftDiffersFromTop ? (
              <span>
                <strong>Chemistry Check:</strong> অন্য পার্টনারদের সাথে খেলার তুলনায় সবচেয়ে বেশি উন্নতি (Lift) দেখিয়েছে{' '}
                <strong>{topLiftDuo.p1Name} + {topLiftDuo.p2Name}</strong>{' '}
                (<span className="font-mono font-bold">{formatSigned(topLiftDuo.chemistryLift ?? 0)} RPD boost</span>)।
              </span>
            ) : (
              <span>
                <strong>True Best Chemistry Confirmed:</strong>{' '}
                <strong>{topDuo.p1Name} + {topDuo.p2Name}</strong> অফিসিয়াল র‍্যাঙ্ক ও Chemistry Lift (
                <span className="font-mono font-bold">{formatSigned(topDuo.chemistryLift ?? 0)}</span>) — দুই দিকেই #1 সেরা জুটি!
              </span>
            )}
          </span>
          {partnerMatrix.validPlayers.length >= 4 && partnerMatrix.validPlayers.length <= 12 && (
            <button
              type="button"
              onClick={() => setShowMatrix(v => !v)}
              className="no-print text-[10px] font-bold underline whitespace-nowrap opacity-90 hover:opacity-100"
            >
              {showMatrix ? 'Hide Partner Matrix' : 'Show Partner Matrix'}
            </button>
          )}
        </div>
      )}

      {/* Partner × Partner Mutual Matrix (Ideal for 4-player ABCD & up to 12 players) */}
      {showMatrix && partnerMatrix.validPlayers.length >= 4 && partnerMatrix.validPlayers.length <= 12 && (
        <div
          className={cn(
            'rounded-2xl border p-3.5 space-y-2.5 overflow-x-auto',
            isPrint ? 'bg-gray-50 border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F]'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={cn('text-xs font-black uppercase tracking-wider flex items-center gap-1.5', isPrint ? 'text-black' : 'text-white')}>
              <LayoutGrid size={13} className="text-[#F27D26]" /> Partner-by-Partner Performance Matrix
            </h4>
            <span className="text-[10px] text-[#8E9299] font-mono">
              প্রতিটি ঘরে ফলাফল ও RPD • সবুজ হাইলাইট = Mutual Best Partner
            </span>
          </div>
          <table className="w-full text-center border-collapse text-[11px] font-mono min-w-[460px]">
            <thead>
              <tr className={cn('border-b text-[10px] uppercase', isPrint ? 'border-gray-300 text-gray-600' : 'border-[#2A2B2F] text-[#8E9299]')}>
                <th className="p-2 text-left">Player</th>
                {partnerMatrix.validPlayers.map(col => (
                  <th key={col.id} className="p-2 truncate max-w-[92px]" title={col.name}>
                    {col.name.length > 10 ? col.name.slice(0, 9) + '…' : col.name}
                  </th>
                ))}
                <th className="p-2 text-left">Best Partner</th>
              </tr>
            </thead>
            <tbody className={cn('divide-y', isPrint ? 'divide-gray-200' : 'divide-[#2A2B2F]/70')}>
              {partnerMatrix.validPlayers.map(row => {
                const rowBest = row.id !== undefined ? partnerMatrix.bestPartnerByPlayer.get(row.id) : undefined;
                return (
                  <tr key={row.id}>
                    <td className={cn('p-2 text-left font-sans font-bold whitespace-nowrap', isPrint ? 'text-black' : 'text-white')}>
                      {row.name}
                    </td>
                    {partnerMatrix.validPlayers.map(col => {
                      if (row.id === col.id) {
                        return (
                          <td key={col.id} className="p-2 text-[#8E9299]/40">
                            —
                          </td>
                        );
                      }
                      const duo =
                        row.id !== undefined && col.id !== undefined
                          ? partnerMatrix.duoMap.get(partnerMatrix.makeKey(row.id, col.id))
                          : undefined;
                      if (!duo) {
                        return (
                          <td key={col.id} className="p-2 text-[10px] text-[#8E9299]/60" title="Not played together yet">
                            Pending
                          </td>
                        );
                      }
                      const isRowBest = rowBest?.partnerId === col.id;
                      const isMutual = Boolean(duo.isMutualBest);
                      return (
                        <td key={col.id} className="p-1.5">
                          <div
                            title={`${row.name} + ${col.name}: ${duo.wins}W-${duo.losses}L (${duo.winRate}%) • RPD ${formatSigned(duo.rallyDiff)} • Pt% ${(duo.pointSharePct ?? 50).toFixed(1)}% • Lift ${formatSigned(duo.chemistryLift ?? 0)}`}
                            className={cn(
                              'rounded-lg px-1.5 py-1 border text-[10px] leading-tight whitespace-nowrap',
                              isMutual
                                ? isPrint ? 'bg-emerald-100 border-emerald-500 text-emerald-900 font-black' : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 font-black'
                                : isRowBest
                                  ? isPrint ? 'bg-orange-50 border-orange-300 text-orange-900 font-bold' : 'bg-[#F27D26]/15 border-[#F27D26]/40 text-[#F27D26] font-bold'
                                  : duo.wins > duo.losses
                                    ? isPrint ? 'bg-white border-gray-200 text-emerald-700' : 'bg-[#151619] border-[#2A2B2F] text-emerald-400'
                                    : duo.losses > duo.wins
                                      ? isPrint ? 'bg-white border-gray-200 text-rose-700' : 'bg-[#151619] border-[#2A2B2F] text-rose-400'
                                      : isPrint ? 'bg-white border-gray-200 text-gray-700' : 'bg-[#151619] border-[#2A2B2F] text-[#D1D5DB]'
                            )}
                          >
                            {duo.wins}-{duo.losses} ({formatSigned(duo.rallyDiff)})
                          </div>
                        </td>
                      );
                    })}
                    <td className="p-2 text-left whitespace-nowrap">
                      {rowBest ? (
                        <span className={cn('text-[10px] font-sans font-bold', rowBest.duo.isMutualBest ? 'text-emerald-400' : 'text-[#F27D26]')}>
                          {rowBest.partnerName}{' '}
                          <span className="font-mono text-[10px] opacity-80">
                            ({formatSigned(rowBest.duo.rallyDiff)})
                          </span>
                          {rowBest.duo.isMutualBest && ' ★'}
                        </span>
                      ) : (
                        <span className="text-[#8E9299]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 3 Additional Highlight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className={cn('rounded-2xl p-3 border space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
          <span className="text-[10px] font-mono uppercase tracking-wider text-teal-400 flex items-center gap-1 font-bold">
            <Zap size={12} /> Most Dominant
          </span>
          <p className={cn('text-sm font-black truncate', isPrint ? 'text-black' : 'text-white')}>
            {mostDominant.p1Name} + {mostDominant.p2Name}
          </p>
          <p className="text-[11px] font-mono text-[#8E9299]">
            Avg RPD <strong className="text-teal-400">{mostDominant.avgRallyDiff > 0 ? `+${mostDominant.avgRallyDiff.toFixed(1)}` : mostDominant.avgRallyDiff.toFixed(1)}</strong> / match
          </p>
        </div>

        <div className={cn('rounded-2xl p-3 border space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-400 flex items-center gap-1 font-bold">
            <Shield size={12} /> Most Tested Duo
          </span>
          <p className={cn('text-sm font-black truncate', isPrint ? 'text-black' : 'text-white')}>
            {mostPlayed.p1Name} + {mostPlayed.p2Name}
          </p>
          <p className="text-[11px] font-mono text-[#8E9299]">
            <strong className="text-blue-400">{mostPlayed.played}</strong> matches • {mostPlayed.wins}W-{mostPlayed.losses}L
          </p>
        </div>

        <div className={cn('rounded-2xl p-3 border space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
          <span className="text-[10px] font-mono uppercase tracking-wider text-purple-400 flex items-center gap-1 font-bold">
            <Target size={12} /> Sweeps & Clutch
          </span>
          <p className={cn('text-sm font-black truncate', isPrint ? 'text-black' : 'text-white')}>
            {clutchKing.p1Name} + {clutchKing.p2Name}
          </p>
          <p className="text-[11px] font-mono text-[#8E9299]">
            <strong className="text-amber-400">{clutchKing.cleanSweeps}</strong> Sweeps • <strong className="text-purple-400">{clutchKing.clutchWins}</strong> Clutch
          </p>
        </div>
      </div>

      {/* Filter, Sort & View Controls */}
      <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="প্লেয়ার বা জুটি খুঁজুন..."
              className={cn(
                'w-full pl-8 pr-7 py-1.5 rounded-xl text-xs border',
                isPrint ? 'bg-gray-50 border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white placeholder-[#8E9299]/60'
              )}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E9299] hover:text-white"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className={cn('flex p-0.5 rounded-lg border text-[10px] font-bold', isPrint ? 'bg-gray-100 border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
            {([1, 2, 3] as const).map(n => (
              <button
                key={n}
                onClick={() => setMinMatches(n)}
                className={cn(
                  'px-2.5 py-1 rounded transition-all',
                  minMatches === n ? 'bg-[#F27D26] text-white' : 'text-[#8E9299] hover:text-white'
                )}
              >
                {n === 1 ? 'All' : `${n}+ Games`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase text-[#8E9299]">Sort:</span>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as PartnerSortKey)}
              className={cn(
                'text-xs font-bold px-2.5 py-1.5 rounded-lg border',
                isPrint ? 'bg-white border-gray-300 text-black' : 'bg-[#0A0A0A] border-[#2A2B2F] text-white'
              )}
            >
              <option value="official">
                {rankingMode === 'sd_first'
                  ? 'Official Rank (W → WR → SD → RPD)'
                  : 'Official Rank (W → WR → RPD → SD)'}
              </option>
              <option value="chemistry">Chemistry Lift (Partner Boost)</option>
              <option value="pointShare">Point Share %</option>
              <option value="synergy">Synergy Score (0-100)</option>
              <option value="winRate">Win %</option>
              <option value="wins">Total Wins</option>
              <option value="setDiff">Set Diff (SD)</option>
              <option value="rallyDiff">Rally Diff (RPD)</option>
              <option value="avgRallyDiff">Avg RPD / Match</option>
              <option value="played">Matches Played</option>
              <option value="sweeps">Clean Sweeps</option>
            </select>
          </div>

          <div className={cn('flex p-0.5 rounded-lg border', isPrint ? 'bg-gray-100 border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
            <button
              onClick={() => setViewMode('cards')}
              className={cn('px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1', viewMode === 'cards' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299]')}
            >
              <LayoutGrid size={12} /> Cards
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={cn('px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1', viewMode === 'table' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299]')}
            >
              <Table2 size={12} /> Table
            </button>
          </div>
        </div>
      </div>

      {/* Cards View */}
      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredSorted.map(p => {
            const key = `${p.p1Id}-${p.p2Id}`;
            const expanded = expandedKey === key;
            return (
              <div
                key={key}
                className={cn(
                  'rounded-2xl border overflow-hidden',
                  isPrint ? 'bg-white border-gray-300' : 'bg-[#0A0A0A] border-[#2A2B2F]'
                )}
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(expanded ? null : key)}
                  className="w-full p-3.5 text-left space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-black text-xs text-[#8E9299]">#{p.rank}</span>
                        <span className={cn('text-[9px] font-mono font-black px-1.5 py-0.5 rounded border', getTierStyles(p.tier, isPrint))}>
                          {p.tier}
                        </span>
                        {p.streakType !== 'NONE' && (
                          <span className={cn('text-[9px] font-mono font-black px-1.5 py-0.5 rounded flex items-center gap-0.5', p.streakType === 'W' ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400')}>
                            {p.streakType === 'W' && p.streakCount >= 2 && <Flame size={9} />}
                            {p.streakLabel}
                          </span>
                        )}
                      </div>
                      <p className={cn('font-black text-sm mt-1 truncate', p.rank === 1 ? 'text-[#F27D26]' : isPrint ? 'text-black' : 'text-white')}>
                        {p.p1Name} + {p.p2Name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right">
                        <span className="block text-[9px] font-mono text-[#8E9299]">SYNERGY</span>
                        <span className="font-mono font-black text-base text-amber-400">{p.synergyRating}</span>
                      </div>
                      {expanded ? <ChevronUp size={15} className="text-[#8E9299]" /> : <ChevronDown size={15} className="text-[#8E9299]" />}
                    </div>
                  </div>

                  {/* Synergy Progress Bar */}
                  <div className={cn('w-full h-1.5 rounded-full overflow-hidden', isPrint ? 'bg-gray-200' : 'bg-[#151619]')}>
                    <div className="h-full bg-gradient-to-r from-[#F27D26] to-amber-400 rounded-full" style={{ width: `${p.synergyRating}%` }} />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                    <div className={cn('rounded-lg py-1.5 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
                      <span className="block text-[8px] text-[#8E9299]">P / W-L</span>
                      <strong className={isPrint ? 'text-black' : 'text-white'}>{p.played} ({p.wins}-{p.losses})</strong>
                    </div>
                    <div className={cn('rounded-lg py-1.5 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
                      <span className="block text-[8px] text-[#8E9299]">PT%</span>
                      <strong className="text-sky-400">{(p.pointSharePct ?? 50).toFixed(1)}%</strong>
                    </div>
                    <div className={cn('rounded-lg py-1.5 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
                      <span className="block text-[8px] text-[#8E9299]">RPD</span>
                      <strong className={p.rallyDiff >= 0 ? 'text-teal-400' : 'text-rose-400'}>{formatSigned(p.rallyDiff)}</strong>
                    </div>
                    <div className={cn('rounded-lg py-1.5 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
                      <span className="block text-[8px] text-[#8E9299]">LIFT</span>
                      <strong className={(p.chemistryLift ?? 0) >= 0 ? 'text-purple-400' : 'text-rose-400'}>{formatSigned(p.chemistryLift ?? 0)}</strong>
                    </div>
                  </div>
                </button>
                {expanded && renderMatchHistory(p)}
              </div>
            );
          })}
          {filteredSorted.length === 0 && (
            <div className="col-span-full py-8 text-center text-xs text-[#8E9299]">
              এই ফিল্টারে কোনো পার্টনারশিপ পাওয়া যায়নি।
            </div>
          )}
        </div>
      ) : (
        /* Detailed Table View */
        <div className="overflow-x-auto rounded-2xl border border-[#2A2B2F]/80">
          <table className="w-full text-left border-collapse text-xs min-w-[960px]">
            <thead>
              <tr
                className={cn(
                  'border-b font-mono text-[10px] uppercase tracking-wider',
                  isPrint ? 'border-gray-300 text-gray-700 bg-gray-100' : 'border-[#2A2B2F] text-[#8E9299] bg-[#0A0A0A]'
                )}
              >
                <th className="p-2.5 text-center w-12">#</th>
                <th className="p-2.5 text-center w-20">Tier</th>
                <th className="p-2.5">Partnership Duo</th>
                <th className="p-2.5 text-center">P</th>
                <th className="p-2.5 text-center">W-L</th>
                <th className="p-2.5 text-center">Win%</th>
                <th className="p-2.5 text-center">Sets</th>
                <th className="p-2.5 text-center">Rally (F-A)</th>
                <th className="p-2.5 text-center">RPD</th>
                <th className="p-2.5 text-center" title="Average Rally Diff per Match">Avg RPD</th>
                <th className="p-2.5 text-center" title="Share of Total Rally Points Won">Pt%</th>
                <th className="p-2.5 text-center" title="Chemistry Lift vs Other Partners (filters out solo carry)">Lift</th>
                <th className="p-2.5 text-center" title="Clean Sweeps (Won without losing a set)">SWP</th>
                <th className="p-2.5 text-center" title="Clutch Wins (Narrow margin)">CLT</th>
                <th className="p-2.5 text-center">Strk</th>
                <th className="p-2.5 text-center">Form</th>
                <th className="p-2.5 text-center w-32">Synergy</th>
                <th className="p-2.5 w-8" />
              </tr>
            </thead>
            <tbody className={cn('divide-y', isPrint ? 'divide-gray-200' : 'divide-[#2A2B2F]')}>
              {filteredSorted.map(p => {
                const key = `${p.p1Id}-${p.p2Id}`;
                const expanded = expandedKey === key;
                return (
                  <React.Fragment key={key}>
                    <tr
                      onClick={() => setExpandedKey(expanded ? null : key)}
                      className={cn(
                        'cursor-pointer transition-colors',
                        p.rank === 1 && !isPrint ? 'bg-[#F27D26]/5' : 'hover:bg-white/[0.03]'
                      )}
                    >
                      <td className="p-2.5 text-center font-mono font-bold text-[#8E9299]">#{p.rank}</td>
                      <td className="p-2.5 text-center">
                        <span className={cn('text-[9px] font-mono font-black px-1.5 py-0.5 rounded border whitespace-nowrap', getTierStyles(p.tier, isPrint))}>
                          {p.tier}
                        </span>
                      </td>
                      <td className="p-2.5 font-bold">
                        <div className="flex items-center gap-1.5">
                          {p.rank === 1 && <Award size={14} className="text-yellow-400 shrink-0" />}
                          <span className={p.rank === 1 ? 'text-[#F27D26]' : isPrint ? 'text-black' : 'text-white'}>
                            {p.p1Name} + {p.p2Name}
                          </span>
                          {p.isMutualBest && (
                            <span
                              title="Both players achieved their best result with each other"
                              className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 whitespace-nowrap"
                            >
                              MUTUAL ★
                            </span>
                          )}
                          {p.pending > 0 && (
                            <span className="text-[9px] font-mono text-[#8E9299] bg-[#2A2B2F]/60 px-1.5 py-0.5 rounded">
                              +{p.pending} rem
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-mono">{p.played}</td>
                      <td className="p-2.5 text-center font-mono whitespace-nowrap">
                        <span className="text-emerald-400 font-bold">{p.wins}</span>
                        <span className="text-[#8E9299]">-</span>
                        <span className="text-rose-400">{p.losses}</span>
                      </td>
                      <td className="p-2.5 text-center font-mono font-bold">
                        <span className={cn('px-1.5 py-0.5 rounded text-[10px]', p.winRate >= 75 ? 'bg-emerald-500/20 text-emerald-400' : p.winRate >= 50 ? 'bg-blue-500/20 text-blue-400' : 'bg-zinc-800 text-zinc-400')}>
                          {p.winRate}%
                        </span>
                      </td>
                      <td className="p-2.5 text-center font-mono whitespace-nowrap">{p.setsFor}-{p.setsAgainst}</td>
                      <td className="p-2.5 text-center font-mono text-[#8E9299] whitespace-nowrap">{p.rallyFor}-{p.rallyAgainst}</td>
                      <td className={cn('p-2.5 text-center font-mono font-bold', p.rallyDiff > 0 ? 'text-teal-400' : p.rallyDiff < 0 ? 'text-rose-400' : 'text-zinc-400')}>
                        {formatSigned(p.rallyDiff)}
                      </td>
                      <td className={cn('p-2.5 text-center font-mono font-bold', p.avgRallyDiff > 0 ? 'text-teal-400' : p.avgRallyDiff < 0 ? 'text-rose-400' : 'text-zinc-400')}>
                        {p.avgRallyDiff > 0 ? `+${p.avgRallyDiff.toFixed(1)}` : p.avgRallyDiff.toFixed(1)}
                      </td>
                      <td className="p-2.5 text-center font-mono font-bold text-sky-400">
                        {(p.pointSharePct ?? 50).toFixed(1)}%
                      </td>
                      <td className={cn('p-2.5 text-center font-mono font-bold', (p.chemistryLift ?? 0) > 0 ? 'text-purple-400' : (p.chemistryLift ?? 0) < 0 ? 'text-rose-400' : 'text-zinc-400')}>
                        {formatSigned(p.chemistryLift ?? 0)}
                      </td>
                      <td className="p-2.5 text-center font-mono font-bold text-amber-400">{p.cleanSweeps || '—'}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-purple-400">{p.clutchWins || '—'}</td>
                      <td className="p-2.5 text-center font-mono font-bold">
                        <span className={p.streakType === 'W' ? 'text-emerald-400' : p.streakType === 'L' ? 'text-rose-400' : 'text-[#8E9299]'}>
                          {p.streakLabel}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center justify-center gap-0.5">
                          {p.last5.map((r, i) => (
                            <span
                              key={i}
                              className={cn(
                                'w-4 h-4 rounded text-[9px] font-mono font-black flex items-center justify-center',
                                r === 'W' ? 'bg-green-500/20 text-green-400' : r === 'L' ? 'bg-red-500/20 text-red-400' : 'bg-amber-500/20 text-amber-400'
                              )}
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <div className={cn('w-14 h-1.5 rounded-full overflow-hidden', isPrint ? 'bg-gray-200' : 'bg-zinc-800')}>
                            <div className="bg-gradient-to-r from-[#F27D26] to-amber-400 h-full rounded-full" style={{ width: `${p.synergyRating}%` }} />
                          </div>
                          <span className="text-[11px] font-mono font-black text-amber-400 w-7 text-right">{p.synergyRating}</span>
                        </div>
                      </td>
                      <td className="p-2.5 text-center text-[#8E9299]">
                        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </td>
                    </tr>
                    {expanded && (
                      <tr>
                        <td colSpan={18} className="p-0">
                          {renderMatchHistory(p)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {filteredSorted.length === 0 && (
                <tr>
                  <td colSpan={18} className="py-8 text-center text-xs text-[#8E9299]">
                    এই ফিল্টারে কোনো পার্টনারশিপ পাওয়া যায়নি।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend */}
      <div className={cn('text-[10px] font-mono flex flex-wrap gap-x-4 gap-y-1 text-[#8E9299] pt-1')}>
        <span>
          <Trophy size={10} className="inline text-[#F27D26] mr-1" />
          <strong>Official Rank</strong>:{' '}
          {rankingMode === 'sd_first'
            ? 'Wins → Win% → Set Diff → Rally Diff → Rally For → Played'
            : 'Wins → Win% → Rally Diff → Set Diff → Rally For → Played'}
        </span>
        <span><strong className="text-sky-400">Pt%</strong>: Won rallies / Total rallies</span>
        <span><strong className="text-purple-400">Lift</strong>: Boost vs each player&apos;s avg RPD with other partners</span>
        <span><strong className="text-emerald-400">Mutual ★</strong>: Both players&apos; #1 best partner</span>
        <span><Sparkles size={10} className="inline text-amber-400 mr-1" /><strong>Synergy</strong>: Win% (55) + Avg RPD (25) + Exp (12) + Sweeps/Clutch (8)</span>
      </div>

      {/* Full Partnership Poster Image Preview Modal */}
      {posterPreview && (
        <div className="no-print fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[#2A2B2F] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Partnership Analytics আনক্রপড ইমেজ ({posterPreview.width}×{posterPreview.height}px)
                </h3>
                <p className="text-[11px] text-[#8E9299]">
                  মোবাইলে ইমেজটির ওপর চেপে ধরেও Save/Share করতে পারবেন।
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex bg-[#0A0A0A] p-0.5 rounded-lg border border-[#2A2B2F]">
                  <button
                    type="button"
                    onClick={() => refreshPosterPreview('rpd_first', posterTheme)}
                    disabled={isExporting}
                    className={cn(
                      'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                      rankingMode === 'rpd_first' ? 'bg-[#F27D26] text-white' : 'text-[#8E9299] hover:text-white'
                    )}
                  >
                    RPD First
                  </button>
                  <button
                    type="button"
                    onClick={() => refreshPosterPreview('sd_first', posterTheme)}
                    disabled={isExporting}
                    className={cn(
                      'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                      rankingMode === 'sd_first' ? 'bg-sky-500 text-white' : 'text-[#8E9299] hover:text-white'
                    )}
                  >
                    Set Diff First
                  </button>
                </div>
                <div className="flex bg-[#0A0A0A] p-0.5 rounded-lg border border-[#2A2B2F]">
                  <button
                    type="button"
                    onClick={() => refreshPosterPreview(rankingMode, 'epic')}
                    disabled={isExporting}
                    className={cn(
                      'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                      posterTheme === 'epic' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299] hover:text-white'
                    )}
                  >
                    Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => refreshPosterPreview(rankingMode, 'print')}
                    disabled={isExporting}
                    className={cn(
                      'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                      posterTheme === 'print' ? 'bg-white text-black' : 'text-[#8E9299] hover:text-white'
                    )}
                  >
                    Print
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(posterPreview.url);
                    setPosterPreview(null);
                  }}
                  className="p-1.5 rounded-lg bg-[#2A2B2F] text-[#8E9299] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-3 sm:p-5 bg-[#0A0A0A] flex items-start justify-center">
              <img
                src={posterPreview.url}
                alt={`${tournamentName} Partnerships`}
                className="max-w-full h-auto rounded-xl border border-[#2A2B2F] shadow-xl"
              />
            </div>

            <div className="p-3 sm:p-4 border-t border-[#2A2B2F] flex flex-wrap items-center justify-end gap-2 bg-[#151619]">
              <button
                type="button"
                onClick={() => handleExportPNG('copy-image')}
                disabled={isExporting}
                className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-60"
              >
                <Copy size={14} /> Copy Image
              </button>
              <button
                type="button"
                onClick={() => triggerBlobDownload(posterPreview.blob, posterPreview.fileName)}
                className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Download size={14} /> Save PNG
              </button>
              <button
                type="button"
                onClick={async () => {
                  const file = new File([posterPreview.blob], posterPreview.fileName, { type: 'image/png' });
                  try {
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                      await navigator.share({
                        files: [file],
                        title: `${tournamentName} - Partnership Analytics`,
                      });
                      return;
                    }
                  } catch (e: any) {
                    if (e?.name === 'AbortError') return;
                  }
                  triggerBlobDownload(posterPreview.blob, posterPreview.fileName);
                  notify('শেয়ার সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
                }}
                className="h-9 px-4 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Share2 size={14} /> Share PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
