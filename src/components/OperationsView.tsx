import React, { useEffect, useMemo, useState } from 'react';
import {
  Radio,
  Play,
  Sparkles,
  Copy,
  Check,
  Clock,
  Users,
  CheckCircle2,
  X,
  Plus,
  Minus,
  Download,
  Share2,
  AlertCircle,
  Trophy,
  Zap,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { db, type Match, type Player, type Tournament } from '../db';
import { tournamentService } from '../services/tournamentService';
import { copyTextSafely, triggerBlobDownload } from '../lib/standingsExport';
import { LiveScorerModal } from './LiveScorerModal';
import { cn } from '../lib/utils';

interface CourtAssignment {
  matchId: number;
  assignedAt: number;
}

interface OpsState {
  courtCount: number;
  courts: Record<number, CourtAssignment>;
  courtNames: Record<number, string>;
}

const getStorageKey = (tournamentId: number) => `th_ops_v1_${tournamentId}`;

function loadOpsState(tournamentId: number): OpsState {
  try {
    const raw = localStorage.getItem(getStorageKey(tournamentId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OpsState>;
      return {
        courtCount: Math.max(1, Math.min(8, Number(parsed.courtCount) || 2)),
        courts: parsed.courts && typeof parsed.courts === 'object' ? parsed.courts : {},
        courtNames: parsed.courtNames && typeof parsed.courtNames === 'object' ? parsed.courtNames : {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return { courtCount: 2, courts: {}, courtNames: {} };
}

function saveOpsState(tournamentId: number, state: OpsState) {
  try {
    localStorage.setItem(getStorageKey(tournamentId), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function getMatchParticipantIds(m: Match): number[] {
  const ids: number[] = [];
  if (m.player1Id != null) ids.push(m.player1Id);
  if (m.player1PartnerId != null) ids.push(m.player1PartnerId);
  if (m.player2Id != null) ids.push(m.player2Id);
  if (m.player2PartnerId != null) ids.push(m.player2PartnerId);
  return ids;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface OperationsViewProps {
  tournament: Tournament;
  players: Player[];
  matches: Match[];
  syncToCloud: (isManual?: boolean) => void;
  showConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    variant?: 'primary' | 'danger'
  ) => void;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  tournament,
  players,
  matches,
  syncToCloud,
  showConfirm,
}) => {
  const tId = tournament.id!;
  const [ops, setOps] = useState<OpsState>(() => loadOpsState(tId));
  const [now, setNow] = useState<number>(() => Date.now());
  const [scoringMatch, setScoringMatch] = useState<{ match: Match; courtLabel?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setOps(loadOpsState(tId));
  }, [tId]);

  useEffect(() => {
    saveOpsState(tId, ops);
  }, [tId, ops]);

  // Live clock tick every second for court elapsed timers
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-release courts whose match just became completed or deleted
  useEffect(() => {
    const matchMap = new Map<number, Match>(matches.map((m) => [m.id!, m]));
    let changed = false;
    const nextCourts: Record<number, CourtAssignment> = { ...ops.courts };
    for (const [courtNumStr, assign] of Object.entries(nextCourts) as [string, CourtAssignment][]) {
      const m = matchMap.get(assign.matchId);
      if (!m || m.status === 'completed') {
        delete nextCourts[Number(courtNumStr)];
        changed = true;
      }
    }
    if (changed) {
      setOps((prev) => ({ ...prev, courts: nextCourts }));
    }
  }, [matches, ops.courts]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const getPlayerName = (id: number | null | undefined) => {
    if (id == null) return 'TBD';
    return players.find((p) => p.id === id)?.name || 'Unknown';
  };

  const getTeamName = (pId: number | null | undefined, partnerId?: number | null) => {
    if (pId == null) return 'TBD';
    const main = getPlayerName(pId);
    if (partnerId != null) return `${main} + ${getPlayerName(partnerId)}`;
    return main;
  };

  const getCourtLabel = (courtNum: number) => ops.courtNames[courtNum]?.trim() || `Court ${courtNum}`;

  const completedMatches = useMemo(() => matches.filter((m) => m.status === 'completed'), [matches]);
  const pendingMatches = useMemo(() => matches.filter((m) => m.status === 'pending'), [matches]);

  // Map playerId -> last played timestamp for smart rest-priority scheduling
  const lastPlayedByPlayer = useMemo(() => {
    const map = new Map<number, number>();
    completedMatches.forEach((m) => {
      const ts = m.playedAt || m.lastUpdated || 0;
      getMatchParticipantIds(m).forEach((pid) => {
        if (!map.has(pid) || ts > (map.get(pid) || 0)) {
          map.set(pid, ts);
        }
      });
    });
    return map;
  }, [completedMatches]);

  // Active court assignment maps
  const activeMatchIds = useMemo(
    () => new Set((Object.values(ops.courts) as CourtAssignment[]).map((c) => c.matchId)),
    [ops.courts]
  );

  const busyPlayerCourt = useMemo(() => {
    const map = new Map<number, number>();
    const matchMap = new Map<number, Match>(matches.map((m) => [m.id!, m]));
    for (const [cStr, assign] of Object.entries(ops.courts) as [string, CourtAssignment][]) {
      const cNum = Number(cStr);
      const m = matchMap.get(assign.matchId);
      if (!m) continue;
      getMatchParticipantIds(m).forEach((pid) => map.set(pid, cNum));
    }
    return map;
  }, [ops.courts, matches]);

  // Ranked queue of pending matches: ready first, earlier round first, longest-rested players first
  const smartQueue = useMemo(() => {
    return pendingMatches
      .filter((m) => !activeMatchIds.has(m.id!))
      .map((m) => {
        const isReadyPlayers = m.player1Id != null && m.player2Id != null;
        const pIds = getMatchParticipantIds(m);
        const conflictCourts = Array.from(
          new Set(pIds.map((pid) => busyPlayerCourt.get(pid)).filter((c): c is number => c != null))
        );
        const mostRecentPlayed = pIds.reduce(
          (maxTs, pid) => Math.max(maxTs, lastPlayedByPlayer.get(pid) || 0),
          0
        );
        const restScore = mostRecentPlayed === 0 ? Infinity : now - mostRecentPlayed;
        return {
          match: m,
          isReadyPlayers,
          conflictCourts,
          canAssign: isReadyPlayers && conflictCourts.length === 0,
          restScore,
          mostRecentPlayed,
        };
      })
      .sort((a, b) => {
        if (a.canAssign !== b.canAssign) return a.canAssign ? -1 : 1;
        if (a.isReadyPlayers !== b.isReadyPlayers) return a.isReadyPlayers ? -1 : 1;
        if (a.match.round !== b.match.round) return a.match.round - b.match.round;
        if (a.mostRecentPlayed !== b.mostRecentPlayed) return a.mostRecentPlayed - b.mostRecentPlayed;
        return a.match.matchOrder - b.match.matchOrder;
      });
  }, [pendingMatches, activeMatchIds, busyPlayerCourt, lastPlayedByPlayer, now]);

  // Estimate tournament pace & ETA
  const paceStats = useMemo(() => {
    const timestamps = completedMatches
      .map((m) => m.playedAt || m.lastUpdated || 0)
      .filter((t) => t > 0)
      .sort((a, b) => a - b);
    const total = matches.length;
    const done = completedMatches.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    if (timestamps.length < 2) {
      return { total, done, pct, avgMinsPerMatch: null as number | null, etaMins: null as number | null };
    }
    const spanMs = timestamps[timestamps.length - 1] - timestamps[0];
    if (spanMs <= 0 || spanMs > 1000 * 60 * 60 * 24) {
      return { total, done, pct, avgMinsPerMatch: null, etaMins: null };
    }
    const avgMs = spanMs / (timestamps.length - 1);
    const avgMinsPerMatch = Math.max(1, Math.round(avgMs / 60000));
    const etaMins = Math.round((pendingMatches.length * avgMs) / 60000);
    return { total, done, pct, avgMinsPerMatch, etaMins };
  }, [completedMatches, matches.length, pendingMatches.length]);

  const handleAssignToCourt = (matchId: number, targetCourt?: number) => {
    const match = matches.find((m) => m.id === matchId);
    if (!match || match.status === 'completed') return;

    const pIds = getMatchParticipantIds(match);
    const conflict = pIds.find((pid) => busyPlayerCourt.has(pid));
    if (conflict != null) {
      const cNum = busyPlayerCourt.get(conflict)!;
      showToast(`${getPlayerName(conflict)} is currently playing on ${getCourtLabel(cNum)}`);
      return;
    }

    let chosenCourt = targetCourt;
    if (chosenCourt == null) {
      for (let c = 1; c <= ops.courtCount; c++) {
        if (!ops.courts[c]) {
          chosenCourt = c;
          break;
        }
      }
    }
    if (chosenCourt == null) {
      showToast('All courts are busy. Release a court or add another court.');
      return;
    }

    setOps((prev) => ({
      ...prev,
      courts: {
        ...prev.courts,
        [chosenCourt!]: { matchId, assignedAt: Date.now() },
      },
    }));
    showToast(`Assigned to ${getCourtLabel(chosenCourt)}`);
  };

  const handleAutoFillCourts = () => {
    const nextCourts = { ...ops.courts };
    const newlyBusy = new Set<number>(busyPlayerCourt.keys());
    const usedMatchIds = new Set<number>(activeMatchIds);
    let assignedCount = 0;

    for (let c = 1; c <= ops.courtCount; c++) {
      if (nextCourts[c]) continue;
      const candidate = smartQueue.find((item) => {
        if (!item.isReadyPlayers || usedMatchIds.has(item.match.id!)) return false;
        const pIds = getMatchParticipantIds(item.match);
        return pIds.every((pid) => !newlyBusy.has(pid));
      });
      if (!candidate) break;
      nextCourts[c] = { matchId: candidate.match.id!, assignedAt: Date.now() };
      usedMatchIds.add(candidate.match.id!);
      getMatchParticipantIds(candidate.match).forEach((pid) => newlyBusy.add(pid));
      assignedCount++;
    }

    if (assignedCount === 0) {
      showToast('No conflict-free matches available to assign right now.');
      return;
    }

    setOps((prev) => ({ ...prev, courts: nextCourts }));
    showToast(`Auto-assigned ${assignedCount} match${assignedCount > 1 ? 'es' : ''} without player conflicts!`);
  };

  const handleReleaseCourt = (courtNum: number) => {
    setOps((prev) => {
      const next = { ...prev.courts };
      delete next[courtNum];
      return { ...prev, courts: next };
    });
  };

  const handleCourtCountChange = (delta: number) => {
    setOps((prev) => {
      const nextCount = Math.max(1, Math.min(8, prev.courtCount + delta));
      const nextCourts = { ...prev.courts };
      for (const k of Object.keys(nextCourts)) {
        if (Number(k) > nextCount) delete nextCourts[Number(k)];
      }
      return { ...prev, courtCount: nextCount, courts: nextCourts };
    });
  };

  // Compute quick live standings for WhatsApp broadcast
  const quickStandings = useMemo(() => {
    const winPts = tournament.pointsPerWin ?? 2;
    const lossPts = tournament.pointsPerLoss ?? 1;
    const drawPts = tournament.pointsPerDraw ?? 0;

    const map = new Map<
      number,
      { id: number; name: string; p: number; w: number; l: number; d: number; mp: number; rf: number; ra: number; sw: number; sl: number }
    >();
    players.forEach((pl) => {
      if (pl.id == null) return;
      map.set(pl.id, { id: pl.id, name: pl.name, p: 0, w: 0, l: 0, d: 0, mp: 0, rf: 0, ra: 0, sw: 0, sl: 0 });
    });

    completedMatches.forEach((m) => {
      const t1 = [m.player1Id, m.player1PartnerId].filter((x): x is number => x != null);
      const t2 = [m.player2Id, m.player2PartnerId].filter((x): x is number => x != null);
      let r1 = 0;
      let r2 = 0;
      (m.sets || []).forEach((s) => {
        r1 += s.s1 || 0;
        r2 += s.s2 || 0;
      });
      const team1Won = m.winnerId != null && t1.includes(m.winnerId);
      const team2Won = m.winnerId != null && t2.includes(m.winnerId);
      const isDraw = m.winnerId == null;

      t1.forEach((pid) => {
        const s = map.get(pid);
        if (!s) return;
        s.p++;
        s.rf += r1;
        s.ra += r2;
        s.sw += m.score1 || 0;
        s.sl += m.score2 || 0;
        if (team1Won) {
          s.w++;
          s.mp += winPts;
        } else if (isDraw) {
          s.d++;
          s.mp += drawPts;
        } else {
          s.l++;
          s.mp += lossPts;
        }
      });

      t2.forEach((pid) => {
        const s = map.get(pid);
        if (!s) return;
        s.p++;
        s.rf += r2;
        s.ra += r1;
        s.sw += m.score2 || 0;
        s.sl += m.score1 || 0;
        if (team2Won) {
          s.w++;
          s.mp += winPts;
        } else if (isDraw) {
          s.d++;
          s.mp += drawPts;
        } else {
          s.l++;
          s.mp += lossPts;
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.mp !== a.mp) return b.mp - a.mp;
      const sdA = a.sw - a.sl;
      const sdB = b.sw - b.sl;
      if (sdB !== sdA) return sdB - sdA;
      return (b.rf - b.ra) - (a.rf - a.ra);
    });
  }, [players, completedMatches, tournament.pointsPerWin, tournament.pointsPerLoss, tournament.pointsPerDraw]);

  const handleCopyBroadcast = async (key: string, text: string, label: string) => {
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedKey(key);
      showToast(`${label} copied for WhatsApp / Telegram!`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      showToast('Copy blocked by browser — please try again.');
    }
  };

  const buildCourtCallText = () => {
    const lines: string[] = [
      `🏆 *${tournament.name}*`,
      `📢 *LIVE COURT SCHEDULE* (${paceStats.done}/${paceStats.total} Completed)`,
      '',
    ];
    let hasActive = false;
    for (let c = 1; c <= ops.courtCount; c++) {
      const assign = ops.courts[c];
      if (!assign) continue;
      const m = matches.find((x) => x.id === assign.matchId);
      if (!m) continue;
      hasActive = true;
      lines.push(
        `🟢 *${getCourtLabel(c)} (R${m.round} M${m.matchOrder + 1}):* ${getTeamName(m.player1Id, m.player1PartnerId)} vs ${getTeamName(m.player2Id, m.player2PartnerId)}`
      );
    }
    if (!hasActive) {
      lines.push('No matches currently assigned on courts.');
    }
    const nextUp = smartQueue.filter((q) => q.isReadyPlayers).slice(0, 4);
    if (nextUp.length > 0) {
      lines.push('', '⏳ *NEXT UP (Get Ready):*');
      nextUp.forEach((q, idx) => {
        lines.push(
          `${idx + 1}. R${q.match.round} M${q.match.matchOrder + 1}: ${getTeamName(q.match.player1Id, q.match.player1PartnerId)} vs ${getTeamName(q.match.player2Id, q.match.player2PartnerId)}`
        );
      });
    }
    return lines.join('\n');
  };

  const buildStandingsText = () => {
    const lines: string[] = [
      `🏆 *${tournament.name}*`,
      `📊 *LIVE STANDINGS* (${paceStats.done}/${paceStats.total} Matches)`,
      '',
    ];
    quickStandings.forEach((s, idx) => {
      const rpd = s.rf - s.ra;
      const rpdStr = rpd > 0 ? `+${rpd}` : `${rpd}`;
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
      lines.push(`${medal} *${s.name}* — ${s.mp} pts | ${s.w}W-${s.l}L | Sets ${s.sw}-${s.sl} | RPD ${rpdStr}`);
    });
    return lines.join('\n');
  };

  const buildLatestResultsText = () => {
    const recent = [...completedMatches]
      .sort((a, b) => (b.playedAt || b.lastUpdated || 0) - (a.playedAt || a.lastUpdated || 0))
      .slice(0, 8);
    const lines: string[] = [
      `🏆 *${tournament.name}*`,
      `✅ *LATEST RESULTS*`,
      '',
    ];
    if (recent.length === 0) {
      lines.push('No completed matches yet.');
    } else {
      recent.forEach((m) => {
        const setStr =
          m.sets && m.sets.length > 0
            ? ` (${m.sets.map((s) => `${s.s1}-${s.s2}`).join(', ')})`
            : '';
        lines.push(
          `• R${m.round} M${m.matchOrder + 1}: *${getTeamName(m.player1Id, m.player1PartnerId)}* ${m.score1}-${m.score2} *${getTeamName(m.player2Id, m.player2PartnerId)}*${setStr}`
        );
      });
    }
    return lines.join('\n');
  };

  const handleExportBackupJSON = async () => {
    const podiumImages = await db.podiumImages.where('tournamentId').equals(tId).toArray();
    const payload = {
      schema: 'tournament-hero-event-backup-v1',
      exportedAt: new Date().toISOString(),
      tournament,
      players,
      matches,
      podiumImages,
      ops,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const safeName = tournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
    triggerBlobDownload(blob, `${safeName}-backup.json`);
    showToast('Full JSON event backup downloaded!');
  };

  if (tournament.status === 'draft') {
    return (
      <div className="py-16 text-center border-2 border-dashed border-[#2A2B2F] rounded-3xl bg-[#151619]/40">
        <Radio size={44} className="mx-auto text-[#F27D26]/60 mb-4" />
        <h3 className="text-xl font-black uppercase italic text-white mb-2">Control Desk Waiting</h3>
        <p className="text-sm text-[#8E9299] max-w-md mx-auto">
          Start the tournament and generate the bracket/schedule first. Once matches exist, you can assign courts, track live timers, prevent double-booking, umpire live, and broadcast WhatsApp updates here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Status & Controls Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-2 bg-gradient-to-br from-[#1A1B20] to-[#111216] border border-[#2A2B2F] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.25em] mb-1">
                <Radio size={13} className="animate-pulse" />
                Live Control Desk
              </div>
              <h3 className="text-2xl font-black uppercase italic tracking-tight text-white">
                {paceStats.pct}% Complete
              </h3>
              <p className="text-xs text-[#8E9299] mt-0.5 font-mono">
                {paceStats.done} finished • {pendingMatches.length} remaining • {Object.keys(ops.courts).length} active on court
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-mono uppercase text-[#8E9299] tracking-wider">Est. Finish</div>
              <div className="text-lg font-black text-white font-mono">
                {pendingMatches.length === 0
                  ? 'DONE'
                  : paceStats.etaMins != null
                  ? `~${paceStats.etaMins}m`
                  : '—'}
              </div>
              {paceStats.avgMinsPerMatch != null && (
                <div className="text-[9px] font-mono text-[#8E9299]">
                  ~{paceStats.avgMinsPerMatch}m / match pace
                </div>
              )}
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-[#0A0A0D] overflow-hidden border border-[#2A2B2F]">
            <div
              className="h-full bg-gradient-to-r from-[#F27D26] to-amber-400 transition-all duration-500"
              style={{ width: `${paceStats.pct}%` }}
            />
          </div>
        </div>

        {/* Court Setup Card */}
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8E9299]">Active Courts</span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleCourtCountChange(-1)}
                className="w-7 h-7 rounded-lg bg-[#0A0A0C] border border-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white"
              >
                <Minus size={13} />
              </button>
              <span className="w-6 text-center font-mono font-black text-sm text-white">{ops.courtCount}</span>
              <button
                onClick={() => handleCourtCountChange(1)}
                className="w-7 h-7 rounded-lg bg-[#0A0A0C] border border-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
          <button
            onClick={handleAutoFillCourts}
            className="w-full h-10 rounded-xl bg-[#F27D26] hover:bg-[#ff9445] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-[#F27D26]/20 transition-colors"
          >
            <Sparkles size={14} />
            Auto-Assign Best Matches
          </button>
        </div>

        {/* Safety Backup Card */}
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400">
              <ShieldCheck size={13} />
              Event Safety
            </div>
            <p className="text-[11px] text-[#8E9299] mt-1 leading-snug">
              Download a complete local JSON snapshot of matches, players & photos.
            </p>
          </div>
          <button
            onClick={handleExportBackupJSON}
            className="w-full h-10 rounded-xl bg-[#2A2B2F] hover:bg-[#3A3B40] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <Download size={14} />
            Backup JSON
          </button>
        </div>
      </div>

      {/* Live Courts Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-black uppercase tracking-[0.25em] text-[#8E9299] flex items-center gap-2">
            <Timer size={14} className="text-[#F27D26]" />
            Courts Live Board
          </h4>
          <span className="text-[10px] font-mono text-[#8E9299]">
            Conflict protection ON — players cannot be double-booked
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: ops.courtCount }, (_, idx) => idx + 1).map((courtNum) => {
            const assign = ops.courts[courtNum];
            const match = assign ? matches.find((m) => m.id === assign.matchId) : undefined;
            const label = getCourtLabel(courtNum);

            return (
              <div
                key={courtNum}
                className={cn(
                  'rounded-2xl border p-4 flex flex-col gap-3 transition-all',
                  match
                    ? 'bg-gradient-to-br from-[#19201C] to-[#121316] border-emerald-500/40 shadow-lg shadow-emerald-950/30'
                    : 'bg-[#151619]/70 border-dashed border-[#2A2B2F]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        'w-2.5 h-2.5 rounded-full shrink-0',
                        match ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
                      )}
                    />
                    <input
                      value={ops.courtNames[courtNum] ?? ''}
                      onChange={(e) =>
                        setOps((prev) => ({
                          ...prev,
                          courtNames: { ...prev.courtNames, [courtNum]: e.target.value },
                        }))
                      }
                      placeholder={`Court ${courtNum}`}
                      className="bg-transparent text-sm font-black uppercase italic text-white placeholder:text-white/90 focus:outline-none border-b border-transparent focus:border-[#F27D26] w-28 truncate"
                      title="Click to rename court"
                    />
                  </div>
                  {match && assign ? (
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/50 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] font-bold">
                        {formatDuration(now - assign.assignedAt)}
                      </span>
                      <button
                        onClick={() => handleReleaseCourt(courtNum)}
                        className="p-1 rounded-lg text-[#8E9299] hover:text-red-400 hover:bg-red-500/10"
                        title="Release court"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Idle</span>
                  )}
                </div>

                {match ? (
                  <>
                    <div className="bg-black/35 rounded-xl p-3 border border-white/5 space-y-1.5">
                      <div className="text-[10px] font-mono text-[#8E9299] uppercase tracking-wider">
                        Round {match.round} • Match {match.matchOrder + 1}
                      </div>
                      <div className="text-sm font-black text-white uppercase italic leading-snug">
                        {getTeamName(match.player1Id, match.player1PartnerId)}
                      </div>
                      <div className="text-[10px] font-black text-[#F27D26] tracking-widest">VS</div>
                      <div className="text-sm font-black text-white uppercase italic leading-snug">
                        {getTeamName(match.player2Id, match.player2PartnerId)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-auto">
                      <button
                        onClick={() => setScoringMatch({ match, courtLabel: label })}
                        className="flex-1 h-9 rounded-xl bg-[#F27D26] hover:bg-[#ff9445] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-[#F27D26]/20 transition-colors"
                      >
                        <Zap size={13} fill="currentColor" />
                        Live Scoreboard
                      </button>
                      <button
                        onClick={() =>
                          showConfirm(
                            'Quick Forfeit',
                            `Pick who won Match ${match.matchOrder + 1} by forfeit? (Cancel to keep active)`,
                            async () => {
                              if (match.player1Id != null) {
                                await tournamentService.forfeitMatch(match.id!, match.player1Id);
                                syncToCloud();
                                handleReleaseCourt(courtNum);
                              }
                            },
                            'danger'
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-[#2A2B2F] hover:bg-red-500/20 text-[#8E9299] hover:text-red-300 text-[10px] font-black uppercase tracking-wider transition-colors"
                        title="Mark walkover/forfeit"
                      >
                        WO
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center py-6 gap-2 text-center">
                    <p className="text-[11px] text-[#8E9299]">Court is ready for the next match.</p>
                    {smartQueue.find((q) => q.canAssign) && (
                      <button
                        onClick={() => {
                          const next = smartQueue.find((q) => q.canAssign);
                          if (next) handleAssignToCourt(next.match.id!, courtNum);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#2A2B2F] hover:bg-[#F27D26] text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                      >
                        <Play size={11} fill="currentColor" /> Call Next Ready Match
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* WhatsApp / Telegram Instant Broadcast Bar */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h4 className="text-xs font-black uppercase tracking-[0.22em] text-white flex items-center gap-2">
              <Share2 size={14} className="text-emerald-400" />
              Instant Broadcast (WhatsApp / Telegram)
            </h4>
            <p className="text-[11px] text-[#8E9299] mt-0.5">
              One tap copies clean formatted updates for your players & group chats.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() => handleCopyBroadcast('courts', buildCourtCallText(), 'Court Schedule')}
            className="h-11 px-4 rounded-xl bg-[#0D1110] hover:bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            {copiedKey === 'courts' ? <Check size={15} /> : <Copy size={15} />}
            Copy Court Calls
          </button>
          <button
            onClick={() => handleCopyBroadcast('standings', buildStandingsText(), 'Live Standings')}
            className="h-11 px-4 rounded-xl bg-[#0D1016] hover:bg-sky-950/50 border border-sky-500/30 text-sky-300 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            {copiedKey === 'standings' ? <Check size={15} /> : <Trophy size={15} />}
            Copy Live Standings
          </button>
          <button
            onClick={() => handleCopyBroadcast('results', buildLatestResultsText(), 'Latest Results')}
            className="h-11 px-4 rounded-xl bg-[#16120D] hover:bg-amber-950/50 border border-amber-500/30 text-amber-300 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            {copiedKey === 'results' ? <Check size={15} /> : <CheckCircle2 size={15} />}
            Copy Latest Results
          </button>
        </div>
      </div>

      {/* Smart Rest-Aware Queue */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2A2B2F] flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-black uppercase tracking-[0.22em] text-white flex items-center gap-2">
              <Users size={14} className="text-[#F27D26]" />
              Smart Match Queue ({smartQueue.length})
            </h4>
            <p className="text-[11px] text-[#8E9299] mt-0.5">
              Sorted by availability, round order, and longest player rest time.
            </p>
          </div>
        </div>

        {smartQueue.length === 0 ? (
          <div className="py-12 text-center text-[#8E9299] text-sm">
            {pendingMatches.length === 0
              ? 'All tournament matches are completed! Head to Podium to print certificates.'
              : 'All pending matches are currently live on courts.'}
          </div>
        ) : (
          <div className="divide-y divide-[#2A2B2F]/60">
            {smartQueue.slice(0, 20).map((item) => {
              const m = item.match;
              const p1 = getTeamName(m.player1Id, m.player1PartnerId);
              const p2 = getTeamName(m.player2Id, m.player2PartnerId);
              return (
                <div
                  key={m.id}
                  className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1A1B20] transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className="px-2 py-1 rounded bg-[#0A0A0D] border border-[#2A2B2F] text-[10px] font-mono font-bold text-[#8E9299] shrink-0">
                      R{m.round}•M{m.matchOrder + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-black text-white uppercase italic truncate">
                        {p1} <span className="text-[#F27D26] not-italic mx-1">vs</span> {p2}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {item.canAssign ? (
                          <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 size={10} /> READY
                          </span>
                        ) : !item.isReadyPlayers ? (
                          <span className="text-[10px] font-mono font-bold text-zinc-500 flex items-center gap-1">
                            <Clock size={10} /> WAITING TBD
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono font-bold text-amber-400 flex items-center gap-1">
                            <AlertCircle size={10} /> BUSY ({item.conflictCourts.map((c) => getCourtLabel(c)).join(', ')})
                          </span>
                        )}
                        {item.isReadyPlayers && item.mostRecentPlayed > 0 && (
                          <span className="text-[10px] font-mono text-[#8E9299]">
                            Rested {Math.max(0, Math.floor((now - item.mostRecentPlayed) / 60000))}m
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.isReadyPlayers && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleAssignToCourt(m.id!)}
                        disabled={!item.canAssign}
                        className="h-8 px-3 rounded-lg bg-[#2A2B2F] hover:bg-[#F27D26] text-white text-[10px] font-black uppercase tracking-wider disabled:opacity-35 transition-colors flex items-center gap-1"
                      >
                        <Play size={10} fill="currentColor" /> Call
                      </button>
                      <button
                        onClick={() => setScoringMatch({ match: m })}
                        className="h-8 px-3 rounded-lg bg-[#F27D26]/15 hover:bg-[#F27D26] border border-[#F27D26]/40 text-[#F27D26] hover:text-white text-[10px] font-black uppercase tracking-wider transition-colors flex items-center gap-1"
                      >
                        <Zap size={10} /> Score Live
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-xl border bg-[#102016] border-emerald-500/40 text-emerald-300 shadow-2xl text-xs font-bold flex items-center gap-2">
          <Check size={14} /> {toast}
        </div>
      )}

      {/* Full-Screen Live Umpire Scoreboard */}
      {scoringMatch && (
        <LiveScorerModal
          isOpen={true}
          onClose={() => setScoringMatch(null)}
          match={scoringMatch.match}
          p1Name={getTeamName(scoringMatch.match.player1Id, scoringMatch.match.player1PartnerId)}
          p2Name={getTeamName(scoringMatch.match.player2Id, scoringMatch.match.player2PartnerId)}
          bestOf={tournament.bestOf}
          courtLabel={scoringMatch.courtLabel}
          sport={tournament.sport}
          onSave={async (sets, playedAt) => {
            await tournamentService.updateMatchScore(scoringMatch.match.id!, sets, playedAt);
            syncToCloud();
            showToast('Match result saved & synced!');
          }}
        />
      )}
    </div>
  );
};
