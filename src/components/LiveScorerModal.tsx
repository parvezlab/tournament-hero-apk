import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  RotateCcw,
  ArrowLeftRight,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Trophy,
  CheckCircle2,
  Monitor,
  SlidersHorizontal,
  Plus,
  Minus,
  Undo2,
  CircleDot,
} from 'lucide-react';
import type { Match } from '../db';
import { cn } from '../lib/utils';

export interface LiveScorerModalProps {
  isOpen: boolean;
  onClose: () => void;
  match: Match;
  p1Name: string;
  p2Name: string;
  bestOf: number;
  courtLabel?: string;
  sport?: string;
  isSwappedInitial?: boolean;
  onSave: (sets: { s1: number; s2: number }[], playedAt?: number) => Promise<void> | void;
}

interface ScoreSnapshot {
  sets: { s1: number; s2: number }[];
  currentIdx: number;
  server: 1 | 2;
}

const TARGET_PRESETS = [11, 15, 21, 25];

function getDefaultTargetForSport(sport?: string): number {
  const s = (sport || '').toLowerCase();
  if (s.includes('table tennis') || s.includes('tt') || s.includes('ping') || s.includes('squash') || s.includes('pickle')) return 11;
  if (s.includes('volley')) return 25;
  return 21;
}

function playTone(enabled: boolean, freq: number, durationMs: number, volume = 0.08, type: OscillatorType = 'sine') {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
    osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, durationMs + 120);
  } catch {
    // Ignore audio context blocks on restricted devices
  }
}

