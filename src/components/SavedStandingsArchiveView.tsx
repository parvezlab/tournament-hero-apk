import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import {
  Cloud,
  CloudOff,
  Download,
  Upload,
  Plus,
  Search,
  Filter,
  History,
  Trophy,
  Award,
  Users,
  Swords,
  Trash2,
  Edit2,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  FileSpreadsheet,
  RefreshCw,
  X,
  Medal,
  ShieldCheck,
  Crown,
} from 'lucide-react';
import {
  db,
  type SavedStanding,
  type StandingPlayer,
} from '../db';
import { buildDetailedSavedStanding } from '../lib/archiveBuilder';
import { copyTextSafely, triggerBlobDownload } from '../lib/standingsExport';
import { cn } from '../lib/utils';

export interface SavedStandingsArchiveViewProps {
  showConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    variant?: 'primary' | 'danger'
  ) => void;
  isLoggedIn?: boolean;
  isSyncing?: boolean;
  onSyncNow?: () => void;
}

type ArchiveDetailTab = 'standings' | 'duos' | 'matches' | 'awards';

function formatTypeLabel(type: SavedStanding['type']) {
  if (type === 'american_doubles') return 'American Doubles';
  if (type === 'single_elimination') return 'Knockout';
  return 'Round Robin';
}

function getSportBadgeColor(sport: string) {
  switch (sport.toLowerCase()) {
    case 'table tennis':
      return 'bg-cyan-500/10 text-cyan-300 border-cyan-500/25';
    case 'badminton':
      return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25';
    case 'carrom':
      return 'bg-amber-500/10 text-amber-300 border-amber-500/25';
    case 'chess':
      return 'bg-purple-500/10 text-purple-300 border-purple-500/25';
    case 'pickleball':
      return 'bg-lime-500/10 text-lime-300 border-lime-500/25';
    default:
      return 'bg-zinc-500/10 text-zinc-300 border-zinc-500/25';
  }
}

