import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Flame,
  Info,
  LayoutGrid,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Table2,
  TrendingUp,
  Trophy,
  User,
  X,
  Zap,
} from 'lucide-react';
import { format } from 'date-fns';
import type { Match, Player, Tournament } from '../db';
import { cn } from '../lib/utils';
import {
  copyTextSafely,
  DEFAULT_VISIBLE_COLUMNS,
  downloadStandingsExcel,
  formatStandingsAsCSV,
  formatStandingsAsMarkdown,
  formatStandingsAsText,
  formatStandingsAsTSV,
  loadSavedStandingColumns,
  renderStandingsPosterBlob,
  saveStandingColumns,
  STANDINGS_COLUMN_MAP,
  STANDINGS_COLUMN_PRESETS,
  STANDINGS_COLUMNS,
  triggerBlobDownload,
  type StandingColumnKey,
  type StandingExportRow,
  type StandingMatchEntry,
  type StandingsExportMeta,
} from '../lib/standingsExport';
import { computePartnerships } from './PartnershipSynergySection';

interface StandingsViewProps {
  tournament: Tournament;
  players: Player[];
  matches: Match[];
  onPlayerClick: (playerId: number) => void;
  renderSynergySection?: (
    effectivePlayers: Player[],
    effectiveMatches: Match[],
    isPrint: boolean
  ) => React.ReactNode;
}

type ViewMode = 'cards' | 'table';

interface ToastState {
  message: string;
  tone: 'success' | 'info' | 'error';
}

interface RankReasonInfo {
  label: string;
  shortEn: string;
  desc: string;
  type: string;
}

function formatSigned(val: number): string {
  return val > 0 ? `+${val}` : `${val}`;
}

function formatRatio(won: number, lost: number): string {
  if (won === 0 && lost === 0) return '—';
  if (lost === 0) return 'MAX';
  return (won / lost).toFixed(2);
}

function getRankBadgeStyles(rank: number, isPrint: boolean): string {
  if (rank === 1) {
    return isPrint
      ? 'bg-yellow-100 text-yellow-800 border-yellow-400'
      : 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40';
  }
  if (rank === 2) {
    return isPrint
      ? 'bg-slate-200 text-slate-800 border-slate-400'
      : 'bg-slate-400/20 text-slate-200 border-slate-400/40';
  }
  if (rank === 3) {
    return isPrint
      ? 'bg-orange-100 text-orange-800 border-orange-400'
      : 'bg-amber-600/20 text-amber-300 border-amber-500/40';
  }
  return isPrint
    ? 'bg-gray-100 text-gray-700 border-gray-300'
    : 'bg-[#0A0A0A] text-[#8E9299] border-[#2A2B2F]';
}

function getFormPillClass(result: 'W' | 'L' | 'D', isPrint: boolean): string {
  if (result === 'W') {
    return isPrint
      ? 'bg-green-100 text-green-800 border border-green-300'
      : 'bg-green-500/15 text-green-400 border border-green-500/30';
  }
  if (result === 'L') {
    return isPrint
      ? 'bg-red-100 text-red-800 border border-red-300'
      : 'bg-red-500/15 text-red-400 border border-red-500/30';
  }
  return isPrint
    ? 'bg-amber-100 text-amber-800 border border-amber-300'
    : 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
}

const COLUMN_GROUPS: ('Core' | 'Sets' | 'Rally' | 'Form & Rank')[] = [
  'Core',
  'Sets',
  'Rally',
  'Form & Rank',
];