export const LiveScorerModal: React.FC<LiveScorerModalProps> = ({
  isOpen,
  onClose,
  match,
  p1Name,
  p2Name,
  bestOf,
  courtLabel,
  sport,
  isSwappedInitial = false,
  onSave,
}) => {
  const winThreshold = Math.max(1, Math.ceil(bestOf / 2));
  const [targetPoints, setTargetPoints] = useState<number>(() => getDefaultTargetForSport(sport));
  const [winByTwo, setWinByTwo] = useState<boolean>(true);
  const [capAt30, setCapAt30] = useState<boolean>(() => getDefaultTargetForSport(sport) === 21);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isSwapped, setIsSwapped] = useState<boolean>(isSwappedInitial);
  const [isBroadcastMode, setIsBroadcastMode] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [sets, setSets] = useState<{ s1: number; s2: number }[]>([{ s1: 0, s2: 0 }]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [server, setServer] = useState<1 | 2>(1);
  const [history, setHistory] = useState<ScoreSnapshot[]>([]);

  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const lastTargetRef = useRef<number>(targetPoints);

  // Reset cleanly every time modal opens for a match
  useEffect(() => {
    if (!isOpen) return;
    const initialSets =
      match.sets && match.sets.length > 0
        ? match.sets.map((s) => ({ s1: s.s1, s2: s.s2 }))
        : [{ s1: 0, s2: 0 }];
    setSets(initialSets);
    setCurrentIdx(Math.max(0, initialSets.length - 1));
    setServer(1);
    setHistory([]);
    setIsSwapped(isSwappedInitial);
    setElapsedSec(0);
    setTimerRunning(match.status !== 'completed');
    setSaveNotice(null);
    setIsBroadcastMode(false);
    setShowSettings(false);
    const defTarget = getDefaultTargetForSport(sport);
    setTargetPoints(defTarget);
    lastTargetRef.current = defTarget;
    setCapAt30(defTarget === 21);
  }, [isOpen, match.id, match.sets, match.status, isSwappedInitial, sport]);

  useEffect(() => {
    if (!isOpen || !timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen, timerRunning]);

  const isSetFinished = useCallback(
    (s: { s1: number; s2: number }): 1 | 2 | null => {
      const cap = capAt30 && targetPoints === 21 ? 30 : Infinity;
      if (s.s1 >= cap && s.s1 > s.s2) return 1;
      if (s.s2 >= cap && s.s2 > s.s1) return 2;
      if (winByTwo) {
        if (s.s1 >= targetPoints && s.s1 - s.s2 >= 2) return 1;
        if (s.s2 >= targetPoints && s.s2 - s.s1 >= 2) return 2;
      } else {
        if (s.s1 >= targetPoints && s.s1 > s.s2) return 1;
        if (s.s2 >= targetPoints && s.s2 > s.s1) return 2;
      }
      return null;
    },
    [targetPoints, winByTwo, capAt30]
  );

  const summary = useMemo(() => {
    let sets1 = 0;
    let sets2 = 0;
    let totalR1 = 0;
    let totalR2 = 0;
    sets.forEach((s) => {
      totalR1 += s.s1;
      totalR2 += s.s2;
      const w = isSetFinished(s);
      if (w === 1) sets1++;
      else if (w === 2) sets2++;
    });
    const matchWinner: 1 | 2 | null =
      sets1 >= winThreshold ? 1 : sets2 >= winThreshold ? 2 : null;
    const currentSet = sets[currentIdx] || { s1: 0, s2: 0 };
    const currentWinner = isSetFinished(currentSet);
    const isDeuce =
      winByTwo &&
      currentSet.s1 >= targetPoints - 1 &&
      currentSet.s2 >= targetPoints - 1 &&
      currentSet.s1 === currentSet.s2 &&
      !currentWinner;
    const isGamePointP1 =
      !currentWinner &&
      ((currentSet.s1 >= targetPoints - 1 && (!winByTwo || currentSet.s1 - currentSet.s2 >= 1)) ||
        (capAt30 && targetPoints === 21 && currentSet.s1 === 29 && currentSet.s2 === 29));
    const isGamePointP2 =
      !currentWinner &&
      ((currentSet.s2 >= targetPoints - 1 && (!winByTwo || currentSet.s2 - currentSet.s1 >= 1)) ||
        (capAt30 && targetPoints === 21 && currentSet.s2 === 29 && currentSet.s1 === 29));

    return {
      sets1,
      sets2,
      totalR1,
      totalR2,
      matchWinner,
      currentSet,
      currentWinner,
      isDeuce,
      isGamePointP1,
      isGamePointP2,
    };
  }, [sets, currentIdx, isSetFinished, winThreshold, targetPoints, winByTwo, capAt30]);

  const addPoint = useCallback(
    (side: 1 | 2, delta: 1 | -1) => {
      if (delta === 1 && summary.matchWinner) return;
      if (delta === 1 && summary.currentWinner) return;

      const cur = sets[currentIdx] || { s1: 0, s2: 0 };
      const nextVal = Math.max(0, (side === 1 ? cur.s1 : cur.s2) + delta);
      if (delta === -1 && nextVal === (side === 1 ? cur.s1 : cur.s2)) return;

      setHistory((prev) => [
        ...prev.slice(-80),
        {
          sets: sets.map((s) => ({ ...s })),
          currentIdx,
          server,
        },
      ]);

      const updatedSet = side === 1 ? { ...cur, s1: nextVal } : { ...cur, s2: nextVal };
      const nextSets = sets.map((s, idx) => (idx === currentIdx ? updatedSet : s));

      setSets(nextSets);
      if (delta === 1) {
        setServer(side);
        if (!timerRunning) setTimerRunning(true);
      }

      const justWon = delta === 1 ? isSetFinished(updatedSet) : null;
      if (justWon) {
        let w1 = 0;
        let w2 = 0;
        nextSets.forEach((s) => {
          const w = isSetFinished(s);
          if (w === 1) w1++;
          else if (w === 2) w2++;
        });
        if (w1 >= winThreshold || w2 >= winThreshold) {
          setTimerRunning(false);
          playTone(soundEnabled, 880, 140, 0.11, 'triangle');
          window.setTimeout(() => playTone(soundEnabled, 1175, 280, 0.12, 'triangle'), 150);
        } else {
          playTone(soundEnabled, 660, 160, 0.1, 'triangle');
          window.setTimeout(() => playTone(soundEnabled, 880, 180, 0.1, 'triangle'), 170);
        }
      } else {
        playTone(soundEnabled, side === 1 ? 520 : 440, 75, 0.06, 'sine');
      }
    },
    [sets, currentIdx, server, summary.matchWinner, summary.currentWinner, isSetFinished, winThreshold, soundEnabled, timerRunning]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setSets(last.sets);
      setCurrentIdx(last.currentIdx);
      setServer(last.server);
      playTone(soundEnabled, 320, 65, 0.05, 'sine');
      return prev.slice(0, -1);
    });
  }, [soundEnabled]);

  const handleStartNextSet = useCallback(() => {
    if (sets.length >= bestOf || summary.matchWinner) return;
    setHistory((prev) => [
      ...prev.slice(-80),
      { sets: sets.map((s) => ({ ...s })), currentIdx, server },
    ]);
    const next = [...sets, { s1: 0, s2: 0 }];
    setSets(next);
    setCurrentIdx(next.length - 1);
    setIsSwapped((prev) => !prev);
    playTone(soundEnabled, 587, 120, 0.08, 'triangle');
  }, [sets, bestOf, summary.matchWinner, currentIdx, server, soundEnabled]);

  const handleResetMatch = () => {
    setHistory((prev) => [
      ...prev.slice(-80),
      { sets: sets.map((s) => ({ ...s })), currentIdx, server },
    ]);
    setSets([{ s1: 0, s2: 0 }]);
    setCurrentIdx(0);
    setServer(1);
    setElapsedSec(0);
    setTimerRunning(false);
    setSaveNotice(null);
  };

  const handleFinalize = async (forceSaveEvenIfIncomplete = false) => {
    const cleanSets = sets.filter((s) => s.s1 > 0 || s.s2 > 0);
    if (cleanSets.length === 0) {
      setSaveNotice('Record at least one point before saving.');
      return;
    }
    if (!summary.matchWinner && !forceSaveEvenIfIncomplete) {
      setSaveNotice(`Match needs ${winThreshold} set${winThreshold > 1 ? 's' : ''} to complete — tap "Save Progress" to keep partial score.`);
      return;
    }
    setIsSaving(true);
    setSaveNotice(null);
    try {
      await onSave(cleanSets, Date.now());
      playTone(soundEnabled, 1046, 220, 0.1, 'triangle');
      onClose();
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Failed to save score.');
    } finally {
      setIsSaving(false);
    }
  };

  // Keyboard shortcuts for lightning-fast laptop umpiring
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (isBroadcastMode) setIsBroadcastMode(false);
        else onClose();
      } else if (key === 'q' || key === '1') {
        addPoint(isSwapped ? 2 : 1, 1);
      } else if (key === 'p' || key === '2') {
        addPoint(isSwapped ? 1 : 2, 1);
      } else if (key === 'a') {
        addPoint(isSwapped ? 2 : 1, -1);
      } else if (key === 'l') {
        addPoint(isSwapped ? 1 : 2, -1);
      } else if (key === 'u' || key === 'z') {
        handleUndo();
      } else if (key === 's') {
        setIsSwapped((prev) => !prev);
      } else if (key === ' ') {
        e.preventDefault();
        setTimerRunning((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSwapped, addPoint, handleUndo, onClose, isBroadcastMode]);

  if (!isOpen) return null;

  const formatTimer = (total: number) => {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const leftSide: 1 | 2 = isSwapped ? 2 : 1;
  const rightSide: 1 | 2 = isSwapped ? 1 : 2;
  const leftName = leftSide === 1 ? p1Name : p2Name;
  const rightName = rightSide === 1 ? p1Name : p2Name;
  const leftScore = leftSide === 1 ? summary.currentSet.s1 : summary.currentSet.s2;
  const rightScore = rightSide === 1 ? summary.currentSet.s1 : summary.currentSet.s2;
  const leftSetsWon = leftSide === 1 ? summary.sets1 : summary.sets2;
  const rightSetsWon = rightSide === 1 ? summary.sets2 : summary.sets1;
  const leftGamePoint = leftSide === 1 ? summary.isGamePointP1 : summary.isGamePointP2;
  const rightGamePoint = rightSide === 1 ? summary.isGamePointP2 : summary.isGamePointP1;
  const leftWinner = summary.matchWinner === leftSide || summary.currentWinner === leftSide;
  const rightWinner = summary.matchWinner === rightSide || summary.currentWinner === rightSide;

  return (
    <div className="fixed inset-0 z-[140] bg-[#070709] text-white flex flex-col select-none no-print">
      {/* Top Umpire Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#2A2B2F] bg-[#111216]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F27D26] flex items-center justify-center shrink-0 shadow-lg shadow-[#F27D26]/20">
            <CircleDot size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black uppercase italic tracking-tight truncate">
                {isBroadcastMode ? 'Live Court Scoreboard' : 'Live Umpire Desk'}
              </span>
              {courtLabel && (
                <span className="px-2 py-0.5 rounded bg-[#F27D26]/20 border border-[#F27D26]/40 text-[#F27D26] text-[10px] font-mono font-black uppercase shrink-0">
                  {courtLabel}
                </span>
              )}
            </div>
            <p className="text-[10px] font-mono text-[#8E9299] uppercase tracking-wider truncate">
              Round {match.round} • Match {match.matchOrder + 1} • Best of {bestOf} • First to {targetPoints}
              {winByTwo ? ' (Win by 2)' : ''}
            </p>
          </div>
        </div>

        {/* Center Live Clock */}
        <div className="flex items-center gap-2 bg-[#0A0A0C] border border-[#2A2B2F] px-3 py-1.5 rounded-xl">
          <span
            className={cn(
              'w-2 h-2 rounded-full',
              timerRunning ? 'bg-red-500 animate-pulse' : 'bg-zinc-600'
            )}
          />
          <span className="font-mono text-sm sm:text-base font-black tracking-widest min-w-[54px] text-center">
            {formatTimer(elapsedSec)}
          </span>
          <button
            onClick={() => setTimerRunning((v) => !v)}
            className="p-1.5 rounded-lg bg-[#1A1B20] hover:bg-[#2A2B2F] text-white transition-colors"
            title={timerRunning ? 'Pause timer (Space)' : 'Start timer (Space)'}
          >
            {timerRunning ? <Pause size={13} /> : <Play size={13} />}
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsBroadcastMode((v) => !v)}
            className={cn(
              'h-9 px-3 rounded-lg border text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors',
              isBroadcastMode
                ? 'bg-[#F27D26] border-[#F27D26] text-white'
                : 'bg-[#1A1B20] border-[#2A2B2F] text-[#C8CBD0] hover:text-white'
            )}
            title="Toggle distraction-free spectator scoreboard"
          >
            <Monitor size={14} />
            <span className="hidden sm:inline">{isBroadcastMode ? 'Umpire View' : 'TV Display'}</span>
          </button>
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            className="w-9 h-9 rounded-lg bg-[#1A1B20] border border-[#2A2B2F] flex items-center justify-center text-[#C8CBD0] hover:text-white transition-colors"
            title={soundEnabled ? 'Mute referee tones' : 'Enable referee tones'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={cn(
              'w-9 h-9 rounded-lg border flex items-center justify-center transition-colors',
              showSettings
                ? 'bg-[#F27D26]/20 border-[#F27D26] text-[#F27D26]'
                : 'bg-[#1A1B20] border-[#2A2B2F] text-[#C8CBD0] hover:text-white'
            )}
            title="Scoring rules"
          >
            <SlidersHorizontal size={15} />
          </button>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-[#1A1B20] border border-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white hover:border-red-500/40 transition-colors"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Inline Rules Drawer */}
      {showSettings && !isBroadcastMode && (
        <div className="bg-[#15161B] border-b border-[#2A2B2F] px-4 py-3 flex flex-wrap items-center justify-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#8E9299] font-mono uppercase text-[10px] tracking-wider">Set Target:</span>
            {TARGET_PRESETS.map((pt) => (
              <button
                key={pt}
                onClick={() => {
                  setTargetPoints(pt);
                  setCapAt30(pt === 21);
                }}
                className={cn(
                  'px-2.5 py-1 rounded-lg font-mono font-bold text-xs border transition-colors',
                  targetPoints === pt
                    ? 'bg-[#F27D26] border-[#F27D26] text-white'
                    : 'bg-[#0A0A0C] border-[#2A2B2F] text-[#8E9299] hover:text-white'
                )}
              >
                {pt}
              </button>
            ))}
            <input
              type="number"
              min={3}
              max={99}
              value={targetPoints}
              onChange={(e) => {
                const v = Math.max(3, Math.min(99, parseInt(e.target.value, 10) || 11));
                setTargetPoints(v);
              }}
              className="w-14 px-2 py-1 rounded-lg bg-[#0A0A0C] border border-[#2A2B2F] text-white font-mono text-xs text-center"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-[#C8CBD0]">
            <input
              type="checkbox"
              checked={winByTwo}
              onChange={(e) => setWinByTwo(e.target.checked)}
              className="accent-[#F27D26] w-3.5 h-3.5"
            />
            Win by 2 (Deuce)
          </label>
          {targetPoints === 21 && (
            <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-[#C8CBD0]">
              <input
                type="checkbox"
                checked={capAt30}
                onChange={(e) => setCapAt30(e.target.checked)}
                className="accent-[#F27D26] w-3.5 h-3.5"
              />
              Cap at 30 (Badminton BWF)
            </label>
          )}
        </div>
      )}

      {/* Set Strip */}
      <div className="bg-[#0D0E12] border-b border-[#2A2B2F]/70 px-4 py-2 flex items-center justify-center gap-2 overflow-x-auto">
        {sets.map((s, idx) => {
          const w = isSetFinished(s);
          const isCurrent = idx === currentIdx;
          return (
            <button
              key={idx}
              onClick={() => setCurrentIdx(idx)}
              className={cn(
                'px-3 py-1 rounded-lg font-mono text-xs font-bold border flex items-center gap-2 whitespace-nowrap transition-colors',
                isCurrent
                  ? 'bg-[#F27D26]/15 border-[#F27D26] text-white'
                  : 'bg-[#15161B] border-[#2A2B2F] text-[#8E9299] hover:text-white'
              )}
            >
              <span className="text-[10px] uppercase tracking-wider opacity-80">Set {idx + 1}</span>
              <span className={cn(w === 1 ? 'text-green-400' : '')}>{s.s1}</span>
              <span className="opacity-40">-</span>
              <span className={cn(w === 2 ? 'text-green-400' : '')}>{s.s2}</span>
            </button>
          );
        })}
        {summary.currentWinner && !summary.matchWinner && sets.length < bestOf && (
          <button
            onClick={handleStartNextSet}
            className="px-3 py-1 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1 shadow-lg shadow-green-600/20"
          >
            <Plus size={13} /> Next Set ({sets.length + 1})
          </button>
        )}
      </div>

      {/* Status Banner (Deuce / Game Point / Winner) */}
      {(summary.matchWinner || summary.currentWinner || summary.isDeuce || summary.isGamePointP1 || summary.isGamePointP2) && (
        <div
          className={cn(
            'px-4 py-2 text-center text-xs sm:text-sm font-black uppercase tracking-[0.2em] flex items-center justify-center gap-2',
            summary.matchWinner
              ? 'bg-gradient-to-r from-yellow-600/20 via-yellow-500/30 to-yellow-600/20 text-yellow-300 border-b border-yellow-500/40'
              : summary.currentWinner
              ? 'bg-green-500/15 text-green-300 border-b border-green-500/30'
              : 'bg-[#F27D26]/15 text-[#F27D26] border-b border-[#F27D26]/30'
          )}
        >
          {summary.matchWinner ? (
            <>
              <Trophy size={16} />
              Match Winner: {summary.matchWinner === 1 ? p1Name : p2Name} ({summary.sets1} - {summary.sets2})
            </>
          ) : summary.currentWinner ? (
            <>
              <CheckCircle2 size={15} />
              Set {currentIdx + 1} Won by {summary.currentWinner === 1 ? p1Name : p2Name}
            </>
          ) : summary.isDeuce ? (
            'DEUCE — Next Two Points Win Set'
          ) : (
            <>
              Game Point • {summary.isGamePointP1 ? p1Name : p2Name}
            </>
          )}
        </div>
      )}

      {/* Main Split Court Scoreboard */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 min-h-0">
        {/* LEFT PANEL */}
        <div
          onClick={() => !isBroadcastMode && addPoint(leftSide, 1)}
          className={cn(
            'relative flex flex-col items-center justify-between p-5 sm:p-8 border-b md:border-b-0 md:border-r border-[#2A2B2F] transition-colors',
            !isBroadcastMode && 'cursor-pointer active:bg-[#192338]',
            leftWinner
              ? 'bg-gradient-to-b from-green-950/60 to-[#0B111C]'
              : 'bg-gradient-to-b from-[#101829] to-[#0A0C12]'
          )}
        >
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setServer(leftSide);
              }}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest border flex items-center gap-1.5',
                server === leftSide
                  ? 'bg-yellow-500/20 border-yellow-400 text-yellow-300'
                  : 'bg-white/5 border-white/10 text-zinc-400'
              )}
            >
              <span className={cn('w-2 h-2 rounded-full', server === leftSide ? 'bg-yellow-400' : 'bg-zinc-600')} />
              {server === leftSide ? 'Serving' : 'Receiving'}
            </button>
            <div className="px-3 py-1 rounded-lg bg-white/10 font-mono text-xs font-black tracking-wider">
              SETS: <span className="text-sky-300 text-base ml-1">{leftSetsWon}</span>
            </div>
          </div>

          <div className="flex flex-col items-center text-center my-4 min-w-0 w-full">
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-black uppercase italic tracking-tight text-white max-w-full break-words leading-tight">
              {leftName}
            </h2>
            {leftGamePoint && (
              <span className="mt-2 px-3 py-0.5 rounded bg-yellow-500 text-black text-[10px] font-black uppercase tracking-widest animate-pulse">
                Game Point
              </span>
            )}
            <div
              className={cn(
                'font-mono font-black leading-none tracking-tighter tabular-nums mt-3',
                isBroadcastMode ? 'text-[clamp(6rem,20vw,16rem)]' : 'text-[clamp(5.2rem,17vw,12.5rem)]',
                leftWinner ? 'text-green-400' : 'text-sky-300'
              )}
            >
              {leftScore}
            </div>
          </div>

          {!isBroadcastMode ? (
            <div className="w-full flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  addPoint(leftSide, -1);
                }}
                className="h-12 px-5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-white font-black flex items-center gap-1.5 transition-colors"
              >
                <Minus size={18} /> 1
              </button>
              <span className="text-[10px] font-mono text-sky-200/50 uppercase tracking-widest">
                Tap panel for +1 (Key: Q / 1)
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  addPoint(leftSide, 1);
                }}
                className="h-12 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black flex items-center gap-1.5 shadow-lg shadow-sky-500/25 transition-colors"
              >
                <Plus size={20} /> POINT
              </button>
            </div>
          ) : (
            <div className="h-4" />
          )}
        </div>

        {/* RIGHT PANEL */}
        <div
          onClick={() => !isBroadcastMode && addPoint(rightSide, 1)}
          className={cn(
            'relative flex flex-col items-center justify-between p-5 sm:p-8 transition-colors',
            !isBroadcastMode && 'cursor-pointer active:bg-[#2a1911]',
            rightWinner
              ? 'bg-gradient-to-b from-green-950/60 to-[#0B111C]'
              : 'bg-gradient-to-b from-[#23140E] to-[#0E0A08]'
          )}
        >
          <div className="w-full flex items-center justify-between gap-2">
            <div className="px-3 py-1 rounded-lg bg-white/10 font-mono text-xs font-black tracking-wider">
              SETS: <span className="text-[#F27D26] text-base ml-1">{rightSetsWon}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setServer(rightSide);
              }}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest border flex items-center gap-1.5',
                server === rightSide
                  ? 'bg-yellow-500/20 border-yellow-400 text-yellow-300'
                  : 'bg-white/5 border-white/10 text-zinc-400'
              )}
            >
              <span className={cn('w-2 h-2 rounded-full', server === rightSide ? 'bg-yellow-400' : 'bg-zinc-600')} />
              {server === rightSide ? 'Serving' : 'Receiving'}
            </button>
          </div>

          <div className="flex flex-col items-center text-center my-4 min-w-0 w-full">
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-black uppercase italic tracking-tight text-white max-w-full break-words leading-tight">
              {rightName}
            </h2>
            {rightGamePoint && (
              <span className="mt-2 px-3 py-0.5 rounded bg-yellow-500 text-black text-[10px] font-black uppercase tracking-widest animate-pulse">
                Game Point
              </span>
            )}
            <div
              className={cn(
                'font-mono font-black leading-none tracking-tighter tabular-nums mt-3',
                isBroadcastMode ? 'text-[clamp(6rem,20vw,16rem)]' : 'text-[clamp(5.2rem,17vw,12.5rem)]',
                rightWinner ? 'text-green-400' : 'text-[#F27D26]'
              )}
            >
              {rightScore}
            </div>
          </div>

          {!isBroadcastMode ? (
            <div className="w-full flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  addPoint(rightSide, -1);
                }}
                className="h-12 px-5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-white font-black flex items-center gap-1.5 transition-colors"
              >
                <Minus size={18} /> 1
              </button>
              <span className="text-[10px] font-mono text-orange-200/50 uppercase tracking-widest">
                Tap panel for +1 (Key: P / 2)
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  addPoint(rightSide, 1);
                }}
                className="h-12 px-6 rounded-xl bg-[#F27D26] hover:bg-[#ff9445] text-white font-black flex items-center gap-1.5 shadow-lg shadow-[#F27D26]/25 transition-colors"
              >
                <Plus size={20} /> POINT
              </button>
            </div>
          ) : (
            <div className="h-4" />
          )}
        </div>
      </div>

      {/* Bottom Action Dock */}
      {!isBroadcastMode && (
        <div className="bg-[#111216] border-t border-[#2A2B2F] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              className="h-10 px-3.5 rounded-xl bg-[#1A1B20] border border-[#2A2B2F] text-xs font-bold text-white flex items-center gap-1.5 hover:bg-[#2A2B2F] disabled:opacity-35 transition-colors"
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              onClick={() => setIsSwapped((v) => !v)}
              className="h-10 px-3.5 rounded-xl bg-[#1A1B20] border border-[#2A2B2F] text-xs font-bold text-white flex items-center gap-1.5 hover:bg-[#2A2B2F] transition-colors"
            >
              <ArrowLeftRight size={14} /> Swap Ends
            </button>
            <button
              onClick={handleResetMatch}
              className="h-10 px-3 rounded-xl bg-[#1A1B20] border border-[#2A2B2F] text-xs font-bold text-[#8E9299] hover:text-red-400 hover:border-red-500/30 flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {saveNotice && (
              <span className="text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                {saveNotice}
              </span>
            )}
            <span className="hidden lg:inline text-[11px] font-mono text-[#8E9299] mr-1">
              Rally: {summary.totalR1} - {summary.totalR2}
            </span>
            {!summary.matchWinner && (
              <button
                onClick={() => handleFinalize(true)}
                disabled={isSaving}
                className="h-10 px-4 rounded-xl bg-[#2A2B2F] hover:bg-[#3A3B40] text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
              >
                Save Progress
              </button>
            )}
            <button
              onClick={() => handleFinalize(false)}
              disabled={isSaving}
              className={cn(
                'h-10 px-5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg disabled:opacity-50 transition-colors',
                summary.matchWinner
                  ? 'bg-green-600 hover:bg-green-500 text-white shadow-green-600/30'
                  : 'bg-[#F27D26] hover:bg-[#ff9445] text-white shadow-[#F27D26]/25'
              )}
            >
              <CheckCircle2 size={16} />
              {isSaving ? 'Saving...' : summary.matchWinner ? 'Finalize & Save Match' : 'Save Score'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
