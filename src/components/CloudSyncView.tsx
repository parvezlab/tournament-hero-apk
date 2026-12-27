import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import {
  Cloud,
  CloudOff,
  Upload,
  Download,
  RefreshCw,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Database,
  Wifi,
  WifiOff,
  Clock,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Swords,
  Image as ImageIcon,
  History,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { db, ensureDbOpen, isDbRecoveryError, repairLocalDatabase } from '../db';
import { cn } from '../lib/utils';

interface CloudSyncViewProps {
  user: User | null;
  isOnline: boolean;
  isSyncing: boolean;
  lastSynced: number | null;
  syncError: string | null;
  quotaExceeded: boolean;
  autoSyncEnabled: boolean;
  onToggleAutoSync: (enabled: boolean) => void;
  onUpload: () => void;
  onDownload: () => void;
  onFullSync: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onDismissError: () => void;
  onAfterDbRepair: () => Promise<void>;
  showConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    variant?: 'primary' | 'danger'
  ) => void;
}

interface PendingBreakdown {
  tournaments: number;
  players: number;
  matches: number;
  clubPlayers: number;
  podiumImages: number;
  savedStandings: number;
  deletions: number;
  total: number;
}

const EMPTY_BREAKDOWN: PendingBreakdown = {
  tournaments: 0,
  players: 0,
  matches: 0,
  clubPlayers: 0,
  podiumImages: 0,
  savedStandings: 0,
  deletions: 0,
  total: 0,
};