export const SavedStandingsArchiveView: React.FC<SavedStandingsArchiveViewProps> = ({
  showConfirm,
  isLoggedIn = false,
  isSyncing = false,
  onSyncNow,
}) => {
  const savedStandings = useLiveQuery(() =>
    db.savedStandings.orderBy('completedAt').reverse().toArray()
  );
  const currentTournaments =
    useLiveQuery(() => db.tournaments.orderBy('createdAt').reverse().toArray()) || [];

  const [viewMode, setViewMode] = useState<'archives' | 'hall_of_fame'>('archives');
  const [search, setSearch] = useState('');
  const [sportFilter, setSportFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [syncFilter, setSyncFilter] = useState<'all' | 'synced' | 'pending'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detailTabs, setDetailTabs] = useState<Record<number, ArchiveDetailTab>>({});
  const [toast, setToast] = useState<{ text: string; tone?: 'ok' | 'warn' | 'err' } | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Modal state for Manual Add / Edit / Quick Import from live tournament
  const [modalOpen, setModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [selectedImportTournamentId, setSelectedImportTournamentId] = useState<number | ''>('');
  const [formName, setFormName] = useState('');
  const [formSport, setFormSport] = useState('Badminton');
  const [formType, setFormType] = useState<SavedStanding['type']>('round_robin');
  const [formNotes, setFormNotes] = useState('');
  const [formPlayers, setFormPlayers] = useState<StandingPlayer[]>([]);
  const [pendingSnapshotMeta, setPendingSnapshotMeta] = useState<Partial<SavedStanding> | null>(null);

  const showToast = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  // Summary KPIs
  const summaryStats = useMemo(() => {
    const list = savedStandings || [];
    const syncedCount = list.filter((s) => !!s.synced).length;
    const pendingCount = list.length - syncedCount;
    const totalMatches = list.reduce((sum, s) => sum + (s.completedMatches ?? s.matchHistory?.length ?? 0), 0);
    const uniquePlayers = new Set<string>();
    list.forEach((s) => s.standings.forEach((p) => uniquePlayers.add(p.name.trim().toLowerCase())));
    const sports = Array.from(new Set(list.map((s) => s.sport).filter(Boolean))).sort();
    return { total: list.length, syncedCount, pendingCount, totalMatches, uniquePlayers: uniquePlayers.size, sports };
  }, [savedStandings]);

  // All-Time Hall of Fame Leaderboard aggregated across all archived tournaments
  const hallOfFame = useMemo(() => {
    const list = (savedStandings || []).filter(
      (s) => (sportFilter === 'all' || s.sport === sportFilter) && (typeFilter === 'all' || s.type === typeFilter)
    );
    const map = new Map<
      string,
      {
        name: string;
        events: number;
        titles: number;
        runnerUps: number;
        thirds: number;
        totalPoints: number;
        played: number;
        wins: number;
        losses: number;
        winRateSum: number;
        rpd: number;
        bestStreak: number;
      }
    >();

    list.forEach((ev) => {
      ev.standings.forEach((p) => {
        const key = p.name.trim().toLowerCase();
        if (!key) return;
        const cur = map.get(key) || {
          name: p.name.trim(),
          events: 0,
          titles: 0,
          runnerUps: 0,
          thirds: 0,
          totalPoints: 0,
          played: 0,
          wins: 0,
          losses: 0,
          winRateSum: 0,
          rpd: 0,
          bestStreak: 0,
        };
        cur.events++;
        if (p.rank === 1) cur.titles++;
        else if (p.rank === 2) cur.runnerUps++;
        else if (p.rank === 3) cur.thirds++;
        cur.totalPoints += p.score || 0;
        cur.played += p.played ?? 0;
        cur.wins += p.wins ?? 0;
        cur.losses += p.losses ?? 0;
        cur.winRateSum += p.winRate || 0;
        cur.rpd += p.rallyDiff ?? p.pointsDiff ?? 0;
        cur.bestStreak = Math.max(cur.bestStreak, p.maxStreak || 0);
        map.set(key, cur);
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.titles !== a.titles) return b.titles - a.titles;
      const podA = a.titles + a.runnerUps + a.thirds;
      const podB = b.titles + b.runnerUps + b.thirds;
      if (podB !== podA) return podB - podA;
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return b.rpd - a.rpd;
    });
  }, [savedStandings, sportFilter, typeFilter]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (savedStandings || []).filter((item) => {
      const matchesSearch =
        !term ||
        item.tournamentName.toLowerCase().includes(term) ||
        (item.notes || '').toLowerCase().includes(term) ||
        (item.champion || '').toLowerCase().includes(term) ||
        item.standings.some((p) => p.name.toLowerCase().includes(term));
      const matchesSport = sportFilter === 'all' || item.sport === sportFilter;
      const matchesType = typeFilter === 'all' || item.type === typeFilter;
      const matchesSync =
        syncFilter === 'all' || (syncFilter === 'synced' ? !!item.synced : !item.synced);
      return matchesSearch && matchesSport && matchesType && matchesSync;
    });
  }, [savedStandings, search, sportFilter, typeFilter, syncFilter]);

  const getDetailTab = (id: number): ArchiveDetailTab => detailTabs[id] || 'standings';
  const setDetailTab = (id: number, tab: ArchiveDetailTab) =>
    setDetailTabs((prev) => ({ ...prev, [id]: tab }));

  const handleOpenAdd = () => {
    setIsEditing(false);
    setEditId(null);
    setSelectedImportTournamentId('');
    setPendingSnapshotMeta(null);
    setFormName('');
    setFormSport('Badminton');
    setFormType('round_robin');
    setFormNotes('');
    setFormPlayers([
      { name: '', rank: 1, score: 0, winRate: 0, maxStreak: 0, pointsDiff: 0, group: '' },
    ]);
    setModalOpen(true);
  };

  const handleOpenEdit = (record: SavedStanding) => {
    setIsEditing(true);
    setEditId(record.id!);
    setSelectedImportTournamentId('');
    setPendingSnapshotMeta(null);
    setFormName(record.tournamentName);
    setFormSport(record.sport);
    setFormType(record.type);
    setFormNotes(record.notes || '');
    setFormPlayers(record.standings.map((p) => ({ ...p })));
    setModalOpen(true);
  };

  const handleImportFromTournament = async (tId: number) => {
    if (!tId) return;
    try {
      const tournament = await db.tournaments.get(tId);
      if (!tournament) return;
      const [playersList, matchesList, preRegs] = await Promise.all([
        db.players.where('tournamentId').equals(tId).toArray(),
        db.matches.where('tournamentId').equals(tId).toArray(),
        db.preRegisteredPlayers.toArray(),
      ]);
      const snapshot = buildDetailedSavedStanding(tournament, playersList, matchesList, preRegs);
      setFormName(snapshot.tournamentName);
      setFormSport(snapshot.sport);
      setFormType(snapshot.type);
      setFormNotes(snapshot.notes || '');
      setFormPlayers(snapshot.standings);
      setPendingSnapshotMeta(snapshot);
      showToast(`"${tournament.name}" এর সম্পূর্ণ স্ট্যান্ডিংস, জুটি ও ম্যাচ হিস্ট্রি লোড হয়েছে!`);
    } catch (err) {
      console.error(err);
      showToast('স্ট্যান্ডিংস লোড করতে ব্যর্থ হয়েছে।', 'err');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      showToast('টুর্নামেন্টের নাম লিখুন।', 'warn');
      return;
    }
    if (formPlayers.length === 0 || formPlayers.some((p) => !p.name.trim())) {
      showToast('সব খেলোয়াড়ের নাম লিখুন।', 'warn');
      return;
    }

    const finalStandings = [...formPlayers]
      .sort((a, b) => a.rank - b.rank)
      .map((p, i) => ({ ...p, rank: i + 1 }));

    try {
      const now = Date.now();
      if (isEditing && editId) {
        await db.savedStandings.update(editId, {
          tournamentName: formName.trim(),
          sport: formSport.trim() || 'General',
          type: formType,
          notes: formNotes,
          standings: finalStandings,
          champion: finalStandings[0]?.name,
          runnerUp: finalStandings[1]?.name,
          thirdPlace: finalStandings[2]?.name,
          totalPlayers: finalStandings.length,
          lastUpdated: now,
          synced: false,
        });
        showToast('আর্কাইভ আপডেট হয়েছে (ক্লাউড সিঙ্কের জন্য পেন্ডিং)।');
      } else {
        await db.savedStandings.add({
          ...(pendingSnapshotMeta || {}),
          tournamentName: formName.trim(),
          sport: formSport.trim() || 'General',
          type: formType,
          completedAt: pendingSnapshotMeta?.completedAt || now,
          notes: formNotes,
          standings: finalStandings,
          champion: finalStandings[0]?.name,
          runnerUp: finalStandings[1]?.name,
          thirdPlace: finalStandings[2]?.name,
          totalPlayers: finalStandings.length,
          lastUpdated: now,
          synced: false,
        });
        showToast('নতুন আর্কাইভ সেভ হয়েছে (ক্লাউড সিঙ্কের জন্য পেন্ডিং)।');
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
      showToast('সংরক্ষণ করতে ব্যর্থ হয়েছে।', 'err');
    }
  };

  const handleDelete = (record: SavedStanding) => {
    showConfirm(
      'আর্কাইভ মুছে ফেলুন',
      `আপনি কি নিশ্চিতভাবে "${record.tournamentName}" এর আর্কাইভ মুছে ফেলতে চান? এটি ক্লাউড সিঙ্ক হলে সব ডিভাইস থেকেও মুছে যাবে।`,
      async () => {
        try {
          if (record.synced && record.id != null) {
            await db.deletions.add({
              targetId: record.id,
              collection: 'savedStandings',
              timestamp: Date.now(),
            });
          }
          await db.savedStandings.delete(record.id!);
          showToast('আর্কাইভ মুছে ফেলা হয়েছে।', 'warn');
        } catch (err) {
          console.error(err);
          showToast('মুছে ফেলতে ত্রুটি হয়েছে।', 'err');
        }
      },
      'danger'
    );
  };

  // Multi-sheet Excel export for a single archived event
  const handleExportArchiveExcel = (item: SavedStanding) => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Field: 'Tournament Name', Value: item.tournamentName },
      { Field: 'Sport', Value: item.sport },
      { Field: 'Format', Value: formatTypeLabel(item.type) },
      { Field: 'Completed Date', Value: format(item.completedAt, 'yyyy-MM-dd HH:mm') },
      { Field: 'Players', Value: item.totalPlayers ?? item.standings.length },
      { Field: 'Matches Completed', Value: item.completedMatches ?? item.matchHistory?.length ?? 0 },
      { Field: 'Champion', Value: item.champion || item.standings[0]?.name || 'N/A' },
      { Field: 'Runner-Up', Value: item.runnerUp || item.standings[1]?.name || 'N/A' },
      { Field: 'Third Place', Value: item.thirdPlace || item.standings[2]?.name || 'N/A' },
      { Field: 'Total Rally Points', Value: item.totalRallyPoints ?? '' },
      { Field: 'Notes', Value: item.notes || '' },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

    const standingRows = item.standings.map((p) => ({
      Rank: p.rank,
      Player: p.name,
      'Club ID': p.playerId || '',
      Group: p.group || '',
      Played: p.played ?? '',
      Wins: p.wins ?? '',
      Losses: p.losses ?? '',
      Draws: p.draws ?? '',
      'Win %': `${p.winRate}%`,
      Points: p.score,
      Sets: p.setsWon != null ? `${p.setsWon}-${p.setsLost ?? 0}` : '',
      'Set Diff': p.pointsDiff,
      Rally: p.rallyFor != null ? `${p.rallyFor}-${p.rallyAgainst ?? 0}` : '',
      'Rally Diff': p.rallyDiff ?? '',
      Ratio: p.rallyRatio ?? '',
      'Max Streak': p.maxStreak,
      Form: p.form || '',
      'Rank Basis': p.rankBasis || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(standingRows), 'Standings');

    if (item.duos && item.duos.length > 0) {
      const duoRows = item.duos.map((d) => ({
        Rank: d.rank,
        'Player 1': d.p1Name,
        'Player 2': d.p2Name,
        Played: d.played,
        Wins: d.wins,
        Losses: d.losses,
        Draws: d.draws,
        'Win %': `${d.winRate}%`,
        Sets: `${d.setsWon}-${d.setsLost}`,
        'Set Diff': d.setDiff,
        Rally: `${d.rallyFor}-${d.rallyAgainst}`,
        'Rally Diff': d.rallyDiff,
        'Avg RPD': d.avgRpd,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(duoRows), 'Best Duos');
    }

    if (item.matchHistory && item.matchHistory.length > 0) {
      const matchRows = item.matchHistory.map((m) => ({
        Round: m.round,
        Match: m.matchOrder + 1,
        'Side 1': m.p1,
        'Score 1': m.score1,
        'Score 2': m.score2,
        'Side 2': m.p2,
        Sets: m.sets || '',
        Winner: m.winner || 'Draw',
        Forfeit: m.isForfeit ? 'Yes' : 'No',
        Date: m.playedAt ? format(m.playedAt, 'yyyy-MM-dd HH:mm') : '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(matchRows), 'Match History');
    }

    const safe = item.tournamentName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50);
    XLSX.writeFile(wb, `Archive_${safe}.xlsx`);
    showToast(`"${item.tournamentName}" Excel ফাইল ডাউনলোড হয়েছে!`);
  };

  // Copy WhatsApp-ready summary for archived tournament
  const handleCopyWhatsApp = async (item: SavedStanding) => {
    const lines: string[] = [
      `🏆 *${item.tournamentName}* (${item.sport})`,
      `📅 ${format(item.completedAt, 'MMM dd, yyyy')} • ${formatTypeLabel(item.type)}`,
      '',
      '📊 *FINAL STANDINGS:*',
    ];
    item.standings.forEach((p) => {
      const medal = p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : `${p.rank}.`;
      const record = p.played != null ? ` | ${p.wins ?? 0}W-${p.losses ?? 0}L` : '';
      const rpdVal = p.rallyDiff ?? p.pointsDiff;
      const rpdStr = rpdVal > 0 ? `+${rpdVal}` : `${rpdVal}`;
      lines.push(`${medal} *${p.name}* — ${p.score} pts${record} | ${p.winRate}% | Diff ${rpdStr}`);
    });
    if (item.duos && item.duos[0]) {
      lines.push(
        '',
        `🤝 *Best Duo:* ${item.duos[0].p1Name} + ${item.duos[0].p2Name} (${item.duos[0].wins}W-${item.duos[0].losses}L, RPD ${item.duos[0].rallyDiff > 0 ? '+' : ''}${item.duos[0].rallyDiff})`
      );
    }
    const ok = await copyTextSafely(lines.join('\n'));
    if (ok) {
      setCopiedId(item.id!);
      showToast('WhatsApp / Telegram এর জন্য কপি হয়েছে!');
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    } else {
      showToast('কপি করা যায়নি।', 'err');
    }
  };

  // Export ALL archives JSON (envelope v2)
  const handleExportBackup = () => {
    if (!savedStandings || savedStandings.length === 0) {
      showToast('ব্যাকআপ নেওয়ার মতো কোনো আর্কাইভ নেই।', 'warn');
      return;
    }
    const payload = {
      schema: 'tournament-hero-standings-archive-v2',
      exportedAt: new Date().toISOString(),
      count: savedStandings.length,
      archives: savedStandings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBlobDownload(
      blob,
      `Tournament_Hero_Archives_Backup_${new Date().toISOString().slice(0, 10)}.json`
    );
    showToast(`${savedStandings.length}টি আর্কাইভ JSON ব্যাকআপ ডাউনলোড হয়েছে!`);
  };

  // Export All Archives summary CSV
  const handleExportSummaryCSV = () => {
    if (!savedStandings || savedStandings.length === 0) {
      showToast('এক্সপোর্ট করার মতো কোনো আর্কাইভ নেই।', 'warn');
      return;
    }
    const header = ['Tournament', 'Sport', 'Format', 'Date', 'Players', 'Matches', 'Champion', 'Runner-Up', 'Third Place', 'Synced'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = savedStandings.map((s) =>
      [
        s.tournamentName,
        s.sport,
        formatTypeLabel(s.type),
        format(s.completedAt, 'yyyy-MM-dd'),
        s.totalPlayers ?? s.standings.length,
        s.completedMatches ?? s.matchHistory?.length ?? 0,
        s.champion || s.standings[0]?.name || '',
        s.runnerUp || s.standings[1]?.name || '',
        s.thirdPlace || s.standings[2]?.name || '',
        s.synced ? 'Yes' : 'No',
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `Tournament_Hero_Archives_Summary_${new Date().toISOString().slice(0, 10)}.csv`);
    showToast('CSV সামারি ডাউনলোড হয়েছে!');
  };

  // Smart Import JSON (supports both v2 envelope & legacy array, prevents duplicates!)
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(String(event.target?.result || ''));
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.archives)
          ? parsed.archives
          : null;
        if (!list) {
          showToast('ভুল ফাইল ফরম্যাট। বৈধ JSON ব্যাকআপ ফাইল দিন।', 'err');
          return;
        }
        const existing = await db.savedStandings.toArray();
        const existingKeys = new Set(
          existing.map((s) => `${s.tournamentName.trim().toLowerCase()}__${s.completedAt}`)
        );
        let added = 0;
        let skipped = 0;
        for (const raw of list) {
          if (!raw?.tournamentName || !Array.isArray(raw?.standings)) continue;
          const compAt = typeof raw.completedAt === 'number' ? raw.completedAt : Date.now();
          const key = `${String(raw.tournamentName).trim().toLowerCase()}__${compAt}`;
          if (existingKeys.has(key)) {
            skipped++;
            continue;
          }
          const copy = { ...raw };
          delete copy.id;
          await db.savedStandings.add({
            ...copy,
            completedAt: compAt,
            lastUpdated: Date.now(),
            synced: false,
          });
          existingKeys.add(key);
          added++;
        }
        showToast(
          `${added}টি নতুন আর্কাইভ ইম্পোর্ট হয়েছে${skipped > 0 ? ` (${skipped}টি ডুপ্লিকেট স্কিপ করা হয়েছে)` : ''}।`
        );
      } catch (err) {
        console.error(err);
        showToast('ইম্পোর্ট ব্যর্থ হয়েছে। ফাইলটি চেক করুন।', 'err');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.28em] mb-1">
            <ShieldCheck size={13} />
            Cloud-Backed Permanent Vault
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tighter text-white">
            Saved Standings Archive
          </h1>
          <p className="text-[#8E9299] text-xs mt-1">
            টুর্নামেন্ট ডিলিট করলেও স্ট্যান্ডিংস, জুটি, অ্যাওয়ার্ড ও ম্যাচ হিস্ট্রি এখানে নিরাপদে ও ক্লাউডে ব্যাকআপ থাকবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncNow && (
            <button
              onClick={onSyncNow}
              disabled={isSyncing}
              className={cn(
                'flex items-center gap-2 px-3.5 h-10 rounded-xl text-xs font-black uppercase tracking-wider border transition-all',
                summaryStats.pendingCount > 0
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
              )}
              title="Upload archived standings to Firebase Cloud"
            >
              {isSyncing ? <RefreshCw size={14} className="animate-spin" /> : <Cloud size={14} />}
              {summaryStats.pendingCount > 0
                ? `Sync ${summaryStats.pendingCount} Pending`
                : 'Backup Synced'}
            </button>
          )}
          <button
            onClick={handleExportBackup}
            className="flex items-center gap-1.5 px-3 h-10 rounded-xl text-xs font-bold border border-[#2A2B2F] text-zinc-300 hover:text-white hover:bg-[#1E1F25] bg-[#151619]"
            title="Download full JSON backup of all archives"
          >
            <Download size={14} /> JSON
          </button>
          <button
            onClick={handleExportSummaryCSV}
            className="flex items-center gap-1.5 px-3 h-10 rounded-xl text-xs font-bold border border-[#2A2B2F] text-zinc-300 hover:text-white hover:bg-[#1E1F25] bg-[#151619]"
            title="Download CSV summary of all archives"
          >
            <FileSpreadsheet size={14} /> CSV
          </button>
          <label className="flex items-center gap-1.5 px-3 h-10 rounded-xl text-xs font-bold border border-dashed border-[#2A2B2F] text-zinc-300 hover:text-white hover:border-[#F27D26]/50 bg-[#151619] cursor-pointer">
            <Upload size={14} /> Import
            <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
          </label>
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[#F27D26] hover:bg-[#ff9445] text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-[#F27D26]/20"
          >
            <Plus size={14} /> Archive Event
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">Archived Events</div>
          <div className="text-2xl font-black text-white mt-1">{summaryStats.total}</div>
          <div className="text-[10px] text-[#8E9299] mt-0.5">{summaryStats.sports.length} sports recorded</div>
        </div>
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">Cloud Backup</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-emerald-400">{summaryStats.syncedCount}</span>
            <span className="text-xs font-mono text-[#8E9299]">/ {summaryStats.total} synced</span>
          </div>
          <div className="text-[10px] mt-0.5">
            {summaryStats.pendingCount > 0 ? (
              <span className="text-amber-300 font-bold">{summaryStats.pendingCount} waiting for cloud upload</span>
            ) : isLoggedIn ? (
              <span className="text-emerald-400">All archives backed up</span>
            ) : (
              <span className="text-[#8E9299]">Login with Google to cloud sync</span>
            )}
          </div>
        </div>
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">Unique Players</div>
          <div className="text-2xl font-black text-white mt-1">{summaryStats.uniquePlayers}</div>
          <div className="text-[10px] text-[#8E9299] mt-0.5">across saved history</div>
        </div>
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#8E9299]">Archived Matches</div>
          <div className="text-2xl font-black text-[#F27D26] mt-1">{summaryStats.totalMatches}</div>
          <div className="text-[10px] text-[#8E9299] mt-0.5">preserved match ledgers</div>
        </div>
      </div>

      {/* Mode Switch + Filters */}
      <div className="flex flex-col lg:flex-row gap-3 bg-[#151619]/90 p-3 rounded-2xl border border-[#2A2B2F]">
        <div className="flex bg-[#0A0A0D] p-1 rounded-xl border border-[#2A2B2F] shrink-0">
          <button
            onClick={() => setViewMode('archives')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors',
              viewMode === 'archives' ? 'bg-[#F27D26] text-white' : 'text-[#8E9299] hover:text-white'
            )}
          >
            <History size={13} /> Event Archives
          </button>
          <button
            onClick={() => setViewMode('hall_of_fame')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors',
              viewMode === 'hall_of_fame' ? 'bg-[#F27D26] text-white' : 'text-[#8E9299] hover:text-white'
            )}
          >
            <Crown size={13} /> All-Time Leaderboard
          </button>
        </div>

        <div className="relative flex-1 min-w-0">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tournament, player name, or champion..."
            className="w-full h-10 pl-9 pr-3 bg-[#0A0A0D] border border-[#2A2B2F] rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#F27D26]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Filter size={13} className="text-zinc-500 hidden sm:block" />
          <select
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            className="h-10 px-2.5 bg-[#0A0A0D] border border-[#2A2B2F] rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-[#F27D26]"
          >
            <option value="all">All Sports</option>
            {summaryStats.sports.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 px-2.5 bg-[#0A0A0D] border border-[#2A2B2F] rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-[#F27D26]"
          >
            <option value="all">All Formats</option>
            <option value="round_robin">Round Robin</option>
            <option value="american_doubles">American Doubles</option>
            <option value="single_elimination">Knockout</option>
          </select>
          {viewMode === 'archives' && (
            <select
              value={syncFilter}
              onChange={(e) => setSyncFilter(e.target.value as any)}
              className="h-10 px-2.5 bg-[#0A0A0D] border border-[#2A2B2F] rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-[#F27D26]"
            >
              <option value="all">All Status</option>
              <option value="synced">Cloud Synced</option>
              <option value="pending">Pending Sync</option>
            </select>
          )}
        </div>
      </div>

      {/* Content */}
      {viewMode === 'hall_of_fame' ? (
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2A2B2F] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black uppercase italic text-white flex items-center gap-2">
                <Trophy size={15} className="text-yellow-400" />
                All-Time Club Leaderboard
              </h3>
              <p className="text-[11px] text-[#8E9299]">
                সব সেভ করা আর্কাইভ থেকে স্বয়ংক্রিয়ভাবে হিসাবকৃত (ডিলিট করা টুর্নামেন্টসহ)
              </p>
            </div>
          </div>
          {hallOfFame.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#8E9299]">কোনো আর্কাইভ পাওয়া যায়নি।</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0D0E12] text-[#8E9299] font-mono uppercase text-[10px] tracking-wider border-b border-[#2A2B2F]">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-3 text-center">Events</th>
                    <th className="py-3 px-3 text-center text-yellow-400">🥇</th>
                    <th className="py-3 px-3 text-center text-zinc-300">🥈</th>
                    <th className="py-3 px-3 text-center text-amber-500">🥉</th>
                    <th className="py-3 px-3 text-center">Total Pts</th>
                    <th className="py-3 px-3 text-center">W-L</th>
                    <th className="py-3 px-3 text-center">Avg Win%</th>
                    <th className="py-3 px-3 text-center">Total Diff</th>
                    <th className="py-3 px-3 text-center">Best Streak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2A2B2F]/60">
                  {hallOfFame.map((row, idx) => (
                    <tr key={row.name} className="hover:bg-[#1A1B20]">
                      <td className="py-2.5 px-4 font-mono font-black text-[#8E9299]">{idx + 1}</td>
                      <td className="py-2.5 px-4 font-black text-white">{row.name}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">{row.events}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-black text-yellow-400">{row.titles}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">{row.runnerUps}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-amber-500">{row.thirds}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-black text-[#F27D26]">{row.totalPoints}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">
                        {row.played > 0 ? `${row.wins}-${row.losses}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">
                        {Math.round(row.winRateSum / row.events)}%
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-center font-mono font-bold',
                          row.rpd > 0 ? 'text-emerald-400' : row.rpd < 0 ? 'text-red-400' : 'text-zinc-400'
                        )}
                      >
                        {row.rpd > 0 ? `+${row.rpd}` : row.rpd}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">{row.bestStreak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-20 text-center border-2 border-dashed border-[#2A2B2F] rounded-3xl bg-[#151619]/30">
          <History size={34} className="mx-auto text-[#8E9299]/60 mb-3" />
          <h3 className="text-lg font-bold text-white mb-1">No Saved Standings Found</h3>
          <p className="text-zinc-500 text-xs max-w-md mx-auto">
            যেকোনো টুর্নামেন্ট শেষ করে Podium থেকে Save করুন অথবা ডিলিট করার সময় &ldquo;Archive &amp; Delete&rdquo; বেছে নিন। সব রেকর্ড এখানে স্থায়ীভাবে ক্লাউড ব্যাকআপসহ থাকবে।
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isExpanded = expandedId === item.id;
            const activeTab = getDetailTab(item.id!);
            const hasDuos = Boolean(item.duos && item.duos.length > 0);
            const hasMatches = Boolean(item.matchHistory && item.matchHistory.length > 0);
            const hasAwards = Boolean(item.awards && item.awards.length > 0);
            const champ = item.champion || item.standings[0]?.name;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#2A2B2F] hover:border-[#F27D26]/35 bg-gradient-to-br from-[#151619] to-[#0E0F13] overflow-hidden transition-all"
              >
                {/* Summary Row */}
                <div
                  className="p-4 sm:p-5 cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  onClick={() => setExpandedId(isExpanded ? null : item.id!)}
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border',
                          getSportBadgeColor(item.sport)
                        )}
                      >
                        {item.sport}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase bg-white/5 border border-white/10 text-zinc-300">
                        {formatTypeLabel(item.type)}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-md text-[10px] font-mono font-bold flex items-center gap-1 border',
                          item.synced
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        )}
                      >
                        {item.synced ? <Cloud size={10} /> : <CloudOff size={10} />}
                        {item.synced ? 'Cloud Synced' : 'Pending Sync'}
                      </span>
                      <span className="text-[10px] font-mono text-[#8E9299]">
                        {format(item.completedAt, 'MMM dd, yyyy')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="font-black text-lg sm:text-xl text-white uppercase italic tracking-tight">
                        {item.tournamentName}
                      </h3>
                      {champ && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-yellow-300">
                          <Medal size={12} /> {champ}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#8E9299]">
                      <span>{item.totalPlayers ?? item.standings.length} Players</span>
                      {(item.completedMatches != null || hasMatches) && (
                        <span>• {item.completedMatches ?? item.matchHistory?.length ?? 0} Matches</span>
                      )}
                      {hasDuos && <span>• {item.duos!.length} Duos</span>}
                      {item.totalRallyPoints != null && item.totalRallyPoints > 0 && (
                        <span>• {item.totalRallyPoints} Rally Pts</span>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => handleCopyWhatsApp(item)}
                      className="h-9 px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase tracking-wider flex items-center gap-1"
                      title="Copy WhatsApp summary"
                    >
                      {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                      Copy
                    </button>
                    <button
                      onClick={() => handleExportArchiveExcel(item)}
                      className="h-9 px-3 rounded-lg bg-[#1F2128] hover:bg-[#2A2D36] border border-[#2A2B2F] text-zinc-200 text-[10px] font-black uppercase tracking-wider flex items-center gap-1"
                      title="Export detailed multi-sheet Excel"
                    >
                      <FileSpreadsheet size={12} /> Excel
                    </button>
                    <button
                      onClick={() => handleOpenEdit(item)}
                      className="w-9 h-9 rounded-lg bg-[#1F2128] hover:bg-[#2A2D36] border border-[#2A2B2F] text-zinc-300 hover:text-white flex items-center justify-center"
                      title="Edit Archive"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      onClick={() => handleDelete(item)}
                      className="w-9 h-9 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 flex items-center justify-center"
                      title="Delete Archive"
                    >
                      <Trash2 size={13} />
                    </button>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : item.id!)}
                      className="w-9 h-9 rounded-lg bg-[#0A0A0D] border border-[#2A2B2F] text-[#8E9299] hover:text-white flex items-center justify-center"
                    >
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Detailed Snapshot */}
                {isExpanded && (
                  <div className="border-t border-[#2A2B2F] bg-[#0B0C10]">
                    {/* Inner Sub-Tabs */}
                    <div className="flex items-center gap-1 px-4 pt-3 pb-2 border-b border-[#2A2B2F]/60 overflow-x-auto">
                      {[
                        { id: 'standings' as const, label: `Standings (${item.standings.length})`, icon: Trophy },
                        ...(hasDuos ? [{ id: 'duos' as const, label: `Best Duos (${item.duos!.length})`, icon: Users }] : []),
                        ...(hasMatches ? [{ id: 'matches' as const, label: `Match History (${item.matchHistory!.length})`, icon: Swords }] : []),
                        ...(hasAwards || item.scoringRule ? [{ id: 'awards' as const, label: 'Awards & Rules', icon: Award }] : []),
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setDetailTab(item.id!, tab.id)}
                          className={cn(
                            'px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap transition-colors',
                            activeTab === tab.id
                              ? 'bg-[#F27D26] text-white'
                              : 'text-[#8E9299] hover:text-white hover:bg-[#191A20]'
                          )}
                        >
                          <tab.icon size={12} />
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="p-4">
                      {item.notes && (
                        <p className="text-xs text-zinc-400 mb-3 bg-[#151619] border border-[#2A2B2F] rounded-xl px-3 py-2">
                          {item.notes}
                        </p>
                      )}

                      {activeTab === 'standings' && (
                        <div className="overflow-x-auto rounded-xl border border-[#2A2B2F]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#151619] text-[#8E9299] font-mono uppercase text-[10px] tracking-wider border-b border-[#2A2B2F]">
                                <th className="py-2.5 px-3">#</th>
                                <th className="py-2.5 px-3">Player</th>
                                <th className="py-2.5 px-2 text-center">P</th>
                                <th className="py-2.5 px-2 text-center">W-L</th>
                                <th className="py-2.5 px-2 text-center">Win%</th>
                                <th className="py-2.5 px-2 text-center text-[#F27D26]">MP</th>
                                <th className="py-2.5 px-2 text-center">Sets</th>
                                <th className="py-2.5 px-2 text-center">SD</th>
                                <th className="py-2.5 px-2 text-center">Rally (RPD)</th>
                                <th className="py-2.5 px-2 text-center">Streak</th>
                                <th className="py-2.5 px-2 text-center">Form</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2A2B2F]/60">
                              {item.standings.map((p) => {
                                const rpd = p.rallyDiff;
                                return (
                                  <tr key={`${item.id}-${p.rank}-${p.name}`} className="hover:bg-[#151619]/70">
                                    <td className="py-2 px-3 font-mono font-black text-[#8E9299]">
                                      {p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : p.rank}
                                    </td>
                                    <td className="py-2 px-3">
                                      <div className="font-bold text-white">{p.name}</div>
                                      {(p.playerId || p.group) && (
                                        <div className="text-[10px] font-mono text-[#8E9299]">
                                          {[p.playerId, p.group].filter(Boolean).join(' • ')}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono text-zinc-300">{p.played ?? '—'}</td>
                                    <td className="py-2 px-2 text-center font-mono text-zinc-300">
                                      {p.wins != null ? `${p.wins}-${p.losses ?? 0}${p.draws ? `-${p.draws}` : ''}` : '—'}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono text-zinc-200">{p.winRate}%</td>
                                    <td className="py-2 px-2 text-center font-mono font-black text-[#F27D26]">{p.score}</td>
                                    <td className="py-2 px-2 text-center font-mono text-zinc-300">
                                      {p.setsWon != null ? `${p.setsWon}-${p.setsLost ?? 0}` : '—'}
                                    </td>
                                    <td
                                      className={cn(
                                        'py-2 px-2 text-center font-mono font-bold',
                                        p.pointsDiff > 0 ? 'text-emerald-400' : p.pointsDiff < 0 ? 'text-red-400' : 'text-zinc-400'
                                      )}
                                    >
                                      {p.pointsDiff > 0 ? `+${p.pointsDiff}` : p.pointsDiff}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono">
                                      {rpd != null ? (
                                        <div>
                                          <span
                                            className={cn(
                                              'font-bold',
                                              rpd > 0 ? 'text-emerald-400' : rpd < 0 ? 'text-red-400' : 'text-zinc-400'
                                            )}
                                          >
                                            {rpd > 0 ? `+${rpd}` : rpd}
                                          </span>
                                          {p.rallyFor != null && (
                                            <div className="text-[9px] text-[#8E9299]">
                                              {p.rallyFor}-{p.rallyAgainst ?? 0}
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        '—'
                                      )}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono text-zinc-300">
                                      {p.streak || p.maxStreak || '—'}
                                    </td>
                                    <td className="py-2 px-2 text-center font-mono tracking-wider">
                                      {p.form || '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {activeTab === 'duos' && hasDuos && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {item.duos!.map((d) => (
                            <div
                              key={`${d.p1Name}-${d.p2Name}`}
                              className={cn(
                                'rounded-xl border p-3.5 flex items-center justify-between gap-3',
                                d.rank === 1
                                  ? 'bg-yellow-500/10 border-yellow-500/40'
                                  : 'bg-[#151619] border-[#2A2B2F]'
                              )}
                            >
                              <div className="min-w-0">
                                <div className="text-[10px] font-mono font-bold text-[#8E9299] uppercase">
                                  #{d.rank} Partnership {d.rank === 1 ? '• CHAMPION DUO' : ''}
                                </div>
                                <div className="text-sm font-black text-white truncate">
                                  {d.p1Name} <span className="text-[#F27D26]">+</span> {d.p2Name}
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                  {d.wins}W-{d.losses}L ({d.winRate}%) • Sets {d.setsWon}-{d.setsLost}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div
                                  className={cn(
                                    'text-lg font-mono font-black',
                                    d.rallyDiff > 0 ? 'text-emerald-400' : d.rallyDiff < 0 ? 'text-red-400' : 'text-zinc-300'
                                  )}
                                >
                                  {d.rallyDiff > 0 ? `+${d.rallyDiff}` : d.rallyDiff}
                                </div>
                                <div className="text-[9px] font-mono text-[#8E9299]">RPD</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {activeTab === 'matches' && hasMatches && (
                        <div className="overflow-x-auto rounded-xl border border-[#2A2B2F] max-h-96 overflow-y-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-[#151619]">
                              <tr className="text-[#8E9299] font-mono uppercase text-[10px] border-b border-[#2A2B2F]">
                                <th className="py-2 px-3">Round</th>
                                <th className="py-2 px-3">Matchup</th>
                                <th className="py-2 px-3 text-center">Score</th>
                                <th className="py-2 px-3">Sets</th>
                                <th className="py-2 px-3">Winner</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2A2B2F]/50">
                              {item.matchHistory!.map((m, i) => (
                                <tr key={i} className="hover:bg-[#151619]/60">
                                  <td className="py-2 px-3 font-mono text-[#8E9299] whitespace-nowrap">
                                    R{m.round}•M{m.matchOrder + 1}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-zinc-200">
                                    {m.p1} <span className="text-[#F27D26] mx-1">vs</span> {m.p2}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono font-black text-white whitespace-nowrap">
                                    {m.score1} - {m.score2}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] text-[#8E9299] whitespace-nowrap">
                                    {m.sets || (m.isForfeit ? 'Walkover' : '—')}
                                  </td>
                                  <td className="py-2 px-3 font-bold text-emerald-400">
                                    {m.winner || 'Draw'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {activeTab === 'awards' && (
                        <div className="space-y-4">
                          {hasAwards && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              {item.awards!.map((aw, idx) => (
                                <div key={idx} className="bg-[#151619] border border-[#2A2B2F] rounded-xl p-3">
                                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#F27D26]">
                                    {aw.label}
                                  </div>
                                  <div className="text-sm font-black text-white mt-0.5 truncate">{aw.value}</div>
                                  <div className="text-[11px] text-zinc-400 font-mono">{aw.sub}</div>
                                </div>
                              ))}
                            </div>
                          )}
                          {item.scoringRule && (
                            <div className="bg-[#151619] border border-[#2A2B2F] rounded-xl p-3.5 text-xs text-zinc-300 flex flex-wrap gap-4 font-mono">
                              <span>Best of: <strong className="text-white">{item.bestOf ?? '—'}</strong></span>
                              <span>Win: <strong className="text-emerald-400">+{item.scoringRule.pointsPerWin ?? 2}</strong></span>
                              <span>Loss: <strong className="text-white">+{item.scoringRule.pointsPerLoss ?? 1}</strong></span>
                              <span>Draw: <strong className="text-white">+{item.scoringRule.pointsPerDraw ?? 0}</strong></span>
                              <span>Tie-Breaker: <strong className="text-[#F27D26]">{item.scoringRule.tieBreakerRule || 'h2h_first'}</strong></span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Archive Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#2A2B2F] bg-[#141519] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2A2B2F] pb-3">
              <div>
                <h2 className="text-lg font-black uppercase italic text-white">
                  {isEditing ? 'Edit Archived Standing' : 'Archive Tournament Standing'}
                </h2>
                <p className="text-xs text-[#8E9299]">
                  চলমান/সমাপ্ত টুর্নামেন্ট থেকে সরাসরি পূর্ণ স্ন্যাপশট আনুন বা ম্যানুয়ালি যোগ করুন।
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
              >
                <X size={18} />
              </button>
            </div>

            {!isEditing && currentTournaments.length > 0 && (
              <div className="bg-[#0D0E12] border border-[#F27D26]/30 rounded-xl p-3 flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedImportTournamentId}
                  onChange={(e) =>
                    setSelectedImportTournamentId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="flex-1 h-9 px-3 rounded-lg bg-[#151619] border border-[#2A2B2F] text-xs text-white"
                >
                  <option value="">Select an existing tournament to snapshot...</option>
                  {currentTournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.sport} • {t.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    selectedImportTournamentId &&
                    handleImportFromTournament(Number(selectedImportTournamentId))
                  }
                  disabled={!selectedImportTournamentId}
                  className="h-9 px-4 rounded-lg bg-[#F27D26] hover:bg-[#ff9445] text-white text-xs font-black uppercase tracking-wider disabled:opacity-40"
                >
                  Load Snapshot
                </button>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Tournament Name *"
                  className="sm:col-span-2 h-10 px-3 rounded-xl bg-[#0A0A0D] border border-[#2A2B2F] text-sm text-white"
                  required
                />
                <input
                  value={formSport}
                  onChange={(e) => setFormSport(e.target.value)}
                  placeholder="Sport"
                  className="h-10 px-3 rounded-xl bg-[#0A0A0D] border border-[#2A2B2F] text-sm text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as SavedStanding['type'])}
                  className="h-10 px-3 rounded-xl bg-[#0A0A0D] border border-[#2A2B2F] text-sm text-white"
                >
                  <option value="round_robin">Round Robin</option>
                  <option value="american_doubles">American Doubles</option>
                  <option value="single_elimination">Single Elimination</option>
                </select>
                <input
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional notes (venue, season, prize...)"
                  className="h-10 px-3 rounded-xl bg-[#0A0A0D] border border-[#2A2B2F] text-sm text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#8E9299]">
                    Players ({formPlayers.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormPlayers((prev) => [
                        ...prev,
                        {
                          rank: prev.length + 1,
                          name: '',
                          score: 0,
                          winRate: 0,
                          maxStreak: 0,
                          pointsDiff: 0,
                          group: '',
                        },
                      ])
                    }
                    className="text-xs font-bold text-[#F27D26] hover:underline flex items-center gap-1"
                  >
                    <Plus size={12} /> Add Player
                  </button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {formPlayers.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="number"
                        value={p.rank}
                        onChange={(e) =>
                          setFormPlayers((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, rank: parseInt(e.target.value, 10) || 1 } : row
                            )
                          )
                        }
                        className="col-span-2 h-9 px-2 rounded-lg bg-[#0A0A0D] border border-[#2A2B2F] text-xs font-mono text-white text-center"
                        placeholder="#"
                      />
                      <input
                        value={p.name}
                        onChange={(e) =>
                          setFormPlayers((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                          )
                        }
                        className="col-span-5 h-9 px-2.5 rounded-lg bg-[#0A0A0D] border border-[#2A2B2F] text-xs text-white"
                        placeholder="Player Name"
                      />
                      <input
                        type="number"
                        value={p.score}
                        onChange={(e) =>
                          setFormPlayers((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, score: parseInt(e.target.value, 10) || 0 } : row
                            )
                          )
                        }
                        className="col-span-2 h-9 px-2 rounded-lg bg-[#0A0A0D] border border-[#2A2B2F] text-xs font-mono text-white text-center"
                        placeholder="Pts"
                      />
                      <input
                        type="number"
                        value={p.winRate}
                        onChange={(e) =>
                          setFormPlayers((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, winRate: parseInt(e.target.value, 10) || 0 } : row
                            )
                          )
                        }
                        className="col-span-2 h-9 px-2 rounded-lg bg-[#0A0A0D] border border-[#2A2B2F] text-xs font-mono text-white text-center"
                        placeholder="Win%"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormPlayers((prev) =>
                            prev
                              .filter((_, i) => i !== idx)
                              .map((row, i) => ({ ...row, rank: i + 1 }))
                          )
                        }
                        className="col-span-1 h-9 flex items-center justify-center text-red-400 hover:bg-red-500/10 rounded-lg"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2A2B2F]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-[#2A2B2F] text-zinc-200 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#F27D26] hover:bg-[#ff9445] text-white text-xs font-black uppercase tracking-wider"
                >
                  {isEditing ? 'Update Archive' : 'Save Archive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={cn(
            'no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-[140] px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-bold flex items-center gap-2',
            toast.tone === 'err'
              ? 'bg-[#2a1212] border-red-500/40 text-red-200'
              : toast.tone === 'warn'
              ? 'bg-[#281e0e] border-amber-500/40 text-amber-200'
              : 'bg-[#102016] border-emerald-500/40 text-emerald-300'
          )}
        >
          <Check size={14} /> {toast.text}
        </div>
      )}
    </div>
  );
};