export function StandingsView({
  tournament,
  players,
  matches,
  onPlayerClick,
  renderSynergySection,
}: StandingsViewProps) {
  const [themeMode, setThemeMode] = useState<'epic' | 'print'>('epic');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) return 'cards';
    return 'table';
  });
  const [visibleColumns, setVisibleColumns] = useState<StandingColumnKey[]>(() =>
    loadSavedStandingColumns()
  );
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [tableSearch, setTableSearch] = useState('');
  const [showCopyMenu, setShowCopyMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [posterPreview, setPosterPreview] = useState<{
    url: string;
    blob: Blob;
    fileName: string;
    width: number;
    height: number;
  } | null>(null);

  // Player subset filter state
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<number[]>([]);
  const [isFilterActive, setIsFilterActive] = useState<boolean>(false);
  const [filterScope, setFilterScope] = useState<'h2h' | 'overall'>('h2h');
  const [showFilterModal, setShowFilterModal] = useState<boolean>(false);
  const [tempSelectedIds, setTempSelectedIds] = useState<number[]>([]);
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');

  const copyMenuRef = useRef<HTMLDivElement>(null);
  const columnsMenuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isPrint = themeMode === 'print';

  // Keep canonical column order
  const orderedVisibleColumns = useMemo(() => {
    const set = new Set(visibleColumns);
    return STANDINGS_COLUMNS.map(c => c.key).filter(k => set.has(k));
  }, [visibleColumns]);

  const hasCol = (k: StandingColumnKey) => orderedVisibleColumns.includes(k);

  const updateColumns = (next: StandingColumnKey[]) => {
    const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => next.includes(k));
    setVisibleColumns(ordered);
    saveStandingColumns(ordered);
  };

  const toggleColumn = (key: StandingColumnKey) => {
    if (visibleColumns.includes(key)) {
      if (visibleColumns.length <= 1) {
        showToast('অন্তত ১টি কলাম চালু রাখতে হবে।', 'info');
        return;
      }
      updateColumns(visibleColumns.filter(k => k !== key));
    } else {
      updateColumns([...visibleColumns, key]);
    }
  };

  const showToast = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showCopyMenu && !showColumnsMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (showCopyMenu && copyMenuRef.current && !copyMenuRef.current.contains(e.target as Node)) {
        setShowCopyMenu(false);
      }
      if (showColumnsMenu && columnsMenuRef.current && !columnsMenuRef.current.contains(e.target as Node)) {
        setShowColumnsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showCopyMenu, showColumnsMenu]);

  useEffect(() => {
    return () => {
      if (posterPreview?.url) URL.revokeObjectURL(posterPreview.url);
    };
  }, [posterPreview?.url]);

  const pointMode = tournament?.pointCalculationMode ?? 'fixed_match';
  const pointsWin = tournament?.pointsPerWin ?? 2;
  const pointsLoss = tournament?.pointsPerLoss ?? 1;
  const pointsDraw = tournament?.pointsPerDraw ?? 0;
  const pointsForfeit = tournament?.pointsPerForfeit ?? 0;
  const pointsPerSetWon = tournament?.pointsPerSetWon ?? 1;
  const winBonusPoints = tournament?.winBonusPoints ?? 0;
  const tieBreakerRule = tournament?.tieBreakerRule ?? 'h2h_first';

  const playerNameMap = useMemo(() => {
    const map = new Map<number, string>();
    players.forEach(p => {
      if (p.id !== undefined) map.set(p.id, p.name);
    });
    return map;
  }, [players]);

  const effectivePlayers = useMemo(() => {
    if (isFilterActive && selectedPlayerIds.length > 0) {
      return players.filter(p => p.id && selectedPlayerIds.includes(p.id));
    }
    return players;
  }, [players, isFilterActive, selectedPlayerIds]);

  const effectiveMatches = useMemo(() => {
    if (isFilterActive && filterScope === 'h2h' && selectedPlayerIds.length > 0) {
      return matches.filter(m => {
        const team1 = [m.player1Id, m.player1PartnerId].filter((id): id is number => Boolean(id));
        const team2 = [m.player2Id, m.player2PartnerId].filter((id): id is number => Boolean(id));
        if (team1.length === 0 || team2.length === 0) return false;
        return (
          team1.every(id => selectedPlayerIds.includes(id)) &&
          team2.every(id => selectedPlayerIds.includes(id))
        );
      });
    }
    return matches;
  }, [matches, isFilterActive, filterScope, selectedPlayerIds]);

  const partnerships = useMemo(
    () => computePartnerships(effectivePlayers, effectiveMatches),
    [effectivePlayers, effectiveMatches]
  );

  const openFilterModal = () => {
    setTempSelectedIds(
      selectedPlayerIds.length > 0 ? selectedPlayerIds : players.map(p => p.id!).filter(Boolean)
    );
    setShowFilterModal(true);
  };

  const applyPlayerFilter = () => {
    if (tempSelectedIds.length === 0 || tempSelectedIds.length === players.length) {
      setIsFilterActive(false);
      setSelectedPlayerIds(tempSelectedIds.length === 0 ? [] : tempSelectedIds);
    } else {
      setSelectedPlayerIds(tempSelectedIds);
      setIsFilterActive(true);
    }
    setShowFilterModal(false);
  };

  const isPlayerOnTeam = (m: Match, playerId: number | undefined, team: 1 | 2): boolean => {
    if (!playerId) return false;
    return team === 1
      ? m.player1Id === playerId || m.player1PartnerId === playerId
      : m.player2Id === playerId || m.player2PartnerId === playerId;
  };

  const getTeamWon = (m: Match, team: 1 | 2): boolean => {
    if (team === 1) {
      return (
        m.score1 > m.score2 ||
        (m.winnerId !== null && (m.winnerId === m.player1Id || m.winnerId === m.player1PartnerId))
      );
    }
    return (
      m.score2 > m.score1 ||
      (m.winnerId !== null && (m.winnerId === m.player2Id || m.winnerId === m.player2PartnerId))
    );
  };

  const getH2HWins = (
    playerAId: number | undefined,
    playerBId: number | undefined
  ): { aWins: number; bWins: number } => {
    if (!playerAId || !playerBId) return { aWins: 0, bWins: 0 };
    let aWins = 0;
    let bWins = 0;
    effectiveMatches.forEach(m => {
      if (m.status !== 'completed') return;
      const aT1 = isPlayerOnTeam(m, playerAId, 1);
      const aT2 = isPlayerOnTeam(m, playerAId, 2);
      const bT1 = isPlayerOnTeam(m, playerBId, 1);
      const bT2 = isPlayerOnTeam(m, playerBId, 2);
      if (!((aT1 && bT2) || (aT2 && bT1))) return;
      const t1Won = getTeamWon(m, 1);
      const t2Won = getTeamWon(m, 2);
      if ((aT1 && t1Won) || (aT2 && t2Won)) aWins++;
      else if ((bT1 && t1Won) || (bT2 && t2Won)) bWins++;
    });
    return { aWins, bWins };
  };

  const standingsRows = useMemo<StandingExportRow[]>(() => {
    const baseList = effectivePlayers.map(p => {
      const playerId = p.id;
      const allPlayerMatches = effectiveMatches.filter(
        m => isPlayerOnTeam(m, playerId, 1) || isPlayerOnTeam(m, playerId, 2)
      );
      const completedMatches = allPlayerMatches.filter(m => m.status === 'completed');
      const pendingMatches = allPlayerMatches.filter(m => m.status !== 'completed');

      let wins = 0;
      let normalLosses = 0;
      let forfeitLosses = 0;
      let draws = 0;
      let pointsFor = 0;
      let pointsAgainst = 0;
      let rallyPointsFor = 0;
      let rallyPointsAgainst = 0;

      const sortedCompleted = [...completedMatches].sort(
        (a, b) =>
          (a.playedAt || a.lastUpdated || a.matchOrder || 0) -
          (b.playedAt || b.lastUpdated || b.matchOrder || 0)
      );

      const chronologicalResults: ('W' | 'L' | 'D')[] = [];
      const matchEntries: StandingMatchEntry[] = [];

      sortedCompleted.forEach(m => {
        const inTeam1 = isPlayerOnTeam(m, playerId, 1);
        const t1Won = getTeamWon(m, 1);
        const t2Won = getTeamWon(m, 2);
        const won = (inTeam1 && t1Won) || (!inTeam1 && t2Won);
        const lost = (inTeam1 && t2Won) || (!inTeam1 && t1Won);
        const isDraw = !won && !lost && m.winnerId === null && m.score1 === m.score2;

        if (won) {
          wins++;
          chronologicalResults.push('W');
        } else if (lost) {
          if (m.isForfeit) forfeitLosses++;
          else normalLosses++;
          chronologicalResults.push('L');
        } else if (isDraw) {
          draws++;
          chronologicalResults.push('D');
        }

        const mySets = inTeam1 ? m.score1 : m.score2;
        const oppSets = inTeam1 ? m.score2 : m.score1;
        pointsFor += mySets;
        pointsAgainst += oppSets;

        let mRallyFor = 0;
        let mRallyAgainst = 0;
        const setParts: string[] = [];
        if (m.sets && m.sets.length > 0) {
          m.sets.forEach(s => {
            const rf = inTeam1 ? s.s1 : s.s2;
            const ra = inTeam1 ? s.s2 : s.s1;
            mRallyFor += rf;
            mRallyAgainst += ra;
            setParts.push(`${rf}-${ra}`);
          });
        } else {
          mRallyFor = mySets * 11;
          mRallyAgainst = oppSets * 11;
        }
        rallyPointsFor += mRallyFor;
        rallyPointsAgainst += mRallyAgainst;

        const partnerId = inTeam1
          ? m.player1Id === playerId ? m.player1PartnerId : m.player1Id
          : m.player2Id === playerId ? m.player2PartnerId : m.player2Id;
        const oppIds = inTeam1
          ? [m.player2Id, m.player2PartnerId].filter((id): id is number => Boolean(id))
          : [m.player1Id, m.player1PartnerId].filter((id): id is number => Boolean(id));

        matchEntries.push({
          matchId: m.id,
          round: m.round || 1,
          partnerName: partnerId ? playerNameMap.get(partnerId) : undefined,
          opponentName:
            oppIds.length > 0
              ? oppIds.map(id => playerNameMap.get(id) || 'TBD').join(' & ')
              : 'TBD',
          scoreText: `${mySets}-${oppSets}`,
          setScoresText: setParts.length > 0 ? setParts.join(', ') : m.isForfeit ? 'Walkover' : '—',
          result: won ? 'W' : isDraw ? 'D' : 'L',
          isForfeit: Boolean(m.isForfeit),
          rallyFor: mRallyFor,
          rallyAgainst: mRallyAgainst,
          playedAt: m.playedAt || m.lastUpdated,
        });
      });

      pendingMatches
        .sort((a, b) => (a.round || 1) - (b.round || 1) || (a.matchOrder || 0) - (b.matchOrder || 0))
        .forEach(m => {
          const inTeam1 = isPlayerOnTeam(m, playerId, 1);
          const partnerId = inTeam1
            ? m.player1Id === playerId ? m.player1PartnerId : m.player1Id
            : m.player2Id === playerId ? m.player2PartnerId : m.player2Id;
          const oppIds = inTeam1
            ? [m.player2Id, m.player2PartnerId].filter((id): id is number => Boolean(id))
            : [m.player1Id, m.player1PartnerId].filter((id): id is number => Boolean(id));

          matchEntries.push({
            matchId: m.id,
            round: m.round || 1,
            partnerName: partnerId ? playerNameMap.get(partnerId) : undefined,
            opponentName:
              oppIds.length > 0
                ? oppIds.map(id => playerNameMap.get(id) || 'TBD').join(' & ')
                : 'TBD',
            scoreText: 'vs',
            setScoresText: 'Upcoming',
            result: 'PENDING',
            rallyFor: 0,
            rallyAgainst: 0,
          });
        });

      const played = completedMatches.length;
      const losses = normalLosses + forfeitLosses;
      const last5 = chronologicalResults.slice(-5);

      let streakType: 'W' | 'L' | 'D' | 'NONE' = 'NONE';
      let streakCount = 0;
      if (chronologicalResults.length > 0) {
        streakType = chronologicalResults[chronologicalResults.length - 1];
        for (let i = chronologicalResults.length - 1; i >= 0; i--) {
          if (chronologicalResults[i] === streakType) streakCount++;
          else break;
        }
      }
      const streakLabel = streakType === 'NONE' ? '—' : `${streakType}${streakCount}`;

      let score = 0;
      let scoreFormula = '';
      if (pointMode === 'sets_won') {
        score = pointsFor * pointsPerSetWon + wins * winBonusPoints + forfeitLosses * pointsForfeit;
        const parts = [`${pointsFor}S×${pointsPerSetWon}`];
        if (winBonusPoints > 0) parts.push(`${wins}W×${winBonusPoints}`);
        if (forfeitLosses > 0 && pointsForfeit !== 0) parts.push(`${forfeitLosses}F×${pointsForfeit}`);
        scoreFormula = `${parts.join(' + ')} = ${score} MP`;
      } else {
        score =
          wins * pointsWin +
          normalLosses * pointsLoss +
          draws * pointsDraw +
          forfeitLosses * pointsForfeit;
        const parts = [`${wins}W×${pointsWin}`];
        if (normalLosses > 0 && pointsLoss !== 0) parts.push(`${normalLosses}L×${pointsLoss}`);
        if (draws > 0 && pointsDraw !== 0) parts.push(`${draws}D×${pointsDraw}`);
        if (forfeitLosses > 0 && pointsForfeit !== 0) parts.push(`${forfeitLosses}F×${pointsForfeit}`);
        scoreFormula = `${parts.join(' + ')} = ${score} MP`;
      }

      const rallyPointsDiff = rallyPointsFor - rallyPointsAgainst;
      const avgRallyDiffNum = played > 0 ? rallyPointsDiff / played : 0;

      return {
        id: playerId,
        name: p.name,
        played,
        remaining: pendingMatches.length,
        wins,
        losses,
        draws,
        normalLosses,
        forfeitLosses,
        winRate: played > 0 ? Math.round((wins / played) * 100) : 0,
        score,
        scoreFormula,
        pointsFor,
        pointsAgainst,
        pointsDiff: pointsFor - pointsAgainst,
        setRatio: formatRatio(pointsFor, pointsAgainst),
        rallyPointsFor,
        rallyPointsAgainst,
        rallyPointsDiff,
        rallyRatio: formatRatio(rallyPointsFor, rallyPointsAgainst),
        avgRallyDiff:
          played > 0
            ? avgRallyDiffNum > 0
              ? `+${avgRallyDiffNum.toFixed(1)}`
              : avgRallyDiffNum.toFixed(1)
            : '—',
        last5,
        streakLabel,
        streakType,
        streakCount,
        matches: matchEntries,
      };
    });

    const sorted = [...baseList].sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.score !== a.score) return b.score - a.score;
      if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;

      const tiedCount = baseList.filter(
        p => p.wins === a.wins && p.score === a.score && p.pointsDiff === a.pointsDiff
      ).length;

      if (tieBreakerRule === 'h2h_first' && tiedCount === 2) {
        const { aWins, bWins } = getH2HWins(a.id, b.id);
        if (bWins !== aWins) return bWins - aWins;
      }

      if (b.rallyPointsDiff !== a.rallyPointsDiff) return b.rallyPointsDiff - a.rallyPointsDiff;
      if (b.rallyPointsFor !== a.rallyPointsFor) return b.rallyPointsFor - a.rallyPointsFor;
      if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
      if (a.forfeitLosses !== b.forfeitLosses) return a.forfeitLosses - b.forfeitLosses;
      return a.name.localeCompare(b.name);
    });

    const computeRankReason = (
      player: (typeof sorted)[number]
    ): RankReasonInfo & { h2hNote?: string } => {
      const others = sorted.filter(p => p.id !== player.id || p.name !== player.name);

      const tiedWins = others.filter(p => p.wins === player.wins);
      if (tiedWins.length === 0) {
        return {
          label: 'একক জয়',
          shortEn: 'Clear Wins',
          desc: `সর্বোচ্চ/একক জয়ের (${player.wins}টি জয়) ভিত্তিতে র‍্যাংক নির্ধারিত হয়েছে।`,
          type: 'wins',
        };
      }

      const tiedScore = tiedWins.filter(p => p.score === player.score);
      if (tiedScore.length === 0) {
        return {
          label: 'ম্যাচ পয়েন্ট',
          shortEn: 'Match Points',
          desc: `জয় সমান (${player.wins}) হওয়ায় ম্যাচ পয়েন্ট (${player.score} MP) দিয়ে টাই ব্রেক হয়েছে।`,
          type: 'score',
        };
      }

      const tiedDiff = tiedScore.filter(p => p.pointsDiff === player.pointsDiff);
      if (tiedDiff.length === 0) {
        return {
          label: 'সেট ব্যবধান',
          shortEn: 'Set Diff (SD)',
          desc: `জয় (${player.wins}) ও পয়েন্ট (${player.score}) সমান হওয়ায় সেট ব্যবধান (${formatSigned(player.pointsDiff)}) দিয়ে র‍্যাংক নির্ধারিত হয়েছে।`,
          type: 'diff',
        };
      }

      if (tieBreakerRule === 'h2h_first' && tiedDiff.length === 1) {
        const other = tiedDiff[0];
        const { aWins, bWins } = getH2HWins(player.id, other.id);
        if (aWins !== bWins) {
          return {
            label: 'হেড-টু-হেড',
            shortEn: 'H2H Result',
            h2hNote: `H2H vs ${other.name}: ${aWins}-${bWins}`,
            desc: `${other.name}-এর সাথে জয়, পয়েন্ট ও সেট ব্যবধান সমান হওয়ায় সরাসরি লড়াইয়ের (H2H ${aWins}-${bWins}) ভিত্তিতে র‍্যাংক নির্ধারিত হয়েছে।`,
            type: 'h2h',
          };
        }
      }

      const tiedRallyDiff = tiedDiff.filter(p => p.rallyPointsDiff === player.rallyPointsDiff);
      if (tiedRallyDiff.length === 0) {
        return {
          label: 'র‍্যালি ব্যবধান',
          shortEn: 'Rally Diff (RPD)',
          desc: `সেট ব্যবধান সমান হওয়ায় র‍্যালি পয়েন্ট ব্যবধান (${formatSigned(player.rallyPointsDiff)}) দিয়ে টাই ব্রেক হয়েছে।`,
          type: 'rallyDiff',
        };
      }

      const tiedRallyPF = tiedRallyDiff.filter(p => p.rallyPointsFor === player.rallyPointsFor);
      if (tiedRallyPF.length === 0) {
        return {
          label: 'র‍্যালি স্কোর',
          shortEn: 'Rally Scored',
          desc: `র‍্যালি ব্যবধানও সমান হওয়ায় মোট অর্জিত র‍্যালি পয়েন্ট (${player.rallyPointsFor}) দিয়ে টাই ব্রেক হয়েছে।`,
          type: 'rallyPF',
        };
      }

      const tiedSF = tiedRallyPF.filter(p => p.pointsFor === player.pointsFor);
      if (tiedSF.length === 0) {
        return {
          label: 'মোট সেট জয়',
          shortEn: 'Sets Won (SW)',
          desc: `অন্যান্য টাই-ব্রেকার সমান থাকায় মোট সেট জয়ের (${player.pointsFor}) ভিত্তিতে র‍্যাংক নির্ধারিত হয়েছে।`,
          type: 'pf',
        };
      }

      const tiedForfeits = tiedSF.filter(p => p.forfeitLosses === player.forfeitLosses);
      if (tiedForfeits.length === 0) {
        return {
          label: 'কম ওয়াকওভার',
          shortEn: 'Fewer Forfeits',
          desc: `সব প্রধান টাই-ব্রেকার সমান হওয়ায় কম ওয়াকওভার পরাজয়ের (${player.forfeitLosses}) ভিত্তিতে র‍্যাংক নির্ধারিত হয়েছে।`,
          type: 'forfeits',
        };
      }

      return {
        label: 'বর্ণানুক্রমিক',
        shortEn: 'Alphabetical',
        desc: 'সবগুলো টাই-ব্রেকার সমান হওয়ায় নামের বর্ণানুক্রমে র‍্যাংক নির্ধারিত হয়েছে।',
        type: 'alpha',
      };
    };

    return sorted.map((p, idx) => {
      const reason = computeRankReason(p);
      return {
        rank: idx + 1,
        ...p,
        rankReasonLabel: reason.label,
        rankReasonShort: reason.shortEn,
        rankReasonDesc: reason.desc,
        rankReasonType: reason.type,
        h2hNote: reason.h2hNote,
      };
    });
  }, [
    effectivePlayers,
    effectiveMatches,
    playerNameMap,
    pointMode,
    pointsWin,
    pointsLoss,
    pointsDraw,
    pointsForfeit,
    pointsPerSetWon,
    winBonusPoints,
    tieBreakerRule,
  ]);

  const reasonBadgeMap = useMemo(() => {
    const map = new Map<string, string>();
    standingsRows.forEach(r => {
      let cls = isPrint
        ? 'text-gray-700 bg-gray-100 border-gray-300'
        : 'text-[#8E9299] bg-[#0A0A0A] border-[#2A2B2F]';
      if (r.rankReasonType === 'wins') {
        cls = isPrint ? 'text-green-800 bg-green-50 border-green-300' : 'text-green-400 bg-green-500/10 border-green-500/25';
      } else if (r.rankReasonType === 'score') {
        cls = isPrint ? 'text-blue-800 bg-blue-50 border-blue-300' : 'text-blue-400 bg-blue-500/10 border-blue-500/25';
      } else if (r.rankReasonType === 'diff') {
        cls = isPrint ? 'text-amber-800 bg-amber-50 border-amber-300' : 'text-[#F27D26] bg-[#F27D26]/10 border-[#F27D26]/25';
      } else if (r.rankReasonType === 'h2h') {
        cls = isPrint ? 'text-indigo-800 bg-indigo-50 border-indigo-300' : 'text-indigo-400 bg-indigo-500/10 border-indigo-500/25';
      } else if (r.rankReasonType === 'rallyDiff') {
        cls = isPrint ? 'text-teal-800 bg-teal-50 border-teal-300' : 'text-teal-400 bg-teal-500/10 border-teal-500/25';
      } else if (r.rankReasonType === 'rallyPF') {
        cls = isPrint ? 'text-purple-800 bg-purple-50 border-purple-300' : 'text-purple-400 bg-purple-500/10 border-purple-500/25';
      } else if (r.rankReasonType === 'pf') {
        cls = isPrint ? 'text-pink-800 bg-pink-50 border-pink-300' : 'text-pink-400 bg-pink-500/10 border-pink-500/25';
      } else if (r.rankReasonType === 'forfeits') {
        cls = isPrint ? 'text-rose-800 bg-rose-50 border-rose-300' : 'text-rose-400 bg-rose-500/10 border-rose-500/25';
      }
      map.set(`${r.id ?? r.name}`, cls);
    });
    return map;
  }, [standingsRows, isPrint]);

  const visibleRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return standingsRows;
    return standingsRows.filter(
      r => r.name.toLowerCase().includes(q) || `#${r.rank}` === q
    );
  }, [standingsRows, tableSearch]);

  const totalCompletedMatches = useMemo(
    () => effectiveMatches.filter(m => m.status === 'completed').length,
    [effectiveMatches]
  );
  const totalMatchesCount = effectiveMatches.length;
  const completionPct =
    totalMatchesCount > 0 ? Math.round((totalCompletedMatches / totalMatchesCount) * 100) : 0;

  const leaderRow = standingsRows[0];
  const bestRpdRow = useMemo(() => {
    if (standingsRows.length === 0) return undefined;
    return [...standingsRows].sort((a, b) => b.rallyPointsDiff - a.rallyPointsDiff)[0];
  }, [standingsRows]);

  const exportMeta = useMemo<StandingsExportMeta>(() => {
    const scoringSummary =
      pointMode === 'sets_won'
        ? `${pointsPerSetWon} pt/set${winBonusPoints > 0 ? ` + ${winBonusPoints} win bonus` : ''}`
        : `Win ${pointsWin} / Loss ${pointsLoss} / Draw ${pointsDraw}`;
    const tieBreakerLabel =
      tieBreakerRule === 'h2h_first'
        ? 'Wins → MP → SD → H2H → RPD'
        : 'Wins → MP → SD → RPD → RPS';
    const filterLabel =
      isFilterActive && selectedPlayerIds.length > 0
        ? `${effectivePlayers.length}/${players.length} Players (${filterScope === 'h2h' ? 'H2H Only' : 'Overall'})`
        : undefined;

    return {
      tournamentName: tournament.name,
      sport: tournament.sport || 'Sports',
      tournamentType: tournament.type,
      scoringSummary,
      tieBreakerLabel,
      filterLabel,
      totalCompletedMatches,
      totalMatches: totalMatchesCount,
      generatedAtLabel: format(new Date(), 'MMM d, yyyy • h:mm a'),
    };
  }, [
    tournament,
    pointMode,
    pointsPerSetWon,
    winBonusPoints,
    pointsWin,
    pointsLoss,
    pointsDraw,
    tieBreakerRule,
    isFilterActive,
    selectedPlayerIds.length,
    effectivePlayers.length,
    players.length,
    filterScope,
    totalCompletedMatches,
    totalMatchesCount,
  ]);

  const toggleExpand = (key: string) => {
    setExpandedKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrint = () => {
    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      showToast('প্রিভিউতে প্রিন্ট ব্লক থাকলে "Copy → নতুন ট্যাবে খুলুন" ব্যবহার করুন।', 'info');
    }
    window.focus();
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const generatePoster = async (overrideCols?: StandingColumnKey[]) => {
    return renderStandingsPosterBlob(standingsRows, exportMeta, {
      theme: themeMode,
      visibleColumns: overrideCols ?? orderedVisibleColumns,
    });
  };

  const handleExportImage = async (action: 'share' | 'download' | 'preview' | 'copy-image') => {
    setIsExporting(true);
    setShowCopyMenu(false);
    try {
      const result = await generatePoster();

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
        showToast(`সিলেক্ট করা ${orderedVisibleColumns.length}টি কলামসহ PNG সেভ হয়েছে!`, 'success');
        return;
      }

      if (action === 'copy-image') {
        try {
          if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': result.blob })]);
            showToast('সিলেক্ট করা কলামসহ PNG ইমেজ কপি হয়েছে!', 'success');
            return;
          }
          throw new Error('Clipboard image unsupported');
        } catch {
          triggerBlobDownload(result.blob, result.fileName);
          showToast('এই ব্রাউজারে ইমেজ কপি সাপোর্ট করে না, তাই PNG সেভ করে দেওয়া হয়েছে।', 'info');
        }
        return;
      }

      const file = new File([result.blob], result.fileName, { type: 'image/png' });
      try {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${tournament.name} - Standings`,
            text: `${tournament.name} Official Standings`,
          });
          showToast('স্ট্যান্ডিং সফলভাবে শেয়ার করা হয়েছে।', 'success');
          return;
        }
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return;
      }
      triggerBlobDownload(result.blob, result.fileName);
      showToast('শেয়ার অপশন না থাকায় পূর্ণ PNG সেভ করা হয়েছে।', 'info');
    } catch (err) {
      console.error('Standings export failed:', err);
      showToast('ইমেজ তৈরি করতে সমস্যা হয়েছে।', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const applyPresetAndRefreshPreview = async (presetKey: 'essential' | 'standard' | 'all') => {
    const nextCols = STANDINGS_COLUMN_PRESETS[presetKey].keys;
    updateColumns(nextCols);
    if (!posterPreview) return;
    setIsExporting(true);
    try {
      const result = await generatePoster(nextCols);
      URL.revokeObjectURL(posterPreview.url);
      setPosterPreview({
        url: URL.createObjectURL(result.blob),
        blob: result.blob,
        fileName: result.fileName,
        width: result.width,
        height: result.height,
      });
    } catch {
      showToast('প্রিভিউ আপডেট করতে সমস্যা হয়েছে।', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyFormat = async (formatType: 'text' | 'tsv' | 'csv' | 'md') => {
    setShowCopyMenu(false);
    let output = '';
    let label = '';
    if (formatType === 'text') {
      output = formatStandingsAsText(standingsRows, exportMeta, orderedVisibleColumns);
      label = 'WhatsApp/Text';
    } else if (formatType === 'tsv') {
      output = formatStandingsAsTSV(standingsRows, exportMeta, orderedVisibleColumns);
      label = 'Excel/Sheets (TSV)';
    } else if (formatType === 'csv') {
      output = formatStandingsAsCSV(standingsRows, orderedVisibleColumns);
      label = 'CSV';
    } else {
      output = formatStandingsAsMarkdown(standingsRows, exportMeta, orderedVisibleColumns);
      label = 'Markdown';
    }
    const ok = await copyTextSafely(output);
    if (ok) {
      showToast(`${label} কপি হয়েছে (${orderedVisibleColumns.length}টি সিলেক্টেড কলাম)!`, 'success');
    } else {
      showToast('কপি করা যায়নি। অনুগ্রহ করে Excel বা PNG সেভ করুন।', 'error');
    }
  };

  const handleDownloadExcel = () => {
    try {
      downloadStandingsExcel(standingsRows, exportMeta, orderedVisibleColumns, partnerships);
      showToast(
        partnerships.length > 0
          ? 'Excel (.xlsx) ডাউনলোড হয়েছে (Partnerships শিটসহ)!'
          : 'Excel (.xlsx) ফাইল ডাউনলোড হয়েছে!',
        'success'
      );
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast('Excel ফাইল তৈরি করতে সমস্যা হয়েছে।', 'error');
    }
  };

  const renderTableCell = (row: StandingExportRow, key: StandingColumnKey) => {
    const badgeClass = reasonBadgeMap.get(`${row.id ?? row.name}`) || '';
    switch (key) {
      case 'played':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs', isPrint ? 'text-black' : 'text-white')}>{row.played}</td>;
      case 'remaining':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>{row.remaining}</td>;
      case 'wins':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', isPrint ? 'text-green-700' : 'text-green-400')}>{row.wins}</td>;
      case 'losses':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs', isPrint ? 'text-red-700' : 'text-red-400')}>{row.losses}</td>;
      case 'draws':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs', row.draws > 0 ? 'text-amber-400 font-bold' : 'text-[#8E9299]')}>{row.draws}</td>;
      case 'winRate':
        return (
          <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', row.played === 0 ? 'text-[#8E9299]' : row.winRate >= 70 ? 'text-green-500' : row.winRate >= 50 ? 'text-amber-400' : isPrint ? 'text-gray-700' : 'text-gray-300')}>
            {row.played > 0 ? `${row.winRate}%` : '—'}
          </td>
        );
      case 'score':
        return (
          <td key={key} className="py-3 px-2.5 text-center">
            <span className={cn('inline-flex items-center justify-center min-w-[34px] px-2 py-1 rounded-lg font-mono font-black text-xs', isPrint ? 'bg-orange-50 text-orange-700 border border-orange-200' : 'bg-[#F27D26]/15 text-[#F27D26]')}>
              {row.score}
            </span>
          </td>
        );
      case 'sets':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs whitespace-nowrap', isPrint ? 'text-gray-800' : 'text-gray-200')}>{row.pointsFor}-{row.pointsAgainst}</td>;
      case 'setDiff':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', row.pointsDiff > 0 ? 'text-amber-500' : row.pointsDiff < 0 ? 'text-red-400' : 'text-[#8E9299]')}>{formatSigned(row.pointsDiff)}</td>;
      case 'rallyPair':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs whitespace-nowrap', isPrint ? 'text-gray-700' : 'text-gray-300')}>{row.rallyPointsFor}-{row.rallyPointsAgainst}</td>;
      case 'rallyDiff':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', row.rallyPointsDiff > 0 ? 'text-teal-400' : row.rallyPointsDiff < 0 ? 'text-red-400' : 'text-[#8E9299]')}>{formatSigned(row.rallyPointsDiff)}</td>;
      case 'rallyFor':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs', isPrint ? 'text-purple-700' : 'text-purple-400')}>{row.rallyPointsFor}</td>;
      case 'rallyRatio':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', isPrint ? 'text-blue-700' : 'text-blue-400')}>{row.rallyRatio}</td>;
      case 'avgRallyDiff':
        return <td key={key} className={cn('py-3 px-2 text-center font-mono text-xs font-bold', row.avgRallyDiff.startsWith('+') ? 'text-teal-400' : row.avgRallyDiff.startsWith('-') ? 'text-red-400' : 'text-[#8E9299]')}>{row.avgRallyDiff}</td>;
      case 'streak':
        return (
          <td key={key} className="py-3 px-2 text-center">
            {row.streakType === 'NONE' ? (
              <span className="text-xs text-[#8E9299] font-mono">—</span>
            ) : (
              <span className={cn('text-[10px] font-mono font-black px-1.5 py-0.5 rounded inline-flex items-center gap-0.5', getFormPillClass(row.streakType, isPrint))}>
                {row.streakLabel}
              </span>
            )}
          </td>
        );
      case 'last5':
        return (
          <td key={key} className="py-3 px-2.5">
            <div className="flex items-center justify-center gap-1">
              {row.last5.length === 0 ? (
                <span className="text-[11px] font-mono text-[#8E9299]">—</span>
              ) : (
                row.last5.map((res, idx) => (
                  <span key={idx} className={cn('w-[19px] h-[19px] rounded text-[10px] font-mono font-black flex items-center justify-center', getFormPillClass(res, isPrint))}>
                    {res}
                  </span>
                ))
              )}
            </div>
          </td>
        );
      case 'reason':
        return (
          <td key={key} className="py-3 px-2.5">
            <div className="flex flex-col gap-0.5">
              <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded border leading-none whitespace-nowrap w-fit', badgeClass)}>
                {row.rankReasonLabel}
              </span>
              {row.h2hNote && <span className="text-[9px] font-mono text-indigo-400 whitespace-nowrap">{row.h2hNote}</span>}
            </div>
          </td>
        );
    }
  };

  const renderPrintCell = (row: StandingExportRow, key: StandingColumnKey) => {
    switch (key) {
      case 'played': return <td key={key} style={{ textAlign: 'center' }}>{row.played}</td>;
      case 'remaining': return <td key={key} style={{ textAlign: 'center' }}>{row.remaining}</td>;
      case 'wins': return <td key={key} style={{ textAlign: 'center', fontWeight: 700 }}>{row.wins}</td>;
      case 'losses': return <td key={key} style={{ textAlign: 'center' }}>{row.losses}</td>;
      case 'draws': return <td key={key} style={{ textAlign: 'center' }}>{row.draws}</td>;
      case 'winRate': return <td key={key} style={{ textAlign: 'center' }}>{row.played > 0 ? `${row.winRate}%` : '—'}</td>;
      case 'score': return <td key={key} style={{ textAlign: 'center', fontWeight: 800 }}>{row.score}</td>;
      case 'sets': return <td key={key} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{row.pointsFor}-{row.pointsAgainst}</td>;
      case 'setDiff': return <td key={key} style={{ textAlign: 'center', fontWeight: 700 }}>{formatSigned(row.pointsDiff)}</td>;
      case 'rallyPair': return <td key={key} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{row.rallyPointsFor}-{row.rallyPointsAgainst}</td>;
      case 'rallyDiff': return <td key={key} style={{ textAlign: 'center', fontWeight: 700 }}>{formatSigned(row.rallyPointsDiff)}</td>;
      case 'rallyFor': return <td key={key} style={{ textAlign: 'center' }}>{row.rallyPointsFor}</td>;
      case 'rallyRatio': return <td key={key} style={{ textAlign: 'center' }}>{row.rallyRatio}</td>;
      case 'avgRallyDiff': return <td key={key} style={{ textAlign: 'center' }}>{row.avgRallyDiff}</td>;
      case 'streak': return <td key={key} style={{ textAlign: 'center', fontWeight: 700 }}>{row.streakLabel}</td>;
      case 'last5': return <td key={key} style={{ textAlign: 'center', letterSpacing: '0.08em' }}>{row.last5.join('') || '—'}</td>;
      case 'reason': return <td key={key}>{row.rankReasonShort}{row.h2hNote ? ` (${row.h2hNote})` : ''}</td>;
    }
  };

  const renderExpandedDetails = (row: StandingExportRow, colSpan?: number) => {
    const badgeClass = reasonBadgeMap.get(`${row.id ?? row.name}`) || '';
    const inner = (
      <div
        className={cn(
          'p-4 space-y-4 text-left',
          isPrint
            ? 'bg-gray-50 border-t border-gray-200 text-black'
            : 'bg-[#0C0D10] border-t border-[#2A2B2F]/80 text-white'
        )}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className={cn('rounded-xl p-3 border space-y-1.5', isPrint ? 'bg-white border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={cn('text-[10px] font-mono uppercase tracking-widest flex items-center gap-1.5', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>
                <Info size={12} className="text-[#F27D26]" /> র‍্যাংক নির্ধারণের কারণ
              </span>
              <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', badgeClass)}>
                {row.rankReasonLabel}
              </span>
            </div>
            <p className={cn('text-xs leading-relaxed', isPrint ? 'text-gray-700' : 'text-gray-200')}>
              {row.rankReasonDesc}
            </p>
            {row.h2hNote && <p className="text-[11px] font-mono font-bold text-indigo-400 pt-0.5">{row.h2hNote}</p>}
          </div>

          <div className={cn('rounded-xl p-3 border space-y-2', isPrint ? 'bg-white border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
            <span className={cn('text-[10px] font-mono uppercase tracking-widest block', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>
              পয়েন্ট ও পারফরম্যান্স ব্রেকডাউন
            </span>
            <p className={cn('text-xs font-mono font-bold', isPrint ? 'text-orange-700' : 'text-[#F27D26]')}>
              {row.scoreFormula}
            </p>
            <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px] font-mono">
              <div className={cn('rounded-lg px-2 py-1 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
                <span className={cn('block text-[9px]', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>Set Ratio</span>
                <strong className={isPrint ? 'text-black' : 'text-amber-400'}>{row.setRatio}</strong>
              </div>
              <div className={cn('rounded-lg px-2 py-1 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
                <span className={cn('block text-[9px]', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>Rally Ratio</span>
                <strong className={isPrint ? 'text-black' : 'text-blue-400'}>{row.rallyRatio}</strong>
              </div>
              <div className={cn('rounded-lg px-2 py-1 border', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
                <span className={cn('block text-[9px]', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>Avg RPD</span>
                <strong className={isPrint ? 'text-black' : 'text-teal-400'}>{row.avgRallyDiff}</strong>
              </div>
            </div>
            {row.forfeitLosses > 0 && (
              <p className="text-[11px] text-rose-400 font-medium">Walkover / Forfeit পরাজয়: {row.forfeitLosses} টি</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className={cn('text-[10px] font-mono uppercase tracking-widest', isPrint ? 'text-gray-600' : 'text-[#8E9299]')}>
              ম্যাচভিত্তিক ফলাফল ({row.played} সম্পন্ন • {row.remaining} বাকি)
            </span>
            {row.id && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onPlayerClick(row.id!);
                }}
                className={cn(
                  'text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition-all',
                  isPrint
                    ? 'bg-orange-50 text-orange-700 border-orange-300 hover:bg-orange-100'
                    : 'bg-[#F27D26]/15 text-[#F27D26] border-[#F27D26]/30 hover:bg-[#F27D26]/25'
                )}
              >
                <User size={12} /> সম্পূর্ণ প্রোফাইল দেখুন
              </button>
            )}
          </div>

          {row.matches.length === 0 ? (
            <p className={cn('text-xs italic', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>এখনও কোনো ম্যাচ নির্ধারিত হয়নি।</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {row.matches.map((m, idx) => (
                <div
                  key={`${m.matchId ?? idx}`}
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
                          m.result === 'PENDING' ? (isPrint ? 'bg-gray-100 text-gray-500' : 'bg-[#2A2B2F] text-[#8E9299]') : getFormPillClass(m.result, isPrint)
                        )}
                      >
                        {m.result === 'PENDING' ? '•' : m.result}
                      </span>
                      <span className={cn('text-xs font-bold truncate', isPrint ? 'text-black' : 'text-white')}>vs {m.opponentName}</span>
                    </div>
                    <p className={cn('text-[10px] font-mono mt-0.5 truncate', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>
                      R{m.round}
                      {m.partnerName ? ` • w/ ${m.partnerName}` : ''}
                      {m.result !== 'PENDING' ? ` • ${m.setScoresText}` : ' • Pending'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={cn('text-xs font-mono font-black', m.result === 'W' ? 'text-green-500' : m.result === 'L' ? 'text-red-400' : m.result === 'D' ? 'text-amber-400' : isPrint ? 'text-gray-400' : 'text-[#8E9299]')}>
                      {m.scoreText}
                    </span>
                    {m.isForfeit && <span className="block text-[9px] text-rose-400 font-bold">W/O</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );

    if (colSpan !== undefined) {
      return (
        <tr>
          <td colSpan={colSpan} className="p-0">{inner}</td>
        </tr>
      );
    }
    return inner;
  };

  const tableMinWidth = Math.max(520, 260 + orderedVisibleColumns.reduce((s, k) => s + STANDINGS_COLUMN_MAP[k].posterWidth * 0.9, 0));

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      {toast && (
        <div
          className={cn(
            'no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-bold flex items-center gap-2 max-w-[92vw] animate-in fade-in slide-in-from-bottom-2 duration-200',
            toast.tone === 'success'
              ? 'bg-[#102016] border-green-500/40 text-green-300'
              : toast.tone === 'error'
                ? 'bg-[#251215] border-red-500/40 text-red-300'
                : 'bg-[#1F1810] border-[#F27D26]/40 text-orange-200'
          )}
        >
          {toast.tone === 'success' ? <Check size={14} className="shrink-0" /> : <Info size={14} className="shrink-0" />}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}

      {/* ==================== ON-SCREEN VIEW ==================== */}
      <div className="standings-screen-only space-y-4">
        {/* Action Toolbar */}
        <div className="no-print flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Theme + View + Columns */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
                <button
                  onClick={() => setThemeMode('epic')}
                  className={cn('px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-1.5', themeMode === 'epic' ? 'bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20' : 'text-[#8E9299] hover:text-white')}
                >
                  <Zap size={12} /> Epic
                </button>
                <button
                  onClick={() => setThemeMode('print')}
                  className={cn('px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-1.5', themeMode === 'print' ? 'bg-white text-black shadow-lg shadow-white/20' : 'text-[#8E9299] hover:text-white')}
                >
                  <Printer size={12} /> Light
                </button>
              </div>

              <div className="flex bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
                <button
                  onClick={() => setViewMode('cards')}
                  className={cn('px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded transition-all flex items-center gap-1', viewMode === 'cards' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299] hover:text-white')}
                >
                  <LayoutGrid size={12} /> Cards
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={cn('px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded transition-all flex items-center gap-1', viewMode === 'table' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299] hover:text-white')}
                >
                  <Table2 size={12} /> Table
                </button>
              </div>

              {/* CUSTOM COLUMN PICKER */}
              <div className="relative" ref={columnsMenuRef}>
                <button
                  onClick={() => setShowColumnsMenu(v => !v)}
                  className={cn(
                    'h-9 px-3 rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5 border transition-all',
                    showColumnsMenu
                      ? 'bg-[#F27D26] text-white border-[#F27D26]'
                      : 'bg-[#151619] text-white hover:bg-[#2A2B2F] border-[#2A2B2F]'
                  )}
                  title="কোন কোন কলাম দেখাবেন, প্রিন্ট/কপি/ইমেজে যাবে তা নির্বাচন করুন"
                >
                  <Columns3 size={13} className={showColumnsMenu ? '' : 'text-[#F27D26]'} />
                  Columns ({orderedVisibleColumns.length}/{STANDINGS_COLUMNS.length})
                  <ChevronDown size={12} />
                </button>

                {showColumnsMenu && (
                  <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto mt-2 sm:w-80 rounded-2xl bg-[#151619] border border-[#2A2B2F] shadow-2xl p-3.5 z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150 max-h-[75vh] overflow-y-auto">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2A2B2F]">
                      <div>
                        <p className="text-xs font-black text-white">কলাম কন্ট্রোল (Columns)</p>
                        <p className="text-[10px] text-[#8E9299]">টেবিল, প্রিন্ট, কপি, PNG ও Excel-এ এই সিলেকশন কাজ করবে</p>
                      </div>
                      <button
                        onClick={() => setShowColumnsMenu(false)}
                        className="p-1 rounded-lg text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {/* Quick Presets */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(['essential', 'standard', 'all'] as const).map(pk => {
                        const preset = STANDINGS_COLUMN_PRESETS[pk];
                        const isActive =
                          preset.keys.length === orderedVisibleColumns.length &&
                          preset.keys.every(k => orderedVisibleColumns.includes(k));
                        return (
                          <button
                            key={pk}
                            onClick={() => updateColumns(preset.keys)}
                            className={cn(
                              'px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all',
                              isActive
                                ? 'bg-[#F27D26] text-white border-[#F27D26]'
                                : 'bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]'
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <button
                        onClick={() => updateColumns(DEFAULT_VISIBLE_COLUMNS)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold text-[#8E9299] hover:text-white flex items-center gap-1 ml-auto"
                        title="ডিফল্ট কলামে ফিরুন"
                      >
                        <RotateCcw size={11} /> Reset
                      </button>
                    </div>

                    {/* Grouped Checkboxes */}
                    <div className="space-y-2.5">
                      {COLUMN_GROUPS.map(group => {
                        const groupCols = STANDINGS_COLUMNS.filter(c => c.group === group);
                        return (
                          <div key={group} className="space-y-1.5">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">{group}</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {groupCols.map(col => {
                                const checked = visibleColumns.includes(col.key);
                                return (
                                  <button
                                    key={col.key}
                                    type="button"
                                    onClick={() => toggleColumn(col.key)}
                                    className={cn(
                                      'px-2.5 py-1.5 rounded-lg border text-left transition-all flex items-center justify-between gap-1.5',
                                      checked
                                        ? 'bg-[#F27D26]/12 border-[#F27D26]/50 text-white'
                                        : 'bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299] hover:text-white'
                                    )}
                                  >
                                    <div className="min-w-0">
                                      <span className="block text-[11px] font-mono font-black leading-none">{col.shortLabel}</span>
                                      <span className="block text-[9px] text-[#8E9299] truncate mt-0.5">{col.label}</span>
                                    </div>
                                    <span
                                      className={cn(
                                        'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                                        checked ? 'bg-[#F27D26] border-[#F27D26] text-white' : 'border-[#3A3B3F]'
                                      )}
                                    >
                                      {checked && <Check size={10} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[10px] text-[#8E9299] bg-[#0A0A0A] rounded-lg px-2.5 py-1.5 border border-[#2A2B2F]">
                      <strong>Rank (#)</strong> এবং <strong>Player</strong> কলাম সবসময় পিন করা থাকবে।
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Filter + Export Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={openFilterModal}
                className={cn(
                  'h-9 px-3 rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5 border transition-all',
                  isFilterActive
                    ? 'bg-[#F27D26] text-white border-[#F27D26] shadow-lg shadow-[#F27D26]/20'
                    : 'bg-[#151619] text-white hover:bg-[#2A2B2F] border-[#2A2B2F]'
                )}
              >
                <Filter size={13} className={isFilterActive ? '' : 'text-[#F27D26]'} />
                {isFilterActive ? `${selectedPlayerIds.length}/${players.length}` : `Filter (${players.length})`}
              </button>

              <button
                onClick={handlePrint}
                className="h-9 px-3 rounded-lg bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5"
                title="সিলেক্টেড কলামসহ A4 ল্যান্ডস্কেপ প্রিন্ট"
              >
                <Printer size={13} /> Print
              </button>

              <button
                onClick={() => handleExportImage('preview')}
                disabled={isExporting}
                className="h-9 px-3 rounded-lg bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60"
                title="সিলেক্টেড কলামের PNG ইমেজ প্রিভিউ"
              >
                {isExporting ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} className="text-[#F27D26]" />}
                Image
              </button>

              <button
                onClick={() => handleExportImage('share')}
                disabled={isExporting}
                className="h-9 px-3 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60"
              >
                <Share2 size={13} /> Share
              </button>

              <button
                onClick={() => handleExportImage('download')}
                disabled={isExporting}
                className="h-9 px-3 rounded-lg bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60"
              >
                <Download size={13} /> PNG
              </button>

              <button
                onClick={handleDownloadExcel}
                className="h-9 px-3 rounded-lg bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-emerald-400 font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5"
              >
                <FileSpreadsheet size={13} /> Excel
              </button>

              <div className="relative" ref={copyMenuRef}>
                <button
                  onClick={() => setShowCopyMenu(v => !v)}
                  className="h-9 px-3 rounded-lg bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-white font-bold text-[10px] uppercase tracking-widest flex items-center gap-1.5"
                >
                  <Copy size={13} /> Copy <ChevronDown size={12} />
                </button>
                {showCopyMenu && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#151619] border border-[#2A2B2F] shadow-2xl p-1.5 z-40 space-y-0.5 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-3 py-1.5 text-[10px] font-mono text-[#8E9299] border-b border-[#2A2B2F] mb-1">
                      Using {orderedVisibleColumns.length} selected columns
                    </div>
                    <button onClick={() => handleCopyFormat('text')} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <FileText size={14} className="text-green-400 shrink-0" />
                      <div>
                        <div>WhatsApp / Text কপি</div>
                        <div className="text-[10px] font-normal text-[#8E9299]">সিলেক্টেড কলামসহ মেসেজ</div>
                      </div>
                    </button>
                    <button onClick={() => handleCopyFormat('tsv')} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <FileSpreadsheet size={14} className="text-emerald-400 shrink-0" />
                      <div>
                        <div>Excel / Sheets (TSV)</div>
                        <div className="text-[10px] font-normal text-[#8E9299]">সরাসরি পেস্ট করলেই কলাম হয়</div>
                      </div>
                    </button>
                    <button onClick={() => handleCopyFormat('csv')} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <Table2 size={14} className="text-blue-400 shrink-0" />
                      <div>CSV ডেটা কপি</div>
                    </button>
                    <button onClick={() => handleCopyFormat('md')} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <FileText size={14} className="text-purple-400 shrink-0" />
                      <div>Markdown টেবিল কপি</div>
                    </button>
                    <div className="border-t border-[#2A2B2F] my-1" />
                    <button onClick={() => handleExportImage('copy-image')} disabled={isExporting} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <Copy size={14} className="text-[#F27D26] shrink-0" />
                      <div>PNG ইমেজ কপি (Zero Crop)</div>
                    </button>
                    <button onClick={() => window.open(window.location.href, '_blank', 'noopener,noreferrer')} className="w-full px-3 py-2 rounded-lg text-left text-xs font-bold text-[#8E9299] hover:text-white hover:bg-[#2A2B2F] flex items-center gap-2.5">
                      <ExternalLink size={14} className="shrink-0" />
                      <div>নতুন ট্যাবে খুলুন (Print)</div>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Active Filter Banner */}
        {isFilterActive && selectedPlayerIds.length > 0 && (
          <div className="no-print bg-[#F27D26]/10 border border-[#F27D26]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F27D26]/20 text-[#F27D26] flex items-center justify-center shrink-0">
                <Filter size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs font-bold text-white">ফিল্টারকৃত ফিল্ড অবস্থান ({effectivePlayers.length} জন খেলোয়াড়)</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F27D26] text-white font-mono font-bold">
                    {filterScope === 'h2h' ? 'সরাসরি নিজেদের ম্যাচ (H2H)' : 'সকল ম্যাচের ওভারঅল স্কোর'}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => setFilterScope(filterScope === 'h2h' ? 'overall' : 'h2h')} className="px-3 py-1.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-xs font-bold text-white border border-[#3A3B3F]">
                {filterScope === 'h2h' ? 'ওভারঅল দেখুন' : 'H2H দেখুন'}
              </button>
              <button onClick={openFilterModal} className="px-3 py-1.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-xs font-bold text-white border border-[#3A3B3F]">
                পরিবর্তন
              </button>
              <button onClick={() => { setIsFilterActive(false); setSelectedPlayerIds([]); }} className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 hover:bg-rose-500/30">
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Main Standings Surface */}
        <div className={cn('space-y-4 transition-colors duration-300', isPrint ? 'bg-white text-black p-4 sm:p-6 rounded-3xl border border-gray-200' : '')}>
          {isPrint && (
            <div className="border-b-2 border-black pb-3">
              <h2 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tighter text-black leading-none mb-1.5">{tournament.name}</h2>
              <p className="text-[11px] font-mono text-gray-500 uppercase tracking-[0.25em]">
                Tournament Standings {exportMeta.filterLabel ? `(${exportMeta.filterLabel})` : ''} • {exportMeta.generatedAtLabel}
              </p>
            </div>
          )}

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className={cn('rounded-2xl border p-3.5 space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">
                <Trophy size={12} className="text-yellow-400" /> Leader
              </div>
              <p className={cn('text-sm sm:text-base font-black truncate', isPrint ? 'text-black' : 'text-[#F27D26]')}>{leaderRow ? leaderRow.name : '—'}</p>
              <p className={cn('text-[11px] font-mono', isPrint ? 'text-gray-600' : 'text-[#8E9299]')}>
                {leaderRow ? `${leaderRow.wins}W-${leaderRow.losses}L • ${leaderRow.score} MP` : 'No matches yet'}
              </p>
            </div>

            <div className={cn('rounded-2xl border p-3.5 space-y-1.5', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">
                <TrendingUp size={12} className="text-green-400" /> Progress
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn('text-sm sm:text-base font-black font-mono', isPrint ? 'text-black' : 'text-white')}>{totalCompletedMatches}/{totalMatchesCount}</p>
                <span className={cn('text-[11px] font-mono font-bold', isPrint ? 'text-green-700' : 'text-green-400')}>{completionPct}%</span>
              </div>
              <div className={cn('w-full h-1.5 rounded-full overflow-hidden', isPrint ? 'bg-gray-200' : 'bg-[#0A0A0A]')}>
                <div className="h-full bg-[#F27D26] rounded-full transition-all duration-300" style={{ width: `${completionPct}%` }} />
              </div>
            </div>

            <div className={cn('rounded-2xl border p-3.5 space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">
                <Award size={12} className="text-teal-400" /> Best Rally Diff
              </div>
              <p className={cn('text-sm sm:text-base font-black font-mono', isPrint ? 'text-teal-700' : 'text-teal-400')}>{bestRpdRow ? formatSigned(bestRpdRow.rallyPointsDiff) : '—'}</p>
              <p className={cn('text-[11px] font-mono truncate', isPrint ? 'text-gray-600' : 'text-[#8E9299]')}>
                {bestRpdRow ? `${bestRpdRow.name} (${bestRpdRow.rallyPointsFor}-${bestRpdRow.rallyPointsAgainst})` : '—'}
              </p>
            </div>

            <div className={cn('rounded-2xl border p-3.5 space-y-1', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#151619] border-[#2A2B2F]')}>
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">
                <Info size={12} className="text-blue-400" /> Active Rules
              </div>
              <p className={cn('text-xs sm:text-sm font-bold truncate', isPrint ? 'text-black' : 'text-white')}>{exportMeta.scoringSummary}</p>
              <p className={cn('text-[10px] font-mono truncate', isPrint ? 'text-gray-600' : 'text-[#8E9299]')}>{exportMeta.tieBreakerLabel}</p>
            </div>
          </div>

          {/* Search & Hint */}
          {standingsRows.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 no-print">
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={e => setTableSearch(e.target.value)}
                  placeholder="প্লেয়ার খুঁজুন বা #র‍্যাংক..."
                  className={cn('w-full pl-9 pr-8 py-2 rounded-xl text-xs border transition-all', isPrint ? 'bg-gray-50 border-gray-300 text-black placeholder-gray-400' : 'bg-[#151619] border-[#2A2B2F] text-white placeholder-[#8E9299]/60')}
                />
                {tableSearch && (
                  <button onClick={() => setTableSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E9299] hover:text-white">
                    <X size={13} />
                  </button>
                )}
              </div>
              <p className={cn('text-[11px] flex items-center gap-1.5', isPrint ? 'text-gray-500' : 'text-[#8E9299]')}>
                <Info size={12} className="text-[#F27D26] shrink-0" />
                যেকোনো প্লেয়ারে ট্যাপ করলে র‍্যাংকের কারণ ও সব ম্যাচের ফলাফল দেখতে পাবেন।
              </p>
            </div>
          )}

          {/* ==================== MODE 1: COLUMN-AWARE MOBILE CARDS ==================== */}
          {viewMode === 'cards' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleRows.map(row => {
                const rowKey = `${row.id ?? row.name}`;
                const isExpanded = Boolean(expandedKeys[rowKey]);
                const badgeClass = reasonBadgeMap.get(rowKey) || '';

                const cardMetrics: { label: string; value: string; colorClass: string }[] = [];
                if (hasCol('played')) cardMetrics.push({ label: 'P', value: `${row.played}`, colorClass: isPrint ? 'text-black' : 'text-white' });
                if (hasCol('remaining')) cardMetrics.push({ label: 'REM', value: `${row.remaining}`, colorClass: 'text-[#8E9299]' });
                if (hasCol('wins')) cardMetrics.push({ label: 'W', value: `${row.wins}`, colorClass: 'text-green-500' });
                if (hasCol('losses')) cardMetrics.push({ label: 'L', value: `${row.losses}`, colorClass: 'text-red-400' });
                if (hasCol('draws')) cardMetrics.push({ label: 'D', value: `${row.draws}`, colorClass: 'text-amber-400' });
                if (hasCol('winRate')) cardMetrics.push({ label: 'WIN%', value: row.played > 0 ? `${row.winRate}%` : '—', colorClass: row.winRate >= 70 ? 'text-green-500' : 'text-amber-400' });
                if (hasCol('sets')) cardMetrics.push({ label: 'SW-SL', value: `${row.pointsFor}-${row.pointsAgainst}`, colorClass: isPrint ? 'text-black' : 'text-white' });
                if (hasCol('setDiff')) cardMetrics.push({ label: 'SD', value: formatSigned(row.pointsDiff), colorClass: row.pointsDiff >= 0 ? 'text-amber-500' : 'text-red-400' });
                if (hasCol('rallyPair')) cardMetrics.push({ label: 'RF-RA', value: `${row.rallyPointsFor}-${row.rallyPointsAgainst}`, colorClass: isPrint ? 'text-gray-700' : 'text-gray-200' });
                if (hasCol('rallyDiff')) cardMetrics.push({ label: 'RPD', value: formatSigned(row.rallyPointsDiff), colorClass: row.rallyPointsDiff >= 0 ? 'text-teal-400' : 'text-red-400' });
                if (hasCol('rallyFor')) cardMetrics.push({ label: 'RPS', value: `${row.rallyPointsFor}`, colorClass: 'text-purple-400' });
                if (hasCol('rallyRatio')) cardMetrics.push({ label: 'RATIO', value: row.rallyRatio, colorClass: 'text-blue-400' });
                if (hasCol('avgRallyDiff')) cardMetrics.push({ label: 'AVG', value: row.avgRallyDiff, colorClass: 'text-teal-400' });

                return (
                  <div key={rowKey} className={cn('rounded-2xl border overflow-hidden transition-all', isPrint ? 'bg-white border-gray-300 text-black' : 'bg-[#151619] border-[#2A2B2F]')}>
                    <button type="button" onClick={() => toggleExpand(rowKey)} className="w-full p-4 text-left space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={cn('w-9 h-9 rounded-xl border font-mono font-black text-sm flex items-center justify-center shrink-0', getRankBadgeStyles(row.rank, isPrint))}>
                            #{row.rank}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={cn('font-black text-base truncate', isPrint ? 'text-black' : row.rank === 1 ? 'text-[#F27D26]' : 'text-white')}>{row.name}</span>
                              {hasCol('streak') && row.streakType !== 'NONE' && (
                                <span className={cn('text-[10px] font-mono font-black px-1.5 py-0.5 rounded inline-flex items-center gap-0.5', getFormPillClass(row.streakType, isPrint))}>
                                  {row.streakType === 'W' && row.streakCount >= 2 && <Flame size={10} />}
                                  {row.streakLabel}
                                </span>
                              )}
                            </div>
                            {hasCol('reason') && (
                              <span className={cn('inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border', badgeClass)}>
                                {row.rankReasonLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasCol('score') && (
                            <div className={cn('px-2.5 py-1 rounded-xl border text-center', isPrint ? 'bg-orange-50 border-orange-300 text-orange-700' : 'bg-[#F27D26]/15 border-[#F27D26]/30 text-[#F27D26]')}>
                              <span className="block text-[9px] font-mono leading-none opacity-80">MP</span>
                              <span className="text-lg font-black font-mono leading-tight">{row.score}</span>
                            </div>
                          )}
                          {isExpanded ? <ChevronUp size={16} className="text-[#8E9299]" /> : <ChevronDown size={16} className="text-[#8E9299]" />}
                        </div>
                      </div>

                      {cardMetrics.length > 0 && (
                        <div className={cn('grid grid-cols-3 sm:grid-cols-4 gap-1.5 rounded-xl p-2.5 border text-center font-mono', isPrint ? 'bg-gray-50 border-gray-200' : 'bg-[#0A0A0A] border-[#2A2B2F]')}>
                          {cardMetrics.map(cm => (
                            <div key={cm.label} className="py-0.5">
                              <span className="block text-[8.5px] text-[#8E9299]">{cm.label}</span>
                              <span className={cn('text-xs font-black', cm.colorClass)}>{cm.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {hasCol('last5') && (
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="text-[#8E9299] uppercase tracking-wider">Last 5 Form</span>
                          <div className="flex items-center gap-1">
                            {row.last5.length === 0 ? (
                              <span className="text-[#8E9299]">—</span>
                            ) : (
                              row.last5.map((res, idx) => (
                                <span key={idx} className={cn('w-5 h-5 rounded text-[10px] font-mono font-black flex items-center justify-center', getFormPillClass(res, isPrint))}>
                                  {res}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </button>

                    {isExpanded && renderExpandedDetails(row)}
                  </div>
                );
              })}

              {visibleRows.length === 0 && (
                <div className="col-span-full rounded-2xl border border-[#2A2B2F] bg-[#151619] p-10 text-center text-[#8E9299] text-sm">
                  কোনো ডেটা পাওয়া যায়নি।
                </div>
              )}
            </div>
          )}

          {/* ==================== MODE 2: COLUMN-CONTROLLED TABLE ==================== */}
          {viewMode === 'table' && (
            <div className={cn('rounded-3xl border overflow-hidden transition-colors duration-300', isPrint ? 'bg-white border-gray-300 text-black' : 'bg-[#151619] border-[#2A2B2F]')}>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse" style={{ minWidth: `${tableMinWidth}px` }}>
                  <thead>
                    <tr className={cn('border-b text-[10px] font-mono uppercase tracking-wider', isPrint ? 'bg-gray-100 border-black text-gray-700' : 'bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]')}>
                      <th className="py-3.5 px-3 text-center w-14">Rank</th>
                      <th className="py-3.5 px-3">Player</th>
                      {orderedVisibleColumns.map(key => {
                        const col = STANDINGS_COLUMN_MAP[key];
                        return (
                          <th key={key} className={cn('py-3.5 px-2', col.align === 'left' ? 'text-left' : 'text-center')} title={col.tooltip}>
                            {col.shortLabel}
                          </th>
                        );
                      })}
                      <th className="py-3.5 px-2 text-center w-9" />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(row => {
                      const rowKey = `${row.id ?? row.name}`;
                      const isExpanded = Boolean(expandedKeys[rowKey]);
                      const colCount = orderedVisibleColumns.length + 3;

                      return (
                        <React.Fragment key={rowKey}>
                          <tr
                            onClick={() => toggleExpand(rowKey)}
                            className={cn(
                              'border-b cursor-pointer transition-colors',
                              isPrint ? 'border-gray-200 hover:bg-gray-50' : 'border-[#2A2B2F] hover:bg-white/[0.03]',
                              isExpanded && (isPrint ? 'bg-gray-50' : 'bg-white/[0.03]')
                            )}
                          >
                            <td className="py-3 px-3 text-center">
                              <span className={cn('inline-flex items-center justify-center w-8 h-7 rounded-lg border font-mono font-black text-xs', getRankBadgeStyles(row.rank, isPrint))}>
                                #{row.rank}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={cn('font-bold text-sm', isPrint ? 'text-black' : row.rank === 1 ? 'text-[#F27D26]' : 'text-white')}>{row.name}</span>
                                {row.forfeitLosses > 0 && (
                                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400">F:{row.forfeitLosses}</span>
                                )}
                              </div>
                            </td>
                            {orderedVisibleColumns.map(key => renderTableCell(row, key))}
                            <td className="py-3 px-2 text-center text-[#8E9299]">
                              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            </td>
                          </tr>
                          {isExpanded && renderExpandedDetails(row, colCount)}
                        </React.Fragment>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={orderedVisibleColumns.length + 3} className="p-8 text-center text-[#8E9299] text-sm">
                          কোনো ডেটা পাওয়া যায়নি।
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Dynamic Legend Bar matching selected columns */}
              <div className={cn('px-5 py-3 text-[10px] border-t flex flex-wrap gap-x-4 gap-y-1.5 font-mono justify-center sm:justify-start', isPrint ? 'border-gray-200 text-gray-600 bg-gray-50' : 'border-[#2A2B2F] text-[#8E9299] bg-[#0A0A0A]/50')}>
                {orderedVisibleColumns.map(key => (
                  <span key={key}>
                    <strong className={isPrint ? 'text-black' : 'text-white'}>{STANDINGS_COLUMN_MAP[key].shortLabel}</strong>: {STANDINGS_COLUMN_MAP[key].label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Partnership Synergy Section */}
          {renderSynergySection && renderSynergySection(effectivePlayers, effectiveMatches, isPrint)}

          {isPrint && (
            <div className="text-center pt-3 border-t border-gray-200">
              <p className="text-[9px] font-mono text-gray-400 uppercase tracking-[0.3em]">Generated by Tournament Hero App</p>
            </div>
          )}
        </div>
      </div>

      {/* ==================== DEDICATED ZERO-CROP PRINT SHEET (A4 Landscape, Column-Aware) ==================== */}
      <div className="standings-print-sheet">
        <div style={{ borderBottom: '2px solid #0F172A', paddingBottom: '8px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.2em', color: '#EA580C', textTransform: 'uppercase' }}>
              Tournament Hero • Official Standings
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 900, textTransform: 'uppercase', margin: '2px 0 0 0', lineHeight: 1.1 }}>
              {tournament.name}
            </h1>
            <div style={{ fontSize: '10px', color: '#475569', marginTop: '3px' }}>
              {exportMeta.sport} • {exportMeta.scoringSummary} • Tie-break: {exportMeta.tieBreakerLabel}
              {exportMeta.filterLabel ? ` • Filter: ${exportMeta.filterLabel}` : ''}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '9.5px', color: '#334155', lineHeight: 1.4 }}>
            <div><strong>Progress:</strong> {totalCompletedMatches}/{totalMatchesCount} ({completionPct}%)</div>
            <div><strong>Columns:</strong> {orderedVisibleColumns.length} selected</div>
            <div>{exportMeta.generatedAtLabel}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th style={{ textAlign: 'left' }}>Player</th>
              {orderedVisibleColumns.map(key => (
                <th key={key} style={{ textAlign: STANDINGS_COLUMN_MAP[key].align === 'left' ? 'left' : 'center' }}>
                  {STANDINGS_COLUMN_MAP[key].shortLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standingsRows.map(r => (
              <tr key={`${r.id ?? r.name}`}>
                <td style={{ textAlign: 'center', fontWeight: 800 }}>#{r.rank}</td>
                <td style={{ fontWeight: 700 }}>
                  {r.name}
                  {r.forfeitLosses > 0 ? ` (F:${r.forfeitLosses})` : ''}
                </td>
                {orderedVisibleColumns.map(key => renderPrintCell(r, key))}
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginTop: '6px', fontSize: '8.5px', color: '#475569' }}>
          <strong>Legend:</strong>{' '}
          {orderedVisibleColumns.map(k => `${STANDINGS_COLUMN_MAP[k].shortLabel}=${STANDINGS_COLUMN_MAP[k].label}`).join(', ')}
        </div>

        {/* Partnership Summary on print sheet for American Doubles */}
        {partnerships.length > 0 && (
          <div style={{ marginTop: '14px' }}>
            <div style={{ fontSize: '11px', fontWeight: 900, textTransform: 'uppercase', marginBottom: '5px', borderBottom: '1px solid #0F172A', paddingBottom: '3px' }}>
              American Doubles — Partnership Synergy Rankings ({partnerships.length} Duos)
            </div>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tier</th>
                  <th style={{ textAlign: 'left' }}>Partnership Duo</th>
                  <th>P</th>
                  <th>W-L</th>
                  <th>Win%</th>
                  <th>Sets</th>
                  <th>Rally</th>
                  <th>RPD</th>
                  <th>Avg</th>
                  <th>SWP</th>
                  <th>CLT</th>
                  <th>Strk</th>
                  <th>Synergy</th>
                </tr>
              </thead>
              <tbody>
                {partnerships.map(p => (
                  <tr key={`${p.p1Id}-${p.p2Id}`}>
                    <td style={{ textAlign: 'center', fontWeight: 800 }}>#{p.rank}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{p.tier}</td>
                    <td style={{ fontWeight: 700 }}>{p.p1Name} + {p.p2Name}</td>
                    <td style={{ textAlign: 'center' }}>{p.played}</td>
                    <td style={{ textAlign: 'center' }}>{p.wins}-{p.losses}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{p.winRate}%</td>
                    <td style={{ textAlign: 'center' }}>{p.setsFor}-{p.setsAgainst}</td>
                    <td style={{ textAlign: 'center' }}>{p.rallyFor}-{p.rallyAgainst}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{formatSigned(p.rallyDiff)}</td>
                    <td style={{ textAlign: 'center' }}>{p.avgRallyDiff > 0 ? `+${p.avgRallyDiff.toFixed(1)}` : p.avgRallyDiff.toFixed(1)}</td>
                    <td style={{ textAlign: 'center' }}>{p.cleanSweeps}</td>
                    <td style={{ textAlign: 'center' }}>{p.clutchWins}</td>
                    <td style={{ textAlign: 'center' }}>{p.streakLabel}</td>
                    <td style={{ textAlign: 'center', fontWeight: 800 }}>{p.synergyRating}/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ==================== FULL POSTER IMAGE PREVIEW MODAL ==================== */}
      {posterPreview && (
        <div className="no-print fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[#2A2B2F] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  সিলেক্টেড কলামের আনক্রপড ইমেজ ({orderedVisibleColumns.length} কলাম • {posterPreview.width}×{posterPreview.height}px)
                </h3>
                <p className="text-[11px] text-[#8E9299]">
                  মোবাইলে ইমেজটির ওপর চেপে ধরেও Save/Share করতে পারবেন।
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex bg-[#0A0A0A] p-0.5 rounded-lg border border-[#2A2B2F]">
                  {(['essential', 'standard', 'all'] as const).map(pk => (
                    <button
                      key={pk}
                      onClick={() => applyPresetAndRefreshPreview(pk)}
                      disabled={isExporting}
                      className="px-2.5 py-1 text-[10px] font-bold uppercase rounded text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
                    >
                      {STANDINGS_COLUMN_PRESETS[pk].label}
                    </button>
                  ))}
                </div>
                <button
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
              <img src={posterPreview.url} alt={`${tournament.name} Standings`} className="max-w-full h-auto rounded-xl border border-[#2A2B2F] shadow-xl" />
            </div>

            <div className="p-3 sm:p-4 border-t border-[#2A2B2F] flex flex-wrap items-center justify-end gap-2 bg-[#151619]">
              <button onClick={() => handleExportImage('copy-image')} disabled={isExporting} className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5">
                <Copy size={14} /> Copy Image
              </button>
              <button onClick={() => triggerBlobDownload(posterPreview.blob, posterPreview.fileName)} className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5">
                <Download size={14} /> Save PNG
              </button>
              <button
                onClick={async () => {
                  const file = new File([posterPreview.blob], posterPreview.fileName, { type: 'image/png' });
                  try {
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                      await navigator.share({ files: [file], title: `${tournament.name} - Standings` });
                      return;
                    }
                  } catch (e: any) {
                    if (e?.name === 'AbortError') return;
                  }
                  triggerBlobDownload(posterPreview.blob, posterPreview.fileName);
                  showToast('শেয়ার সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।', 'info');
                }}
                className="h-9 px-4 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Share2 size={14} /> Share PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== FILTER MODAL POPUP ==================== */}
      {showFilterModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-[#2A2B2F]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#F27D26]/20 text-[#F27D26]">
                  <Filter size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">খেলোয়াড় ফিল্টার (Player Subset Filter)</h3>
                  <p className="text-xs text-[#8E9299]">কম্পিটিশনে যাওয়া নির্দিষ্ট কয়েকজন খেলোয়াড়ের অবস্থান দেখুন</p>
                </div>
              </div>
              <button onClick={() => setShowFilterModal(false)} className="text-[#8E9299] hover:text-white p-1 rounded-lg hover:bg-[#2A2B2F]">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#8E9299] uppercase tracking-wider block">পয়েন্ট হিসাবের পদ্ধতি</label>
              <div className="grid grid-cols-1 gap-2">
                <label className={cn('flex items-start gap-3 p-3 rounded-xl border cursor-pointer', filterScope === 'h2h' ? 'bg-[#F27D26]/10 border-[#F27D26] text-white' : 'bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]')}>
                  <input type="radio" name="filterScope" checked={filterScope === 'h2h'} onChange={() => setFilterScope('h2h')} className="mt-1 accent-[#F27D26]" />
                  <div>
                    <p className="text-xs font-bold text-white">কেবল নিজেদের মধ্যকার ম্যাচ (H2H Subset Table)</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">নির্বাচিত খেলোয়াড়দের নিজেদের মধ্যবর্তী ম্যাচগুলোর পয়েন্ট দিয়ে কেবল ওদের র‍্যাংক তৈরি হবে।</p>
                  </div>
                </label>

                <label className={cn('flex items-start gap-3 p-3 rounded-xl border cursor-pointer', filterScope === 'overall' ? 'bg-[#F27D26]/10 border-[#F27D26] text-white' : 'bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]')}>
                  <input type="radio" name="filterScope" checked={filterScope === 'overall'} onChange={() => setFilterScope('overall')} className="mt-1 accent-[#F27D26]" />
                  <div>
                    <p className="text-xs font-bold text-white">টুর্নামেন্টের ওভারঅল পারফরম্যান্স</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">পুরো টুর্নামেন্টে মোট অর্জিত পয়েন্ট ও জয়ের ভিত্তিতে নির্বাচিতদের র‍্যাংক রি-অর্ডার হবে।</p>
                  </div>
                </label>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-[#8E9299] uppercase tracking-wider">খেলোয়াড় নির্বাচন ({tempSelectedIds.length}/{players.length})</label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setTempSelectedIds(players.map(p => p.id!).filter(Boolean))} className="text-[11px] text-[#F27D26] hover:underline font-medium">সব সিলেক্ট</button>
                  <span className="text-[#2A2B2F]">|</span>
                  <button type="button" onClick={() => setTempSelectedIds([])} className="text-[11px] text-rose-400 hover:underline font-medium">সব বাতিল</button>
                </div>
              </div>

              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                <input
                  type="text"
                  value={playerSearchQuery}
                  onChange={e => setPlayerSearchQuery(e.target.value)}
                  placeholder="খেলোয়াড়ের নাম খুঁজুন..."
                  className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#8E9299]/60"
                />
              </div>

              <div className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl p-2 max-h-52 overflow-y-auto space-y-1">
                {players
                  .filter(p => p.name.toLowerCase().includes(playerSearchQuery.toLowerCase()))
                  .map(p => {
                    const isChecked = tempSelectedIds.includes(p.id!);
                    return (
                      <label key={p.id} className={cn('flex items-center justify-between p-2 rounded-lg cursor-pointer transition-all', isChecked ? 'bg-[#151619] border border-[#F27D26]/40 text-white' : 'hover:bg-[#151619] text-[#8E9299]')}>
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={e => {
                              if (e.target.checked) setTempSelectedIds([...tempSelectedIds, p.id!]);
                              else setTempSelectedIds(tempSelectedIds.filter(id => id !== p.id));
                            }}
                            className="accent-[#F27D26] w-4 h-4 rounded"
                          />
                          <span className="text-xs font-bold text-white">{p.name}</span>
                        </div>
                        {isChecked && <span className="text-[10px] px-2 py-0.5 rounded bg-[#F27D26]/20 text-[#F27D26] font-bold">সিলেক্টেড</span>}
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="pt-2 flex gap-3">
              <button type="button" onClick={() => setShowFilterModal(false)} className="flex-1 h-10 rounded-xl bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white text-xs font-bold">বাতিল</button>
              <button type="button" onClick={applyPlayerFilter} className="flex-1 h-10 rounded-xl bg-[#F27D26] hover:bg-[#ff8a34] text-white text-xs font-bold">ফিল্টার প্রয়োগ করুন ({tempSelectedIds.length})</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