export const CloudSyncView: React.FC<CloudSyncViewProps> = ({
  user,
  isOnline,
  isSyncing,
  lastSynced,
  syncError,
  quotaExceeded,
  autoSyncEnabled,
  onToggleAutoSync,
  onUpload,
  onDownload,
  onFullSync,
  onLogin,
  onLogout,
  onDismissError,
  onAfterDbRepair,
  showConfirm,
}) => {
  const [isRepairing, setIsRepairing] = useState(false);

  const pending = useLiveQuery(async (): Promise<PendingBreakdown> => {
    try {
      const ok = await ensureDbOpen();
      if (!ok) return EMPTY_BREAKDOWN;
      const [tournaments, players, matches, clubPlayers, podiumImages, savedStandings, deletions] =
        await Promise.all([
          db.tournaments.filter((t) => !t.synced).count(),
          db.players.filter((p) => !p.synced).count(),
          db.matches.filter((m) => !m.synced).count(),
          db.preRegisteredPlayers.filter((pr) => !pr.synced).count(),
          db.podiumImages.filter((pi) => !pi.synced).count(),
          db.savedStandings.filter((s) => !s.synced).count(),
          db.deletions.count(),
        ]);
      const total = tournaments + players + matches + clubPlayers + podiumImages + savedStandings + deletions;
      return { tournaments, players, matches, clubPlayers, podiumImages, savedStandings, deletions, total };
    } catch (err) {
      if (isDbRecoveryError(err)) return EMPTY_BREAKDOWN;
      throw err;
    }
  }, []) ?? EMPTY_BREAKDOWN;

  const statItems = [
    { label: 'Tournaments', value: pending.tournaments, icon: Trophy },
    { label: 'Players', value: pending.players, icon: Users },
    { label: 'Matches', value: pending.matches, icon: Swords },
    { label: 'Club Roster', value: pending.clubPlayers, icon: Database },
    { label: 'Images', value: pending.podiumImages, icon: ImageIcon },
    { label: 'Archives', value: pending.savedStandings, icon: History },
    { label: 'Deletions', value: pending.deletions, icon: Trash2 },
  ];

  const handleRetryStorage = async () => {
    setIsRepairing(true);
    try {
      const ok = await ensureDbOpen({ force: true, reopen: true });
      if (ok) {
        await onAfterDbRepair();
      }
    } finally {
      setIsRepairing(false);
    }
  };

  const handleResetCache = () => {
    showConfirm(
      'Reset Local Cache?',
      user
        ? 'এই ডিভাইসের লোকাল ক্যাশ পরিষ্কার করে আবার তৈরি করা হবে এবং ক্লাউড থেকে ডাটা নামানো হবে।'
        : 'এই ডিভাইসের লোকাল ডাটা মুছে আবার তৈরি করা হবে। লগইন করা না থাকলে আনসিঙ্ক ডাটা হারিয়ে যাবে।',
      async () => {
        setIsRepairing(true);
        try {
          const ok = await repairLocalDatabase();
          if (ok) {
            await onAfterDbRepair();
            window.location.reload();
          }
        } finally {
          setIsRepairing(false);
        }
      },
      'danger'
    );
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.25em] mb-1.5">
            <Cloud size={14} /> Cloud Sync & Backup
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight uppercase italic text-white">
            Cloud Sync Control
          </h1>
          <p className="text-xs sm:text-sm text-[#8E9299] mt-1">
            ম্যাচ এন্ট্রির সময় অটো সিঙ্ক বন্ধ রেখে নিজের সুবিধামতো ক্লাউডে ব্যাকআপ ও ডাউনলোড করুন।
          </p>
        </div>

        <div
          className={cn(
            'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest self-start sm:self-auto',
            isOnline
              ? 'bg-green-500/10 border-green-500/20 text-green-400'
              : 'bg-red-500/10 border-red-500/20 text-red-400'
          )}
        >
          {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
          {isOnline ? 'Online' : 'Offline Mode'}
        </div>
      </div>

      {/* Sync / Quota Error Banner */}
      {(syncError || quotaExceeded) && (
        <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-bold text-red-300">
                {quotaExceeded ? 'Firestore Daily Quota Reached' : 'Sync Issue Detected'}
              </p>
              <p className="text-xs text-red-200/80 leading-relaxed">
                {syncError ||
                  'Daily quota reached. Your local data is safely stored on this device.'}
              </p>
            </div>
          </div>
          {syncError && (
            <button
              onClick={onDismissError}
              className="text-[10px] font-bold uppercase tracking-wider text-red-300/70 hover:text-red-200 shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Account Status Card */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className={cn(
                'w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border font-black text-lg',
                user
                  ? 'bg-[#F27D26]/15 border-[#F27D26]/30 text-[#F27D26]'
                  : 'bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]'
              )}
            >
              {user ? (
                user.displayName?.charAt(0).toUpperCase() ||
                user.email?.charAt(0).toUpperCase() ||
                'U'
              ) : (
                <CloudOff size={22} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8E9299]">
                {user ? 'Connected Account' : 'Not Signed In'}
              </p>
              <h2 className="text-base sm:text-lg font-black text-white truncate">
                {user ? user.displayName || 'Authorized User' : 'Offline Local Profile'}
              </h2>
              <p className="text-xs text-[#8E9299] truncate">
                {user
                  ? user.email
                  : 'ক্লাউডে ব্যাকআপ রাখতে প্রথমে আপনার অ্যাকাউন্টে লগইন করুন।'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                onClick={onLogout}
                className="px-4 py-2.5 rounded-xl bg-[#2A2B2F]/60 hover:bg-red-500/15 border border-[#3A3B3F] hover:border-red-500/30 text-xs font-bold text-[#E4E3E0] hover:text-red-400 transition-all flex items-center gap-2"
              >
                <LogOut size={15} /> Sign Out
              </button>
            ) : (
              <button
                onClick={onLogin}
                className="px-5 py-2.5 rounded-xl bg-[#F27D26] hover:bg-[#d66a1a] text-white text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 shadow-lg shadow-[#F27D26]/20"
              >
                <LogIn size={15} /> Sign In / Login
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[#2A2B2F]/60 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#8E9299]">
            <Clock size={14} className="text-[#F27D26] shrink-0" />
            <span>Last Sync:</span>
            <span className="text-white font-semibold font-mono">
              {lastSynced ? format(lastSynced, 'MMM dd, yyyy • hh:mm a') : 'Never synced'}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-[#8E9299]">
            <ShieldCheck size={14} className="text-green-400 shrink-0" />
            <span>Status:</span>
            <span className="text-white font-semibold">
              {isSyncing
                ? 'Sync in progress...'
                : pending.total > 0
                  ? `${pending.total} unsynced local change${pending.total > 1 ? 's' : ''}`
                  : 'All local data synced'}
            </span>
          </div>
        </div>
      </div>

      {/* Auto-Sync Toggle Card */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Auto-Sync on Match Entry
            </h3>
            <span
              className={cn(
                'text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border',
                autoSyncEnabled
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-green-500/10 border-green-500/30 text-green-400'
              )}
            >
              {autoSyncEnabled ? 'ON' : 'OFF (Manual Mode)'}
            </span>
          </div>
          <p className="text-xs text-[#8E9299] leading-relaxed max-w-xl">
            {autoSyncEnabled
              ? 'ম্যাচ এন্ট্রি বা প্লেয়ার এডিট করলেই অটোমেটিক ক্লাউডে আপলোড শুরু হবে।'
              : 'বন্ধ আছে (Recommended): ম্যাচ এন্ট্রি বা এডিট করলে অটো সিঙ্ক হবে না। কাজ শেষে নিচের "Upload to Cloud" বাটনে ক্লিক করে একসাথে ব্যাকআপ নিন।'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={autoSyncEnabled}
          onClick={() => onToggleAutoSync(!autoSyncEnabled)}
          className={cn(
            'relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition-colors cursor-pointer self-start sm:self-center',
            autoSyncEnabled
              ? 'bg-[#F27D26] border-[#F27D26]'
              : 'bg-[#0A0A0A] border-[#3A3B3F]'
          )}
        >
          <span
            className={cn(
              'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
              autoSyncEnabled ? 'translate-x-7' : 'translate-x-1'
            )}
          />
        </button>
      </div>

      {/* Pending Changes Breakdown */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Pending Local Changes
            </h3>
            <p className="text-xs text-[#8E9299] mt-0.5">
              {pending.total > 0
                ? 'এই পরিবর্তনগুলো এখনো ক্লাউডে আপলোড করা হয়নি।'
                : 'সব ডাটা ক্লাউডের সাথে আপ-টু-ডেট আছে।'}
            </p>
          </div>
          {pending.total === 0 ? (
            <div className="flex items-center gap-1.5 text-green-400 text-xs font-bold">
              <CheckCircle2 size={16} /> Clean
            </div>
          ) : (
            <div className="px-3 py-1 rounded-lg bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] text-xs font-black font-mono">
              {pending.total} Pending
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
          {statItems.map((item) => (
            <div
              key={item.label}
              className={cn(
                'p-3 rounded-xl border bg-[#0A0A0A]/60 flex flex-col gap-1.5',
                item.value > 0 ? 'border-[#F27D26]/30' : 'border-[#2A2B2F]'
              )}
            >
              <item.icon
                size={14}
                className={item.value > 0 ? 'text-[#F27D26]' : 'text-[#8E9299]'}
              />
              <span
                className={cn(
                  'text-xl font-black font-mono leading-none',
                  item.value > 0 ? 'text-[#F27D26]' : 'text-white'
                )}
              >
                {item.value}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-[#8E9299] font-bold truncate">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Primary Manual Sync Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          disabled={!user || !isOnline || isSyncing}
          onClick={onUpload}
          className="text-left p-5 rounded-2xl bg-gradient-to-br from-[#F27D26]/20 to-[#151619] border border-[#F27D26]/40 hover:border-[#F27D26] transition-all disabled:opacity-45 disabled:cursor-not-allowed group space-y-3"
        >
          <div className="w-11 h-11 rounded-xl bg-[#F27D26] text-white flex items-center justify-center shadow-lg shadow-[#F27D26]/25 group-hover:scale-105 transition-transform">
            <Upload size={20} className={isSyncing ? 'animate-pulse' : ''} />
          </div>
          <div>
            <p className="text-sm font-black uppercase tracking-wider text-white">
              Upload to Cloud
            </p>
            <p className="text-[11px] text-[#8E9299] mt-1 leading-relaxed">
              ফোনের সব নতুন ম্যাচ, প্লেয়ার ও পরিবর্তন ক্লাউডে ব্যাকআপ করুন।
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={!user || !isOnline || isSyncing}
          onClick={onDownload}
          className="text-left p-5 rounded-2xl bg-[#151619] border border-[#2A2B2F] hover:border-[#F27D26]/40 transition-all disabled:opacity-45 disabled:cursor-not-allowed group space-y-3"
        >
          <div className="w-11 h-11 rounded-xl bg-[#2A2B2F] text-white group-hover:text-[#F27D26] flex items-center justify-center transition-colors">
            <Download size={20} />
          </div>
          <div>
            <p className="text-sm font-black uppercase tracking-wider text-white">
              Download Cloud
            </p>
            <p className="text-[11px] text-[#8E9299] mt-1 leading-relaxed">
              অন্য ডিভাইস থেকে সেভ করা সর্বশেষ ব্যাকআপ এই ফোনে নামান।
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={!user || !isOnline || isSyncing}
          onClick={onFullSync}
          className="text-left p-5 rounded-2xl bg-[#151619] border border-[#2A2B2F] hover:border-amber-500/40 transition-all disabled:opacity-45 disabled:cursor-not-allowed group space-y-3"
        >
          <div className="w-11 h-11 rounded-xl bg-[#2A2B2F] text-amber-400 flex items-center justify-center">
            <RefreshCw size={20} className={isSyncing ? 'animate-spin' : ''} />
          </div>
          <div>
            <p className="text-sm font-black uppercase tracking-wider text-white">
              Reset & Pull
            </p>
            <p className="text-[11px] text-[#8E9299] mt-1 leading-relaxed">
              ডাটা মিসিং মনে হলে ডিলিট লগ ক্লিয়ার করে নতুন করে ক্লাউড থেকে আনুন।
            </p>
          </div>
        </button>
      </div>

      {/* Local Storage Tools */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0A0A0A] border border-[#2A2B2F] flex items-center justify-center text-[#8E9299] shrink-0">
            <Database size={16} />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Local Storage Maintenance
            </h3>
            <p className="text-[11px] text-[#8E9299] mt-0.5">
              অফলাইন ডাটাবেসে কখনো কোনো সমস্যা হলে এখান থেকে রিকানেক্ট বা রিসেট করুন।
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            disabled={isRepairing}
            onClick={handleRetryStorage}
            className="px-3.5 py-2 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-50"
          >
            {isRepairing ? 'Working...' : 'Retry Storage'}
          </button>
          <button
            type="button"
            disabled={isRepairing}
            onClick={handleResetCache}
            className="px-3.5 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-50"
          >
            Reset Local Cache
          </button>
        </div>
      </div>
    </div>
  );
};
