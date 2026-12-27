/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, Component, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { 
  Trophy, 
  Users, 
  Plus, 
  Minus,
  ChevronRight, 
  ChevronLeft,
  ChevronDown,
  Menu,
  Settings, 
  Calendar, 
  LayoutGrid, 
  List,
  ArrowLeft,
  UserPlus,
  Trash2,
  Play,
  CheckCircle2,
  Clock,
  Edit2,
  Search,
  Filter,
  BarChart3,
  LogOut,
  LogIn,
  Cloud,
  CloudOff,
  UserX,
  Download,
  RefreshCw,
  Zap,
  Star,
  Printer,
  Square,
  CheckSquare,
  Medal,
  Camera,
  Eye,
  Share2,
  Swords,
  Target,
  TrendingUp,
  History,
  X,
  ExternalLink,
  CreditCard,
  Copy,
  Check,
  FileText,
  Sparkles,
  Award,
  SlidersHorizontal,
  Tag,
  Tags,
  FileSpreadsheet,
  Upload,
  Hash,
  Cake,
  AlertTriangle,
  Smartphone,
  Radio,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toBlob } from 'html-to-image';
import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import Cropper, { type Area } from 'react-easy-crop';
import {
  db,
  ensureDbOpen,
  withDbRetry,
  isDbRecoveryError,
  subscribeDbError,
  repairLocalDatabase,
  type Tournament,
  type Player,
  type Match,
  type PodiumImage,
  type SavedStanding,
  type StandingPlayer
} from './db';
import { tournamentService } from './services/tournamentService';
import { cn } from './lib/utils';
import { auth, db as firestore, googleProvider, handleFirestoreError, OperationType } from './firebase';
import firebaseConfig from '../firebase-applet-config.json';
import { getDocFromServer, doc, setDoc, getDoc, collection, query, where, getDocs, writeBatch, deleteDoc } from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AuthModal } from './AuthModal';
import { CloudSyncView } from './components/CloudSyncView';
import { AppUpdateView } from './components/AppUpdateView';
import { StandingsView } from './components/StandingsView';
import { OperationsView } from './components/OperationsView';
import { LiveScorerModal } from './components/LiveScorerModal';
import { CommandPalette } from './components/CommandPalette';
import { SavedStandingsArchiveView } from './components/SavedStandingsArchiveView';
import { archiveTournamentToDb, sanitizeSavedStandingForFirestore } from './lib/archiveBuilder';
import { PartnershipSynergySection, computePartnerships, loadPartnershipRankingMode } from './components/PartnershipSynergySection';
import {
  triggerBlobDownload,
  type PodiumPosterAward,
  type PodiumPosterDoublesSection,
} from './lib/standingsExport';
import {
  PODIUM_TEMPLATES,
  loadSavedPodiumTemplate,
  renderPodiumTemplatePosterBlob,
  savePodiumTemplate,
  type PodiumTemplateId,
} from './lib/podiumTemplates';
import { ALLOW_APP_RELOAD_KEY, AUTO_SYNC_STORAGE_KEY } from './appConfig';

// --- Age Calculation Helper ---
export const calculatePlayerAge = (dobString?: string): { age: number; formatted: string; birthDateFormatted: string } | null => {
  if (!dobString || !dobString.trim()) return null;
  const birthDate = new Date(dobString);
  if (isNaN(birthDate.getTime())) return null;
  
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  if (age < 0 || age > 150) return null;

  const birthDateFormatted = birthDate.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });

  return {
    age,
    formatted: `${age} yrs`,
    birthDateFormatted
  };
};

// --- Error Boundary ---

const ErrorBoundary: any = class extends Component<any, any> {
  constructor(props: any) {
    super(props);
    (this as any).state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("Uncaught error:", error, errorInfo);
  }

  render() {
    if ((this as any).state.hasError) {
      const rawErr = (this as any).state.error;
      const isStorageError = isDbRecoveryError(rawErr);
      let errorMessage = "Something went wrong.";
      if (isStorageError) {
        errorMessage = "Local browser storage (IndexedDB) encountered an internal error. Reload the app, or reset local cache to rebuild storage.";
      } else {
        try {
          const parsed = JSON.parse(rawErr.message);
          if (parsed.error) errorMessage = `Firestore Error: ${parsed.error} during ${parsed.operationType}`;
        } catch (e) {
          errorMessage = rawErr?.message || String(rawErr);
        }
      }

      return (
        <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-8 text-center space-y-4 border-red-500/50">
            <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto text-red-500">
              <UserX size={32} />
            </div>
            <h2 className="text-xl font-bold">{isStorageError ? 'Local Storage Error' : 'Application Error'}</h2>
            <p className="text-[#8E9299] text-sm">{errorMessage}</p>
            <Button onClick={() => window.location.reload()} className="w-full">RELOAD APPLICATION</Button>
            {isStorageError && (
              <Button
                variant="secondary"
                onClick={async () => {
                  await repairLocalDatabase();
                  window.location.reload();
                }}
                className="w-full"
              >
                RESET LOCAL CACHE & RELOAD
              </Button>
            )}
          </Card>
        </div>
      );
    }

    return (this as any).props.children;
  }
}

// --- Components ---

const ConfirmModal = ({ 
  isOpen, 
  title, 
  message, 
  onConfirm, 
  onCancel,
  confirmText = "CONFIRM",
  cancelText = "CANCEL",
  variant = 'primary'
}: { 
  isOpen: boolean; 
  title: string; 
  message: string; 
  onConfirm: () => void; 
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
  variant?: 'primary' | 'danger';
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm no-print">
      <motion.div 
        initial={{ opacity: 0, y: 100 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 100 }}
        className="bg-[#151619] border border-[#2A2B2F] rounded-t-3xl sm:rounded-2xl max-w-sm w-full p-6 sm:p-8 shadow-2xl"
      >
        <h3 className="text-xl font-bold mb-2">{title}</h3>
        <p className="text-[#8E9299] text-sm mb-6">{message}</p>
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onCancel}>{cancelText}</Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} className="flex-1" onClick={onConfirm}>{confirmText}</Button>
        </div>
      </motion.div>
    </div>
  );
};

const Card = ({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void; key?: any }) => (
  <div 
    onClick={onClick}
    className={cn(
      "bg-[#151619] border border-[#2A2B2F] rounded-xl overflow-hidden transition-all duration-300 hover:shadow-2xl hover:shadow-black/40", 
      className
    )}
  >
    {children}
  </div>
);

const Button = ({ 
  children, 
  onClick, 
  variant = 'primary', 
  className,
  disabled,
  title
}: { 
  children: React.ReactNode; 
  onClick?: () => void; 
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  className?: string;
  disabled?: boolean;
  title?: string;
}) => {
  const variants = {
    primary: "bg-[#F27D26] text-white hover:bg-[#d66a1a] shadow-lg shadow-[#F27D26]/20",
    secondary: "bg-[#2A2B2F] text-white hover:bg-[#3A3B3F] border border-[#3A3B3F]",
    danger: "bg-red-600/10 text-red-500 border border-red-500/20 hover:bg-red-600 hover:text-white",
    ghost: "bg-transparent text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
  };

  return (
    <button 
      onClick={onClick} 
      disabled={disabled}
      title={title}
      className={cn(
        "px-5 py-2.5 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95",
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
};

const SearchableSelect = ({ 
  options, 
  value, 
  onChange, 
  placeholder, 
  label,
  className,
  isInline,
  isLabelLeft,
  isCompact
}: { 
  options: { value: string; label: string }[]; 
  value: string; 
  onChange: (val: string) => void; 
  placeholder: string;
  label: string;
  className?: string;
  isInline?: boolean;
  isLabelLeft?: boolean;
  isCompact?: boolean;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const filteredOptions = options.filter(opt => 
    opt.label.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const selectedOption = options.find(opt => opt.value === value);

  return (
    <div className={cn(isCompact ? "flex flex-col gap-1 relative" : isLabelLeft ? "flex flex-row items-center gap-3" : "flex flex-col gap-1.5 relative", className)} ref={containerRef}>
      <label className={cn(
        isCompact 
          ? "text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1 font-bold whitespace-nowrap"
          : "text-[10px] sm:text-[9px] uppercase tracking-widest text-[#8E9299] font-mono font-bold whitespace-nowrap",
        !isCompact && isLabelLeft ? "w-16 text-right" : ""
      )}>
        {label}
      </label>
      <div className="relative flex-1">
        <div 
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            "bg-[#0A0A0A] border border-[#2A2B2F] cursor-pointer flex items-center justify-between hover:border-[#F27D26] transition-colors shadow-inner",
            isCompact 
              ? "rounded-md px-2 py-1 select-none h-[28px] text-[10px] min-w-[120px]"
              : "rounded-lg px-4 py-3 sm:py-2 text-sm sm:text-xs min-w-[140px]"
          )}
        >
          <span className={cn(value === 'all' ? "text-[#8E9299]" : "text-white font-medium truncate pr-1")}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronDown size={isCompact ? 12 : 16} className={cn("text-[#8E9299] transition-transform duration-300 shrink-0", isOpen ? "rotate-180 text-[#F27D26]" : "")} />
        </div>

        <AnimatePresence>
          {isOpen && (
            <motion.div 
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              className={cn(
                "bg-[#151619] border border-[#2A2B2F] rounded-lg shadow-2xl z-[100] overflow-hidden",
                isInline 
                  ? "relative mt-2" 
                  : isCompact 
                    ? "absolute top-full right-0 mt-1 w-56 text-xs" 
                    : "absolute top-full left-0 right-0 mt-2"
              )}
            >
            <div className="p-3 border-b border-[#2A2B2F] bg-[#0A0A0A]/50">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                <input 
                  autoFocus
                  type="text" 
                  placeholder="Search players..." 
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-md pl-9 pr-3 py-2.5 text-sm sm:text-[10px] focus:outline-none focus:border-[#F27D26] placeholder:text-[#8E9299]/50"
                  onClick={e => e.stopPropagation()}
                />
              </div>
            </div>
            <div className="max-h-[250px] sm:max-h-[200px] overflow-y-auto custom-scrollbar">
              <div 
                onClick={() => { onChange('all'); setIsOpen(false); setSearchTerm(''); }}
                className={cn(
                  "px-4 py-3 sm:px-3 sm:py-2 text-sm sm:text-[10px] cursor-pointer hover:bg-[#2A2B2F] transition-colors flex items-center justify-between",
                  value === 'all' ? "text-[#F27D26] bg-[#F27D26]/5" : "text-[#8E9299]"
                )}
              >
                <span>All Players</span>
                {value === 'all' && <CheckCircle2 size={12} />}
              </div>
              {filteredOptions.length > 0 ? (
                filteredOptions.map(opt => (
                  <div 
                    key={opt.value}
                    onClick={() => { onChange(opt.value); setIsOpen(false); setSearchTerm(''); }}
                    className={cn(
                      "px-4 py-3 sm:px-3 sm:py-2 text-sm sm:text-[10px] cursor-pointer hover:bg-[#2A2B2F] transition-colors flex items-center justify-between",
                      value === opt.value ? "text-[#F27D26] bg-[#F27D26]/5" : "text-white"
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {value === opt.value && <CheckCircle2 size={12} />}
                  </div>
                ))
              ) : (
                <div className="px-4 py-8 text-sm sm:text-[10px] text-[#8E9299] text-center italic">
                  No players found
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
};

const Input = ({ 
  label, 
  value, 
  onChange, 
  placeholder, 
  type = 'text',
  onKeyDown
}: { 
  label: string; 
  value: string; 
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  type?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) => (
  <div className="space-y-1">
    <label className="text-[10px] uppercase tracking-wider text-[#8E9299] font-mono">{label}</label>
    <input 
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-3 py-2 text-white focus:outline-none focus:border-[#F27D26] transition-colors"
    />
  </div>
);

const Select = ({ 
  label, 
  value, 
  onChange, 
  options 
}: { 
  label: string; 
  value: string; 
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  options: { label: string; value: string }[];
}) => (
  <div className="space-y-1">
    <label className="text-[10px] uppercase tracking-wider text-[#8E9299] font-mono">{label}</label>
    <select 
      value={value}
      onChange={onChange}
      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-3 py-2 text-white focus:outline-none focus:border-[#F27D26] transition-colors appearance-none"
    >
      {options.map(opt => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  </div>
);

// --- Main App ---

export default function AppWrapper() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

function App() {
  const [view, setView] = useState<'list' | 'create' | 'detail' | 'players' | 'insights' | 'archive' | 'scorecard' | 'sync' | 'updates'>(() => (localStorage.getItem('app_view') as any) || 'list');
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const id = localStorage.getItem('selected_tournament_id');
    return id ? parseInt(id) : null;
  });
  const [user, setUser] = useState<User | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(AUTO_SYNC_STORAGE_KEY) === 'true';
    }
    return false;
  });
  const [dbError, setDbError] = useState<Error | null>(null);
  const [isRepairingDb, setIsRepairingDb] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sidebar_expanded');
      return saved !== null ? JSON.parse(saved) : true;
    }
    return true;
  });
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const [expandedGroups, setExpandedGroups] = useState<{ [key: string]: boolean }>({
    tournaments: true,
    club: true,
    system: true
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    localStorage.setItem(AUTO_SYNC_STORAGE_KEY, String(autoSyncEnabled));
  }, [autoSyncEnabled]);

  useEffect(() => {
    localStorage.setItem('sidebar_expanded', JSON.stringify(isSidebarExpanded));
  }, [isSidebarExpanded]);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) {
        setIsMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? window.navigator.onLine : true);
  const [reloadProtectedToast, setReloadProtectedToast] = useState<string | null>(null);

  // Anti-accidental reload protection (Offline & Active tournament security)
  useEffect(() => {
    // 1. Prevent accidental window/tab reload or close
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      try {
        if (sessionStorage.getItem(ALLOW_APP_RELOAD_KEY) === '1') {
          sessionStorage.removeItem(ALLOW_APP_RELOAD_KEY);
          return;
        }
      } catch {
        // ignore storage errors
      }
      // In offline mode or active app state, ask user confirmation before leaving/reloading
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    // 2. Intercept keyboard reload shortcuts (F5, Ctrl+R, Cmd+R)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F5' ||
        ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))
      ) {
        e.preventDefault();
        setReloadProtectedToast('অফলাইন সুরক্ষা: পেজ রিলোড প্রতিরোধ করা হয়েছে যাতে টুর্নামেন্ট ডেটা ও টাচ অক্ষত থাকে।');
        setTimeout(() => setReloadProtectedToast(null), 3500);
      }
    };

    // 3. Prevent accidental back-swipe from exiting or reloading page
    if (typeof window !== 'undefined' && window.history) {
      window.history.pushState(null, '', window.location.href);
      const handlePopState = () => {
        window.history.pushState(null, '', window.location.href);
        // If not on 'list' view, smoothly go back to 'list'
        setView(currentView => {
          if (currentView !== 'list') {
            setSelectedId(null);
            return 'list';
          }
          return currentView;
        });
      };
      window.addEventListener('popstate', handlePopState);
      window.addEventListener('beforeunload', handleBeforeUnload);
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        window.removeEventListener('popstate', handlePopState);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    return subscribeDbError(setDbError);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void ensureDbOpen({ force: true });
    };
    const handleOffline = () => setIsOnline(false);
    const handleVisibilityOrResume = () => {
      if (typeof window !== 'undefined') {
        setIsOnline(window.navigator.onLine);
        if (document.visibilityState === 'visible') {
          void ensureDbOpen();
        }
      }
    };
    const handlePageshow = (e: PageTransitionEvent) => {
      if (typeof window !== 'undefined') {
        setIsOnline(window.navigator.onLine);
        if (e.persisted || !db.isOpen()) {
          void ensureDbOpen();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityOrResume);
    window.addEventListener('pageshow', handlePageshow);
    window.addEventListener('focus', handleVisibilityOrResume);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityOrResume);
      window.removeEventListener('pageshow', handlePageshow);
      window.removeEventListener('focus', handleVisibilityOrResume);
    };
  }, []);

  const [showFullSyncConfirm, setShowFullSyncConfirm] = useState(false);
  const [lastSynced, setLastSynced] = useState<number | null>(() => {
    const saved = localStorage.getItem('last_synced');
    return saved ? parseInt(saved) : null;
  });
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSyncFromCloudRef = useRef<number>(0);
  const lastSyncAttemptRef = useRef<number>(0);
  
  const syncFromCloud = async (u: User, isManual = true) => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncError(null);

    const fetchCollection = async (collName: string) => {
      let attempts = 0;
      const maxAttempts = 3;
      while (attempts < maxAttempts) {
        try {
          const snap = await getDocs(collection(firestore, 'users', u.uid, collName));
          return snap;
        } catch (err: any) {
          attempts++;
          console.warn(`Attempt ${attempts} failed for ${collName}:`, err);
          if (attempts >= maxAttempts) throw err;
          await new Promise(r => setTimeout(r, 1000 * attempts)); // Exponential backoff-ish
        }
      }
      throw new Error(`Failed to fetch ${collName} after ${maxAttempts} attempts`);
    };

    try {
      // 1. Fetch all collections with individual retries
      const [tSnap, pSnap, mSnap, prSnap, piSnap, ssSnap] = await Promise.all([
        fetchCollection('tournaments'),
        fetchCollection('players'),
        fetchCollection('matches'),
        fetchCollection('preRegisteredPlayers'),
        fetchCollection('podiumImages'),
        fetchCollection('savedStandings')
      ]);

      const parseNumericId = (rawId: string): number | null => {
        if (!/^\d+$/.test(rawId)) return null;
        const parsed = Number(rawId);
        return Number.isSafeInteger(parsed) ? parsed : null;
      };

      const cloudTournaments = tSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        return id === null ? null : { ...data, id, synced: true } as Tournament;
      }).filter((t): t is Tournament => t !== null);

      const cloudPlayers = pSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        return id === null ? null : { ...data, id, synced: true } as Player;
      }).filter((p): p is Player => p !== null);

      const cloudMatches = mSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        return id === null ? null : { ...data, id, synced: true } as Match;
      }).filter((m): m is Match => m !== null);

      const cloudPreRegistered = prSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        if (id === null) return null;
        const normalizedTags = Array.isArray(data.tags)
          ? data.tags.map((t: any) => String(t)).filter(Boolean)
          : (data.group ? [String(data.group)] : []);
        return {
          ...data,
          id,
          playerId: data.playerId != null ? String(data.playerId) : undefined,
          tags: normalizedTags,
          synced: true
        } as any;
      }).filter((pr): pr is any => pr !== null);

      const cloudPodiumImages = piSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        return id === null ? null : { ...data, id, synced: true } as PodiumImage;
      }).filter((pi): pi is PodiumImage => pi !== null);

      const cloudSavedStandings = ssSnap.docs.map(d => {
        const data = d.data();
        const id = parseNumericId(d.id);
        return id === null ? null : { ...data, id, synced: true } as SavedStanding;
      }).filter((s): s is SavedStanding => s !== null);

      console.log(`Pulled from cloud: ${cloudTournaments.length} tournaments, ${cloudPlayers.length} players, ${cloudMatches.length} matches, ${cloudPreRegistered.length} club players, ${cloudPodiumImages.length} images, ${cloudSavedStandings.length} archives`);

      // 2 & 3. Filter local pending deletions and apply cloud state to Dexie with automatic reopen/retry
      await withDbRetry(async () => {
        const allDeletions = await db.deletions.toArray();
        const deletedMap = allDeletions.reduce((acc, del) => {
          if (!acc[del.collection]) acc[del.collection] = new Set();
          acc[del.collection].add(del.targetId);
          return acc;
        }, {} as Record<string, Set<number>>);

        const filteredTournaments = cloudTournaments.filter(t => !deletedMap['tournaments']?.has(t.id!));
        const filteredPlayers = cloudPlayers.filter(p => !deletedMap['players']?.has(p.id!));
        const filteredMatches = cloudMatches.filter(m => !deletedMap['matches']?.has(m.id!));
        const filteredPreRegistered = cloudPreRegistered.filter(pr => !deletedMap['preRegisteredPlayers']?.has(pr.id!));
        const filteredPodiumImages = cloudPodiumImages.filter(pi => !deletedMap['podiumImages']?.has(pi.id!));
        const filteredSavedStandings = cloudSavedStandings.filter(s => !deletedMap['savedStandings']?.has(s.id!));

        await db.transaction('rw', [db.tournaments, db.players, db.matches, db.preRegisteredPlayers, db.podiumImages, db.savedStandings], async () => {
          // Upsert cloud data
          if (filteredTournaments.length > 0) await db.tournaments.bulkPut(filteredTournaments);
          if (filteredPlayers.length > 0) await db.players.bulkPut(filteredPlayers);
          if (filteredMatches.length > 0) await db.matches.bulkPut(filteredMatches);
          if (filteredPreRegistered.length > 0) await db.preRegisteredPlayers.bulkPut(filteredPreRegistered);
          if (filteredPodiumImages.length > 0) await db.podiumImages.bulkPut(filteredPodiumImages);
          if (filteredSavedStandings.length > 0) await db.savedStandings.bulkPut(filteredSavedStandings);
          
          // Handle remote deletions (items in local synced:true but not in cloud)
          // This ensures local DB matches cloud state for everything marked 'synced'
          const cloudTIds = new Set(cloudTournaments.map(t => t.id));
          const localSyncedT = await db.tournaments.filter(t => !!t.synced).toArray();
          for (const t of localSyncedT) {
            if (!cloudTIds.has(t.id)) await db.tournaments.delete(t.id!);
          }

          const cloudPIds = new Set(cloudPlayers.map(p => p.id));
          const localSyncedP = await db.players.filter(p => !!p.synced).toArray();
          for (const p of localSyncedP) {
            if (!cloudPIds.has(p.id)) await db.players.delete(p.id!);
          }

          const cloudMIds = new Set(cloudMatches.map(m => m.id));
          const localSyncedM = await db.matches.filter(m => !!m.synced).toArray();
          for (const m of localSyncedM) {
            if (!cloudMIds.has(m.id)) await db.matches.delete(m.id!);
          }

          const cloudPRIds = new Set(cloudPreRegistered.map(pr => pr.id));
          const localSyncedPR = await db.preRegisteredPlayers.filter(pr => !!pr.synced).toArray();
          for (const pr of localSyncedPR) {
            if (!cloudPRIds.has(pr.id)) await db.preRegisteredPlayers.delete(pr.id!);
          }

          const cloudPIIds = new Set(cloudPodiumImages.map(pi => pi.id));
          const localSyncedPI = await db.podiumImages.filter(pi => !!pi.synced).toArray();
          for (const pi of localSyncedPI) {
            if (!cloudPIIds.has(pi.id)) await db.podiumImages.delete(pi.id!);
          }

          const cloudSSIds = new Set(cloudSavedStandings.map(s => s.id));
          const localSyncedSS = await db.savedStandings.filter(s => !!s.synced).toArray();
          for (const s of localSyncedSS) {
            if (!cloudSSIds.has(s.id)) await db.savedStandings.delete(s.id!);
          }
        });
      });
      
      const now = Date.now();
      setLastSynced(now);
      localStorage.setItem('last_synced', now.toString());
      lastSyncFromCloudRef.current = now;
      setQuotaExceeded(false);
      
      if (isManual) {
        alert('Cloud Download Successful! Your data has been updated with cloud backups.');
      }
    } catch (error: any) {
      const isQuotaError = error?.message?.includes('resource-exhausted') || 
                          error?.message?.includes('Quota exceeded') ||
                          error?.code === 'resource-exhausted';
      const isLocalDbError = isDbRecoveryError(error);

      if (isQuotaError) {
        setQuotaExceeded(true);
        setSyncError("Firestore daily quota reached. Resets at midnight Pacific Time (UTC-8). Local data is safe.");
        if (isManual) alert("Cloud Quota Exceeded! Local data is safe, but cannot pull updates from cloud right now. This usually resets daily.");
      } else if (isLocalDbError) {
        console.warn('Local IndexedDB error during cloud sync:', error?.name, error?.message);
        setDbError(error instanceof Error ? error : new Error(String(error)));
        setSyncError("Local browser storage encountered an internal error while saving cloud data. Please reload or use Reset Local Cache.");
        if (isManual) {
          alert('Local storage error while saving cloud data. Use the "Reset Local Cache" banner at the top to repair storage and re-download from the cloud.');
        }
      } else {
        console.error('Final sync from cloud error:', error);
        setSyncError("Cloud download failed. Error: " + (error?.message || "Unknown error"));
        if (isManual) {
          alert('Cloud Download Failed! Please check your internet connection and try again.');
        }
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const syncToCloud = async (isManual = false) => {
    // Do not auto-start cloud sync on match/player entry unless user enables Auto-Sync
    if (!isManual && !autoSyncEnabled) {
      return;
    }

    if (!navigator.onLine) {
      if (isManual) {
        alert("You are offline. Please check your internet connection and try again.");
      }
      return;
    }

    if (!user) {
      if (isManual) {
        alert("You are not logged in with Google. Please click the Google login button in the top right to log in first and then sync your data to the cloud.");
      }
      return;
    }
    
    // If quota exceeded, don't sync unless manual retry
    if (quotaExceeded && !isManual) return;
    
    if (isManual) {
      const now = Date.now();
      if (now - lastSyncAttemptRef.current < 2000) return; // Prevent extreme manual sync spam (2s)
      lastSyncAttemptRef.current = now;
    }

    if (isSyncing) return;
    setIsSyncing(true);
    setSyncError(null);
    
    try {
      // 1. Get all unsynced or updated data.
      // If isManual is true, we force-upload ALL local records to make sure the logged-in user's
      // Firestore database is completely up to date (this handles switched accounts or cleared cloud databases).
      const {
        tournamentsToSync,
        playersToSync,
        matchesToSync,
        preRegisteredToSync,
        podiumImagesToSync,
        savedStandingsToSync,
        allDeletions
      } = await withDbRetry(async () => ({
        tournamentsToSync: isManual
          ? await db.tournaments.toArray()
          : await db.tournaments.filter(t => !t.synced).toArray(),
        playersToSync: isManual
          ? await db.players.toArray()
          : await db.players.filter(p => !p.synced).toArray(),
        matchesToSync: isManual
          ? await db.matches.toArray()
          : await db.matches.filter(m => !m.synced).toArray(),
        preRegisteredToSync: isManual
          ? await db.preRegisteredPlayers.toArray()
          : await db.preRegisteredPlayers.filter(pr => !pr.synced).toArray(),
        podiumImagesToSync: isManual
          ? await db.podiumImages.toArray()
          : await db.podiumImages.filter(pi => !pi.synced).toArray(),
        savedStandingsToSync: isManual
          ? await db.savedStandings.toArray()
          : await db.savedStandings.filter(s => !s.synced).toArray(),
        allDeletions: await db.deletions.toArray()
      }));

      if (tournamentsToSync.length === 0 && playersToSync.length === 0 && matchesToSync.length === 0 && preRegisteredToSync.length === 0 && podiumImagesToSync.length === 0 && savedStandingsToSync.length === 0 && allDeletions.length === 0) {
        const now = Date.now();
        setIsSyncing(false);
        setLastSynced(now);
        localStorage.setItem('last_synced', now.toString());
        if (isManual) {
          alert('Local database is empty. There is no tournament data to backup.');
        }
        return;
      }

      // 2. Prepare operations
      const operations: { type: 'set' | 'delete', doc: any, data?: any, dexieId: number, collection: string }[] = [];

      // Sync Deletions
      for (const del of allDeletions) {
        operations.push({
          type: 'delete',
          doc: doc(firestore, 'users', user.uid, del.collection, del.targetId.toString()),
          dexieId: del.id!,
          collection: 'deletions'
        });
      }

      const syncTime = Date.now();

      const cleanDataForFirestore = (obj: any): any => {
        if (obj === null || obj === undefined) return null;
        if (Array.isArray(obj)) {
          return obj.map(cleanDataForFirestore);
        }
        if (typeof obj === 'object' && !(obj instanceof Date)) {
          const cleaned: any = {};
          for (const key of Object.keys(obj)) {
            const val = obj[key];
            if (val !== undefined) {
              cleaned[key] = cleanDataForFirestore(val);
            }
          }
          return cleaned;
        }
        return obj;
      };

      // Sync Tournaments
      for (const t of tournamentsToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'tournaments', t.id!.toString()),
          dexieId: t.id!,
          collection: 'tournaments',
          data: cleanDataForFirestore({ 
            ...t, 
            uid: user.uid,
            lastUpdated: t.lastUpdated || syncTime,
            synced: true
          })
        });
      }

      // Sync Players
      for (const p of playersToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'players', p.id!.toString()),
          dexieId: p.id!,
          collection: 'players',
          data: cleanDataForFirestore({ 
            ...p, 
            uid: user.uid,
            lastUpdated: p.lastUpdated || syncTime,
            synced: true
          })
        });
      }

      // Sync Matches
      for (const m of matchesToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'matches', m.id!.toString()),
          dexieId: m.id!,
          collection: 'matches',
          data: cleanDataForFirestore({ 
            ...m, 
            uid: user.uid,
            lastUpdated: m.lastUpdated || syncTime,
            synced: true
          })
        });
      }

      // Sync Pre-registered Players
      for (const pr of preRegisteredToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'preRegisteredPlayers', pr.id!.toString()),
          dexieId: pr.id!,
          collection: 'preRegisteredPlayers',
          data: cleanDataForFirestore({ 
            ...pr, 
            uid: user.uid,
            lastUpdated: pr.lastUpdated || syncTime,
            synced: true
          })
        });
      }

      // Sync Podium Images
      for (const pi of podiumImagesToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'podiumImages', pi.id!.toString()),
          dexieId: pi.id!,
          collection: 'podiumImages',
          data: cleanDataForFirestore({ 
            ...pi, 
            uid: user.uid,
            lastUpdated: pi.lastUpdated || syncTime,
            synced: true
          })
        });
      }

      // Sync Saved Standings Archives
      for (const ss of savedStandingsToSync) {
        operations.push({
          type: 'set',
          doc: doc(firestore, 'users', user.uid, 'savedStandings', ss.id!.toString()),
          dexieId: ss.id!,
          collection: 'savedStandings',
          data: cleanDataForFirestore(sanitizeSavedStandingForFirestore(ss, user.uid, syncTime))
        });
      }

      // 3. Process operations in chunks
      const CHUNK_SIZE = 100; // Smaller chunks for better reliability
      let failedCount = 0;
      let lastErrorMessage = "";

      for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
        const chunk = operations.slice(i, i + CHUNK_SIZE);
        
        try {
          const batch = writeBatch(firestore);
          chunk.forEach(op => {
            if (op.type === 'set') {
              batch.set(op.doc, op.data, { merge: true });
            } else {
              batch.delete(op.doc);
            }
          });
          await batch.commit();

          // After batch success, update local DB
          await withDbRetry(() =>
            db.transaction('rw', [db.tournaments, db.players, db.matches, db.preRegisteredPlayers, db.podiumImages, db.savedStandings, db.deletions], async () => {
              for (const op of chunk) {
                if (op.type === 'set') {
                  await (db as any)[op.collection].update(op.dexieId, { synced: true });
                } else if (op.collection === 'deletions') {
                  await db.deletions.delete(op.dexieId);
                }
              }
            })
          );
        } catch (chunkError: any) {
          console.error('Batch error, falling back to individual updates:', chunkError);
          // If batch fails, try individual operations to pinpoint and skip the problematic one
          for (const op of chunk) {
            try {
              if (op.type === 'set') {
                await setDoc(op.doc, op.data, { merge: true });
                await withDbRetry(() => (db as any)[op.collection].update(op.dexieId, { synced: true }));
              } else {
                await deleteDoc(op.doc);
                if (op.collection === 'deletions') {
                  await withDbRetry(() => db.deletions.delete(op.dexieId));
                }
              }
            } catch (indError: any) {
              console.error(`Failed to sync individual document ${op.collection}/${op.dexieId}:`, indError);
              failedCount++;
              lastErrorMessage = indError.message || String(indError);
              // Check for quota error in individual attempt
              if (indError.message?.includes('resource-exhausted') || indError.message?.includes('Quota exceeded')) {
                throw indError; // Re-throw to stop sync and show error
              }
            }
          }
        }
      }

      if (failedCount > 0) {
        throw new Error(`Upload completed with ${failedCount} errors. Last error: ${lastErrorMessage}`);
      }

      const syncedAt = Date.now();
      setLastSynced(syncedAt);
      localStorage.setItem('last_synced', syncedAt.toString());
      setQuotaExceeded(false);
      
      if (isManual) {
        alert('Cloud Upload Successful! All your local data is now backed up.');
      }
    } catch (error: any) {
      console.error('Final sync outer error:', error);
      const isQuotaError = error.message?.includes('resource-exhausted') || 
                          error.message?.includes('Quota exceeded') ||
                          error.code === 'resource-exhausted';
      
      if (isQuotaError) {
        setQuotaExceeded(true);
        setSyncError("Firestore daily write quota exceeded. This usually resets at midnight Pacific Time (UTC-8). Your data is safely stored on this device.");
        if (isManual) alert("Cloud Quota Exceeded! Your data is safe locally, but cannot be uploaded to cloud right now.");
      } else {
        setSyncError("Cloud upload failed. Error: " + (error.message || "Unknown error"));
        if (isManual) alert("Cloud Sync Failed! Please check your internet and try again. Error: " + (error.message || "Unknown error"));
      }
    } finally {
      setIsSyncing(false);
    }
  };

  // Modal State
  const [modal, setModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    variant: 'primary' | 'danger';
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
    variant: 'primary'
  });

  const showConfirm = (title: string, message: string, onConfirm: () => void, variant: 'primary' | 'danger' = 'primary') => {
    setModal({ isOpen: true, title, message, onConfirm, variant });
  };

  const tournaments = useLiveQuery(async () => {
    try {
      const ok = await ensureDbOpen();
      if (!ok) return [];
      const allT = await tournamentService.getTournaments();
      if (!allT) return [];
      
      const allM = await db.matches.toArray();
      return allT.map(t => {
        const tMatches = allM.filter(m => m.tournamentId === t.id);
        const completed = tMatches.filter(m => m.status === 'completed').length;
        return {
          ...t,
          matchCount: tMatches.length,
          completedMatches: completed,
          progressPercent: tMatches.length > 0 ? Math.round((completed / tMatches.length) * 100) : 0
        };
      });
    } catch (err) {
      if (isDbRecoveryError(err)) {
        setDbError(err instanceof Error ? err : new Error(String(err)));
        return [];
      }
      throw err;
    }
  });
  const preRegisteredPlayers = useLiveQuery(async () => {
    try {
      const ok = await ensureDbOpen();
      if (!ok) return [];
      return await tournamentService.getPreRegisteredPlayers();
    } catch (err) {
      if (isDbRecoveryError(err)) {
        setDbError(err instanceof Error ? err : new Error(String(err)));
        return [];
      }
      throw err;
    }
  });
  const pendingSyncCount = useLiveQuery(async () => {
    try {
      const ok = await ensureDbOpen();
      if (!ok) return 0;
      const counts = await Promise.all([
        db.tournaments.filter(t => !t.synced).count(),
        db.players.filter(p => !p.synced).count(),
        db.matches.filter(m => !m.synced).count(),
        db.preRegisteredPlayers.filter(pr => !pr.synced).count(),
        db.podiumImages.filter(pi => !pi.synced).count(),
        db.savedStandings.filter(s => !s.synced).count(),
        db.deletions.count(),
      ]);
      return counts.reduce((sum, c) => sum + c, 0);
    } catch (err) {
      if (isDbRecoveryError(err)) return 0;
      throw err;
    }
  }, []) ?? 0;

  useEffect(() => {
    let isMounted = true;
    async function testConnection() {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        await getDocFromServer(doc(firestore, 'test', 'connection'));
      } catch (error) {
        if (!isMounted) return;
        if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('unavailable'))) {
          console.warn("[Firestore] Operating in offline mode or awaiting network connection.");
        }
      }
    }
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      const timer = setTimeout(() => {
        testConnection().catch(() => {});
      }, 500);
      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    }
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('app_view', view);
    if (selectedId) localStorage.setItem('selected_tournament_id', selectedId.toString());
    else localStorage.removeItem('selected_tournament_id');
  }, [view, selectedId]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setIsAuthReady(true);
      if (u && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const count = await withDbRetry(() => db.tournaments.count());
          if (count === 0) {
            console.log("Local DB empty, initiating automatic cloud download...");
            syncFromCloud(u, false);
          }
        } catch (err) {
          console.warn("DB count check on auth change failed:", err);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = () => {
    setIsAuthModalOpen(true);
  };

  const handleLogout = async () => {
    await signOut(auth);
    setUser(null);
    localStorage.removeItem('last_synced');
    setLastSynced(0);
  };

  const handleCreate = async (data: any) => {
    const id = await tournamentService.createTournament(data);
    setSelectedId(id as number);
    setView('detail');
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white font-sans selection:bg-[#F27D26]/30">
      {/* Syncing Overlay */}
      {isSyncing && (
        <div className="fixed bottom-4 right-4 z-[100] bg-[#151619] border border-[#F27D26]/30 px-4 py-3 rounded-lg shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300 pointer-events-none select-none">
          <div className="w-5 h-5 border-2 border-[#F27D26] border-t-transparent rounded-full animate-spin" />
          <div>
            <p className="text-xs font-bold text-[#F27D26] uppercase tracking-wider">Cloud Syncing</p>
            <p className="text-[10px] text-[#8E9299]">Updating your tournament data...</p>
          </div>
        </div>
      )}

      {/* Reload Protection Toast */}
      {reloadProtectedToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] bg-[#151619] border border-[#F27D26] px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-none max-w-md w-[90%] sm:w-auto">
          <div className="w-2 h-2 rounded-full bg-[#F27D26] animate-ping" />
          <p className="text-xs font-semibold text-white">{reloadProtectedToast}</p>
        </div>
      )}
      {quotaExceeded && (
        <div className="bg-red-500/10 border-b border-red-500/20 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3 text-red-500 text-xs font-medium">
            <CloudOff size={16} />
            <div>
              <p className="font-bold">Firestore Quota Exceeded</p>
              <p className="text-[10px] opacity-80">Daily write limits reached. Quotas typically reset at midnight Pacific Time (UTC-8). Your changes are saved locally.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => {
                setQuotaExceeded(false);
                syncToCloud(true);
              }}
              className="text-[10px] bg-red-500 text-white px-3 py-1.5 rounded hover:bg-red-600 transition-colors font-bold uppercase tracking-wider"
            >
              Retry Sync
            </button>
            <button 
              onClick={() => syncFromCloud(user!)}
              className="text-[10px] bg-white/10 text-white px-3 py-1.5 rounded hover:bg-white/20 transition-colors font-bold uppercase tracking-wider"
            >
              Pull from Cloud
            </button>
          </div>
        </div>
      )}

      {dbError && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-amber-400 text-xs font-medium">
            <AlertTriangle size={16} className="shrink-0" />
            <div>
              <p className="font-bold">Local Storage Needs Attention</p>
              <p className="text-[10px] opacity-85">Your browser&apos;s IndexedDB encountered an internal error ({dbError.name || 'StorageError'}). Retry reconnecting, or reset local cache to rebuild it.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              disabled={isRepairingDb}
              onClick={async () => {
                setIsRepairingDb(true);
                try {
                  const ok = await ensureDbOpen({ force: true, reopen: true });
                  if (ok && user && navigator.onLine) {
                    await syncFromCloud(user, false);
                  }
                } finally {
                  setIsRepairingDb(false);
                }
              }}
              className="text-[10px] bg-amber-500 text-black px-3 py-1.5 rounded hover:bg-amber-400 transition-colors font-bold uppercase tracking-wider disabled:opacity-50"
            >
              {isRepairingDb ? 'Retrying...' : 'Retry Storage'}
            </button>
            <button
              disabled={isRepairingDb}
              onClick={() => {
                showConfirm(
                  'Reset Local Cache?',
                  user
                    ? 'This will clear and rebuild local browser storage, then re-download your backup from Google Cloud.'
                    : 'This will clear and rebuild local browser storage on this device. Unsynced local data will be removed.',
                  async () => {
                    setIsRepairingDb(true);
                    try {
                      const ok = await repairLocalDatabase();
                      if (ok) {
                        if (user && navigator.onLine) {
                          await syncFromCloud(user, false);
                        }
                        window.location.reload();
                      }
                    } finally {
                      setIsRepairingDb(false);
                    }
                  },
                  'danger'
                );
              }}
              className="text-[10px] bg-white/10 text-white px-3 py-1.5 rounded hover:bg-white/20 transition-colors font-bold uppercase tracking-wider disabled:opacity-50"
            >
              Reset Local Cache
            </button>
          </div>
        </div>
      )}

      {/* Sidebar Overlay for Mobile */}
      <AnimatePresence>
        {isMobileSidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsMobileSidebarOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] md:hidden"
          />
        )}
      </AnimatePresence>

      <div className="flex min-h-screen bg-[#0A0A0A] text-[#E4E3E0] font-sans selection:bg-[#F27D26]/30">
        {/* Sidebar */}
        <motion.aside 
          initial={false}
          animate={{ 
            width: isSidebarExpanded ? 260 : 80,
            x: isMobile ? (isMobileSidebarOpen ? 0 : -260) : 0
          }}
          className={cn(
            "fixed md:sticky top-0 left-0 h-screen bg-[#151619] border-r border-[#2A2B2F] z-[70] flex flex-col no-print",
            isMobileSidebarOpen ? "flex" : "hidden md:flex"
          )}
        >
          {/* Sidebar Header */}
          <div className="h-20 flex items-center px-4 border-b border-[#2A2B2F]/50">
            <div 
              className="flex items-center gap-3 cursor-pointer group overflow-hidden" 
              onClick={() => {
                setView('list');
                setSelectedId(null);
                if (window.innerWidth < 768) setIsMobileSidebarOpen(false);
              }}
            >
              <div className="shrink-0 w-10 h-10 bg-gradient-to-br from-[#F27D26] to-[#d66a1a] rounded-xl flex items-center justify-center shadow-lg shadow-[#F27D26]/20 group-hover:scale-110 transition-transform duration-300">
                <Trophy size={22} className="text-white" />
              </div>
              <motion.div 
                animate={{ opacity: isSidebarExpanded ? 1 : 0, width: isSidebarExpanded ? 'auto' : 0 }}
                className="whitespace-nowrap"
              >
                <h1 className="font-black text-lg tracking-tighter text-white uppercase italic">TOURNAMENT HERO</h1>
                <p className="text-[8px] font-mono text-[#8E9299] uppercase tracking-[0.2em] -mt-1">Elite Management</p>
              </motion.div>
            </div>
          </div>

          {/* Sidebar Nav */}
          <nav className="flex-1 py-6 px-3 space-y-3 overflow-y-auto no-scrollbar">
            {(() => {
              const menuCategories = [
                {
                  id: 'tournaments',
                  label: 'Tournaments',
                  icon: Trophy,
                  children: [
                    { id: 'list', label: 'All Events', icon: LayoutGrid, action: () => { setView('list'); setSelectedId(null); } },
                    { id: 'create', label: 'New Event', icon: Plus, action: () => setView('create') },
                    { id: 'archive', label: 'Saved Standings', icon: History, action: () => setView('archive') },
                    { id: 'scorecard', label: 'Print Scorecards', icon: Printer, action: () => setView('scorecard') },
                  ]
                },
                {
                  id: 'club',
                  label: 'Club & Analytics',
                  icon: Users,
                  children: [
                    { id: 'players', label: 'Club Players', icon: Users, action: () => setView('players') },
                    { id: 'insights', label: 'Insights', icon: BarChart3, action: () => setView('insights') },
                  ]
                },
                {
                  id: 'system',
                  label: 'Sync & App',
                  icon: Settings,
                  children: [
                    { id: 'sync', label: 'Cloud Sync', icon: Cloud, action: () => setView('sync'), badge: pendingSyncCount },
                    { id: 'updates', label: 'App Update', icon: Smartphone, action: () => setView('updates') },
                  ]
                }
              ] as Array<{
                id: string;
                label: string;
                icon: any;
                children: Array<{ id: string; label: string; icon: any; action: () => void; badge?: number }>;
              }>;

              if (isSidebarExpanded) {
                return (
                  <div className="space-y-4">
                    {menuCategories.map((cat) => {
                      const isGroupExpanded = expandedGroups[cat.id] ?? true;
                      const isGroupActive = cat.children.some(child => {
                        return child.id === 'create'
                          ? view === 'create'
                          : child.id === 'list'
                            ? (view === 'list' || view === 'detail')
                            : view === child.id;
                      });

                      return (
                        <div key={cat.id} className="space-y-1">
                          {/* Parent Category Header Button */}
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedGroups(prev => ({
                                ...prev,
                                [cat.id]: !isGroupExpanded
                              }));
                            }}
                            className={cn(
                              "w-full h-10 flex items-center justify-between px-3 rounded-lg transition-all duration-200 group text-left",
                              isGroupActive 
                                ? "bg-[#2A2B2F]/20 text-white font-black" 
                                : "text-zinc-400 hover:text-white hover:bg-[#2A2B2F]/10"
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <cat.icon 
                                size={15} 
                                className={cn(
                                  "shrink-0 transition-colors", 
                                  isGroupActive ? "text-[#F27D26]" : "text-zinc-500 group-hover:text-zinc-300"
                                )} 
                              />
                              <span className="text-[10px] uppercase font-black tracking-[0.15em] whitespace-nowrap">
                                {cat.label}
                              </span>
                            </div>
                            
                            <ChevronDown 
                              size={14} 
                              className={cn(
                                "text-zinc-500 group-hover:text-white transition-transform duration-200 shrink-0",
                                isGroupExpanded ? "rotate-0" : "-rotate-90"
                              )}
                            />
                          </button>

                          {/* Child Submenu list rendering with Tree Graph connector lines */}
                          {isGroupExpanded && (
                            <div className="relative pl-5 ml-4 mt-1.5 mb-2.5">
                              {/* Parent-child vertical dot line connector */}
                              <div className="absolute left-1.5 top-0 bottom-4 w-px border-l border-dashed border-[#2A2B2F]" />
                              
                              <div className="space-y-1.5">
                                {cat.children.map((child) => {
                                  const isActive = child.id === 'create'
                                    ? view === 'create'
                                    : child.id === 'list'
                                      ? (view === 'list' || view === 'detail')
                                      : view === child.id;

                                  return (
                                    <div key={child.id} className="relative flex items-center">
                                      {/* Branch line tick nodes */}
                                      <div className="absolute -left-[14px] top-1/2 -translate-y-1/2 w-3.5 h-px bg-[#2A2B2F]" />
                                      
                                      <button
                                        type="button"
                                        onClick={() => {
                                          child.action();
                                          if (window.innerWidth < 768) setIsMobileSidebarOpen(false);
                                        }}
                                        className={cn(
                                          "w-full h-9 flex items-center px-3 gap-2.5 rounded-md transition-all duration-150 text-left border-l-2",
                                          isActive
                                            ? "text-[#F27D26] bg-[#F27D26]/10 border-[#F27D26] font-bold"
                                            : "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]/30 border-transparent"
                                        )}
                                      >
                                        <child.icon size={13} className={isActive ? "text-[#F27D26]" : "text-[#8E9299]"} />
                                        <span className="text-[10.5px] uppercase tracking-wider truncate flex-1">
                                          {child.label}
                                        </span>
                                        {typeof child.badge === 'number' && child.badge > 0 && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#F27D26]/20 text-[#F27D26] text-[9px] font-black font-mono leading-none shrink-0">
                                            {child.badge > 99 ? '99+' : child.badge}
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              } else {
                {/* Collapsed Sidebar - Flat items of uniform size */}
                return (
                  <div className="space-y-3 flex flex-col items-center">
                    {menuCategories.flatMap(cat => cat.children).map((child) => {
                      const isActive = child.id === 'create'
                        ? view === 'create'
                        : child.id === 'list'
                          ? (view === 'list' || view === 'detail')
                          : view === child.id;

                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => {
                            child.action();
                            if (window.innerWidth < 768) setIsMobileSidebarOpen(false);
                          }}
                          className={cn(
                            "w-11 h-11 flex items-center justify-center transition-all duration-200 group relative rounded-lg border-l-[3px]",
                            isActive
                              ? "text-[#F27D26] bg-[#2A2B2F]/60 border-[#F27D26] font-black" 
                              : "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]/30 border-transparent"
                          )}
                          title={child.label}
                        >
                          <child.icon size={18} className={cn("shrink-0", isActive ? "text-[#F27D26]" : "text-[#8E9299] group-hover:text-white")} />
                          {typeof child.badge === 'number' && child.badge > 0 && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F27D26]" />
                          )}
                          
                          <div className="absolute left-full ml-4 px-2.5 py-1.5 bg-[#1C1D21] text-white text-[10px] font-bold rounded-lg border border-[#2A2B2F] shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                            {child.label}{typeof child.badge === 'number' && child.badge > 0 ? ` (${child.badge})` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              }
            })()}
          </nav>

          {/* Sidebar Footer / User */}
          <div className="p-4 border-t border-[#2A2B2F]/50 space-y-3">
            {user && (
              <div className="space-y-3">
                {/* User Card when expanded */}
                {isSidebarExpanded ? (
                  <div className="flex flex-col gap-2 p-2 rounded-xl bg-[#1A1B1E]/40 border border-[#2A2B2F]/40 hover:border-[#F27D26]/10 transition-colors">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#F27D26]/20 to-[#d66a1a]/15 text-[#F27D26] flex items-center justify-center text-xs font-black border border-[#F27D26]/20 shrink-0">
                        {user.displayName?.charAt(0).toUpperCase() || user.email?.charAt(0).toUpperCase() || '?'}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-black text-white truncate leading-snug">{user.displayName || 'Authorized User'}</p>
                        <p className="text-[9px] text-[#8E9299] font-medium truncate leading-normal" title={user.email || ''}>{user.email}</p>
                      </div>
                      
                      <button 
                        onClick={handleLogout} 
                        className="p-1.5 text-[#8E9299] hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all shrink-0"
                        title="Logout"
                      >
                        <LogOut size={14} />
                      </button>
                    </div>

                    {/* Highly-Polished Live Network & Sync Indicator */}
                    <div className="flex items-center justify-between border-t border-[#2A2B2F]/45 pt-1.5 pb-0.5 px-0.5">
                      <div className="flex items-center gap-1.5">
                        {isSyncing ? (
                          <div className="flex items-center gap-1">
                            <span className="relative flex h-1.5 w-1.5">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500"></span>
                            </span>
                            <span className="text-[8px] font-black uppercase text-amber-500 tracking-wider">Syncing...</span>
                          </div>
                        ) : !isOnline ? (
                          <div className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-red-500"></span>
                            <span className="text-[8px] font-black uppercase text-red-500 tracking-wider">Offline</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <span className="relative flex h-1.5 w-1.5">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
                            </span>
                            <span className="text-[8px] font-black uppercase text-green-500 tracking-wider">Online</span>
                          </div>
                        )}
                      </div>

                      <div className="text-[8px] font-mono text-[#8E9299] uppercase">
                        {lastSynced ? format(lastSynced, 'hh:mm a') : 'Off-Cloud'}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* User Avatar when collapsed with dynamic status dot overlay */
                  <div className="relative flex justify-center group/avatar cursor-pointer py-1">
                    <div className="relative">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#F27D26]/20 to-[#d66a1a]/15 text-[#F27D26] flex items-center justify-center text-xs font-black border border-[#F27D26]/20">
                        {user.displayName?.charAt(0).toUpperCase() || user.email?.charAt(0).toUpperCase() || '?'}
                      </div>
                      
                      {/* Connection status overlay dot */}
                      <span className={cn(
                        "absolute -bottom-0.5 -right-0.5 block h-2.5 w-2.5 rounded-full border-2 border-[#151619]",
                        !isOnline ? "bg-red-500" : isSyncing ? "bg-amber-500 animate-pulse" : "bg-green-500"
                      )} />
                    </div>

                    {/* Popover on Hover when collapsed */}
                    <div className="absolute left-full ml-3 px-3 py-2 bg-[#1A1B1E] border border-[#2A2B2F] text-white rounded-xl shadow-2xl opacity-0 group-hover/avatar:opacity-100 pointer-events-none transition-opacity duration-200 whitespace-nowrap z-50 min-w-[150px]">
                      <p className="text-xs font-black">{user.displayName || 'Authorized User'}</p>
                      <p className="text-[9px] text-[#8E9299] mt-0.5">{user.email}</p>
                      <div className="mt-1.5 border-t border-[#2A2B2F]/50 pt-1 flex items-center justify-between text-[8px] uppercase tracking-wider">
                        <span className={!isOnline ? "text-red-500" : isSyncing ? "text-amber-500" : "text-green-500"}>
                          {!isOnline ? "Offline" : isSyncing ? "Online" : "Connected"}
                        </span>
                        <span className="text-gray-500 font-mono">
                          {lastSynced ? format(lastSynced, 'hh:mm a') : 'No Sync'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className={cn("flex items-center gap-2", isSidebarExpanded ? "justify-between px-2" : "justify-center flex-col")}>
              <button 
                onClick={() => setIsSidebarExpanded(!isSidebarExpanded)}
                className="hidden md:flex p-2 text-[#8E9299] hover:text-white hover:bg-white/5 rounded-lg transition-all"
                title={isSidebarExpanded ? "Collapse Sidebar" : "Expand Sidebar"}
              >
                {isSidebarExpanded ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
              </button>
              
              {!isSidebarExpanded && user ? (
                <button 
                  onClick={handleLogout} 
                  className="p-2 text-[#8E9299] hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all"
                  title="Logout"
                >
                  <LogOut size={20} />
                </button>
              ) : !user && (
                <button 
                  onClick={handleLogin}
                  className="p-2 text-[#8E9299] hover:text-[#F27D26] hover:bg-[#F27D26]/10 rounded-lg transition-all"
                  title="Login"
                >
                  <LogIn size={20} />
                </button>
              )}
            </div>
          </div>
        </motion.aside>

        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Header (Simplified) */}
          <header className="h-16 sm:h-20 border-b border-[#2A2B2F] bg-[#0A0A0A]/80 backdrop-blur-md sticky top-0 z-50 no-print flex items-center px-4 sm:px-8">
            <button 
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-2 -ml-2 text-[#8E9299] hover:text-white"
            >
              <Menu size={24} />
            </button>
            
            <div className="flex-1 flex items-center justify-between min-w-0 gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <h2 className="text-[10px] sm:text-xs font-black text-[#8E9299] uppercase tracking-[0.22em] sm:tracking-[0.3em] truncate">
                  {view === 'list' ? 'Tournament Dashboard' : 
                   view === 'players' ? 'Club Player Management' : 
                   view === 'insights' ? 'Performance Insights' : 
                   view === 'create' ? 'Create New Event' : 
                   view === 'scorecard' ? 'Match Scorecards Print' : 
                   view === 'archive' ? 'Saved Standings History' : 
                   view === 'sync' ? 'Cloud Sync & Backup' : 
                   view === 'updates' ? 'App Update Center' : 'Tournament Details'}
                </h2>
              </div>
              <button
                onClick={() => setIsCommandOpen(true)}
                className="h-9 px-3 rounded-xl bg-[#151619] hover:bg-[#1E1F25] border border-[#2A2B2F] text-[#8E9299] hover:text-white flex items-center gap-2 text-xs transition-colors shrink-0"
                title="Quick search & jump (Ctrl+K)"
              >
                <Search size={14} className="text-[#F27D26]" />
                <span className="hidden sm:inline font-medium">Quick Jump</span>
                <kbd className="hidden md:inline px-1.5 py-0.5 rounded bg-[#0A0A0D] border border-[#2A2B2F] text-[9px] font-mono text-[#8E9299]">
                  Ctrl K
                </kbd>
              </button>
            </div>
          </header>

          <CommandPalette
            isOpen={isCommandOpen}
            onClose={() => setIsCommandOpen(false)}
            tournaments={tournaments || []}
            onSelectTournament={(tid) => {
              setSelectedId(tid);
              setView('detail');
            }}
            onNavigate={(nextView) => {
              if (nextView === 'list') setSelectedId(null);
              setView(nextView);
            }}
            onTriggerSync={user ? () => syncToCloud(true) : undefined}
          />

          <ConfirmModal 
            isOpen={modal.isOpen}
            title={modal.title}
            message={modal.message}
            variant={modal.variant}
            onConfirm={() => {
              modal.onConfirm();
              setModal(prev => ({ ...prev, isOpen: false }));
            }}
            onCancel={() => setModal(prev => ({ ...prev, isOpen: false }))}
          />

          <AuthModal 
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            auth={auth}
            googleProvider={googleProvider}
          />

          {syncError && (
            <div className="bg-red-500/10 border-b border-red-500/20 py-2 px-4">
              <div className="max-w-5xl mx-auto flex items-center justify-between">
                <div className="flex items-center gap-2 text-red-500 text-xs font-medium">
                  <CloudOff size={14} />
                  {syncError}
                </div>
                <button 
                  onClick={() => setSyncError(null)}
                  className="text-red-500/50 hover:text-red-500 text-xs"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 print:p-0 print:max-w-none">
            <AnimatePresence mode="wait">
          {view === 'list' && (
            <motion.div 
              key="list"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="grid gap-4"
            >
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-serif italic text-xl text-[#8E9299]">Active Tournaments</h2>
                <div className="flex gap-2">
                  <div className="p-2 bg-[#151619] rounded border border-[#2A2B2F] text-[#8E9299]">
                    <LayoutGrid size={16} />
                  </div>
                  <div className="p-2 bg-[#2A2B2F] rounded border border-[#2A2B2F] text-white">
                    <List size={16} />
                  </div>
                </div>
              </div>

              {tournaments?.length === 0 ? (
                <div className="py-32 text-center border-2 border-dashed border-[#2A2B2F] rounded-3xl bg-[#151619]/30">
                  <div className="w-20 h-20 bg-[#2A2B2F]/30 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Trophy size={40} className="text-[#2A2B2F]" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">No Tournaments Yet</h3>
                  <p className="text-[#8E9299] max-w-xs mx-auto">Create your first tournament to start managing your elite events.</p>
                  <Button onClick={() => setView('create')} className="mt-8 mx-auto">
                    <Plus size={18} /> CREATE TOURNAMENT
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {tournaments?.map(t => (
                    <Card 
                      key={t.id} 
                      className="group cursor-pointer border-transparent hover:border-[#F27D26]/30 bg-gradient-to-br from-[#151619] to-[#0A0A0A]" 
                      onClick={() => {
                        setSelectedId(t.id!);
                        setView('detail');
                      }}
                    >
                      <div className="p-6">
                        <div className="flex items-start justify-between mb-6">
                          <div className="w-14 h-14 bg-[#0A0A0A] border border-[#2A2B2F] rounded-2xl flex items-center justify-center text-[#F27D26] group-hover:scale-110 transition-transform duration-300 shadow-inner">
                            {t.sport === 'Table Tennis' ? <Swords size={28} /> : <Trophy size={28} />}
                          </div>
                          <span className={cn(
                            "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border",
                            t.status === 'active' ? "bg-green-500/10 border-green-500/20 text-green-500" : 
                            t.status === 'completed' ? "bg-blue-500/10 border-blue-500/20 text-blue-500" : "bg-yellow-500/10 border-yellow-500/20 text-yellow-500"
                          )}>
                            {t.status}
                          </span>
                        </div>
                        
                        <div className="space-y-1">
                          <h3 className="font-black text-lg group-hover:text-[#F27D26] transition-colors uppercase italic tracking-tighter">{t.name}</h3>
                          <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-[9px] text-[#8E9299] font-mono uppercase tracking-widest">
                            <span className="flex items-center gap-1.5"><Calendar size={12} className="text-[#F27D26]" /> {format(t.createdAt, 'MMM dd, yyyy')}</span>
                            <span className="flex items-center gap-1.5"><Settings size={12} className="text-[#F27D26]" /> {t.type.replace('_', ' ')}</span>
                          </div>
                        </div>

                        {t.status === 'active' && (
                          <div className="mt-4 space-y-2">
                            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest">
                              <span className="text-[#8E9299]">Progress</span>
                              <span className="text-[#F27D26]">{t.progressPercent}%</span>
                            </div>
                            <div className="h-1.5 bg-[#0A0A0A] border border-[#2A2B2F] rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${t.progressPercent}%` }}
                                className="h-full bg-[#F27D26] shadow-[0_0_10px_rgba(242,125,38,0.5)]"
                              />
                            </div>
                            <div className="text-[8px] text-[#8E9299] font-mono text-center">
                              {t.completedMatches} / {t.matchCount} Matches Completed
                            </div>
                          </div>
                        )}

                        <div className="mt-8 pt-6 border-t border-[#2A2B2F]/50 flex items-center justify-between">
                          <div className="flex -space-x-2">
                            {[1, 2, 3].map(i => (
                              <div key={i} className="w-8 h-8 rounded-full bg-[#2A2B2F] border-2 border-[#151619] flex items-center justify-center text-[10px] font-bold">
                                {String.fromCharCode(64 + i)}
                              </div>
                            ))}
                            <div className="w-8 h-8 rounded-full bg-[#F27D26]/10 border-2 border-[#151619] flex items-center justify-center text-[10px] font-bold text-[#F27D26]">
                              +
                            </div>
                          </div>
                          <div className="flex items-center gap-1 text-[#F27D26] font-bold text-xs group-hover:translate-x-1 transition-transform">
                            VIEW DETAILS <ChevronRight size={14} />
                          </div>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {view === 'create' && (
            <motion.div 
              key="create"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-md mx-auto"
            >
              <Card className="p-6 space-y-6">
                <div className="text-center">
                  <h2 className="text-2xl font-bold">Create Tournament</h2>
                  <p className="text-[#8E9299] text-sm mt-1">Configure your event details</p>
                </div>
                
                <CreateForm onSubmit={handleCreate} onCancel={() => setView('list')} />
              </Card>
            </motion.div>
          )}

          {view === 'detail' && selectedId && (
            <TournamentDetail id={selectedId} onBack={() => setView('list')} user={user} syncToCloud={syncToCloud} showConfirm={showConfirm} />
          )}

          {view === 'players' && (
            <motion.div 
              key="players"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <PreRegisteredPlayersView user={user} syncToCloud={syncToCloud} showConfirm={showConfirm} isSyncing={isSyncing} />
            </motion.div>
          )}

          {view === 'insights' && (
            <motion.div 
              key="insights"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <PlayerInsightsView user={user} syncToCloud={syncToCloud} showConfirm={showConfirm} isSyncing={isSyncing} />
            </motion.div>
          )}

          {view === 'archive' && (
            <motion.div 
              key="archive"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <SavedStandingsArchiveView
                showConfirm={showConfirm}
                isLoggedIn={Boolean(user)}
                isSyncing={isSyncing}
                onSyncNow={() => syncToCloud(true)}
              />
            </motion.div>
          )}

          {view === 'scorecard' && (
            <motion.div 
              key="scorecard"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <PhysicalScorecardPrintView />
            </motion.div>
          )}

          {view === 'sync' && (
            <motion.div 
              key="sync"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <CloudSyncView
                user={user}
                isOnline={isOnline}
                isSyncing={isSyncing}
                lastSynced={lastSynced}
                syncError={syncError}
                quotaExceeded={quotaExceeded}
                autoSyncEnabled={autoSyncEnabled}
                onToggleAutoSync={setAutoSyncEnabled}
                onUpload={() => syncToCloud(true)}
                onDownload={() => user && syncFromCloud(user, true)}
                onFullSync={() => setShowFullSyncConfirm(true)}
                onLogin={handleLogin}
                onLogout={handleLogout}
                onDismissError={() => setSyncError(null)}
                onAfterDbRepair={async () => {
                  if (user && navigator.onLine) {
                    await syncFromCloud(user, false);
                  }
                }}
                showConfirm={showConfirm}
              />
            </motion.div>
          )}

          {view === 'updates' && (
            <motion.div 
              key="updates"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <AppUpdateView user={user} onLogin={handleLogin} />
            </motion.div>
          )}
        </AnimatePresence>
          </main>
        </div>
      </div>

      <ConfirmModal 
        isOpen={showFullSyncConfirm}
        title="Perform Full Sync?"
        message="This will clear local deletion records and force a fresh pull from the cloud. Use this if your data is out of sync or missing some tournaments."
        confirmText="FULL SYNC"
        onConfirm={() => {
          setShowFullSyncConfirm(false);
          db.deletions.clear().then(() => {
            localStorage.removeItem('last_synced');
            setLastSynced(0);
            if (user) syncFromCloud(user);
          });
        }}
        onCancel={() => setShowFullSyncConfirm(false)}
      />
    </div>
  );
}

// --- Sub-components ---

function CreateForm({ onSubmit, onCancel }: { onSubmit: (data: any) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [sport, setSport] = useState('Table Tennis');
  const [type, setType] = useState<'single_elimination' | 'round_robin' | 'american_doubles'>('round_robin');
  const [bestOf, setBestOf] = useState('3');

  // Rules and Points configuration
  const [pointCalculationMode, setPointCalculationMode] = useState<'fixed_match' | 'sets_won'>('fixed_match');
  const [pointsPerWin, setPointsPerWin] = useState(2);
  const [pointsPerLoss, setPointsPerLoss] = useState(1);
  const [pointsPerDraw, setPointsPerDraw] = useState(0);
  const [pointsPerForfeit, setPointsPerForfeit] = useState(0);
  const [pointsPerSetWon, setPointsPerSetWon] = useState(1);
  const [winBonusPoints, setWinBonusPoints] = useState(0);
  const [tieBreakerRule, setTieBreakerRule] = useState<'h2h_first' | 'rally_diff_first'>('h2h_first');
  const [rulesText, setRulesText] = useState('');

  const [showAdvancedRules, setShowAdvancedRules] = useState(true);

  return (
    <div className="space-y-5 text-left">
      <Input label="Tournament Name (ট্যুর্নামেন্টের নাম)" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Summer Open 2026" />
      <Select 
        label="Sport (খেলা)" 
        value={sport} 
        onChange={e => setSport(e.target.value)} 
        options={[
          { label: 'Table Tennis', value: 'Table Tennis' },
          { label: 'Badminton', value: 'Badminton' },
          { label: 'Tennis', value: 'Tennis' },
          { label: 'Carrom', value: 'Carrom' },
          { label: 'Chess', value: 'Chess' },
          { label: 'Other', value: 'Other' }
        ]} 
      />
      <div className="grid grid-cols-2 gap-4">
        <Select 
          label="Format (ফরম্যাট)" 
          value={type} 
          onChange={e => setType(e.target.value as any)} 
          options={[
            { label: 'Round Robin (লিগ)', value: 'round_robin' },
            { label: 'Single Elimination (নকআউট)', value: 'single_elimination' },
            { label: 'American Doubles (আমেরিকান ডাবলস)', value: 'american_doubles' }
          ]} 
        />
        <Select 
          label="Best Of (ম্যাচ ফরম্যাট)" 
          value={bestOf} 
          onChange={e => setBestOf(e.target.value)} 
          options={[
            { label: '1 Game', value: '1' },
            { label: '3 Games', value: '3' },
            { label: '5 Games', value: '5' },
            { label: '7 Games', value: '7' },
            { label: '9 Games', value: '9' }
          ]} 
        />
      </div>

      {type === 'american_doubles' && (
        <div className="p-3.5 rounded-xl bg-[#F27D26]/10 border border-[#F27D26]/30 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-[#F27D26]">
            <Sparkles size={14} /> আমেরিকান ডাবলস ফরম্যাট (American Doubles Mode)
          </div>
          <p className="text-[11px] text-[#8E9299] leading-relaxed">
            খেলোয়াড়রা এককভাবে এন্ট্রি দেবেন। সিস্টেম স্বয়ংক্রিয়ভাবে এমনভাবে ম্যাচ সাজাবে যাতে সকল খেলোয়াড় সবার সাথে একবার করে জোড়া হয়ে খেলে (বিজোড় জুটির ক্ষেত্রে শুধু ১টি অতিরিক্ত ব্যালেন্সড ম্যাচ যোগ হবে)। শেষে অফিসিয়াল পারফরম্যান্স অনুযায়ী সেরা ২টি ডাবলস জুটি চিহ্নিত করা হবে।
          </p>
        </div>
      )}

      {/* Rules & Points System Section */}
      <div className="border border-[#2A2B2F] rounded-2xl bg-[#151619] p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-[#2A2B2F] pb-3">
          <div className="flex items-center gap-2 text-[#F27D26] font-bold text-sm uppercase tracking-wide">
            <Settings size={16} />
            <span>ট্যুর্নামেন্টের নিয়মাবলি ও পয়েন্ট বন্টন</span>
          </div>
          <button 
            type="button" 
            onClick={() => setShowAdvancedRules(!showAdvancedRules)} 
            className="text-xs text-[#8E9299] hover:text-white underline font-medium"
          >
            {showAdvancedRules ? 'Hide Rules' : 'Show Rules'}
          </button>
        </div>

        {showAdvancedRules && (
          <div className="space-y-4 pt-1 animate-in fade-in duration-200">
            {/* Points Config */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-2">পয়েন্ট বন্টন পদ্ধতি (Point Calculation Mode)</p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                <label className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all",
                  pointCalculationMode === 'fixed_match' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="createPointMode" 
                    checked={pointCalculationMode === 'fixed_match'} 
                    onChange={() => setPointCalculationMode('fixed_match')} 
                    className="mt-0.5 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">ম্যাচ ফলাফল অনুযায়ী (Fixed Match Points)</p>
                    <p className="text-[10px] text-[#8E9299] mt-0.5 leading-tight">
                      ম্যাচে জয় (Win) ও পরাজয় (Loss) এর ভিত্তিতে নির্দিষ্ট পয়েন্ট (যেমন: জয়ে ২, পরাজয়ে ১)।
                    </p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all",
                  pointCalculationMode === 'sets_won' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="createPointMode" 
                    checked={pointCalculationMode === 'sets_won'} 
                    onChange={() => setPointCalculationMode('sets_won')} 
                    className="mt-0.5 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">বিজিত সেট অনুযায়ী (Sets Won Based)</p>
                    <p className="text-[10px] text-[#8E9299] mt-0.5 leading-tight">
                      প্রতিটি বিজিত সেটের জন্য পয়েন্ট (যেমন 5 Games ম্যাচে ৩-১ হলে বিজয়ী ৩ ও বিজিত ১ পাবে)।
                    </p>
                  </div>
                </label>
              </div>

              {pointCalculationMode === 'fixed_match' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">জয়ে পয়েন্ট (Win)</label>
                    <input 
                      type="number" 
                      value={pointsPerWin} 
                      onChange={e => setPointsPerWin(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">পরাজয়ে পয়েন্ট (Loss)</label>
                    <input 
                      type="number" 
                      value={pointsPerLoss} 
                      onChange={e => setPointsPerLoss(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ড্রতে পয়েন্ট (Draw)</label>
                    <input 
                      type="number" 
                      value={pointsPerDraw} 
                      onChange={e => setPointsPerDraw(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ওয়াকওভারে পয়েন্ট (Forfeit)</label>
                    <input 
                      type="number" 
                      value={pointsPerForfeit} 
                      onChange={e => setPointsPerForfeit(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">প্রতিটি বিজিত সেটে পয়েন্ট (Per Set Won)</label>
                    <input 
                      type="number" 
                      value={pointsPerSetWon} 
                      onChange={e => setPointsPerSetWon(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">জয়ে বোনাস পয়েন্ট (Match Win Bonus)</label>
                    <input 
                      type="number" 
                      value={winBonusPoints} 
                      onChange={e => setWinBonusPoints(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ওয়াকওভারে পয়েন্ট (Forfeit Loss)</label>
                    <input 
                      type="number" 
                      value={pointsPerForfeit} 
                      onChange={e => setPointsPerForfeit(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Tie-Breaker Rule */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-2">টাই-ব্রেকার পদ্ধতি (Tie-Breaker Method)</p>
              <div className="space-y-2">
                <label className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all",
                  tieBreakerRule === 'h2h_first' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="createTieBreaker" 
                    checked={tieBreakerRule === 'h2h_first'} 
                    onChange={() => setTieBreakerRule('h2h_first')} 
                    className="mt-1 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">হেড-টু-হেড প্রথম (H2H First)</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">
                      সমপয়েন্ট হলে প্রথমে মুখোমুখি ম্যাচের জয়ী নির্ধারণ করা হবে। এরপর গ্লোবাল র্যালি পয়েন্ট দেখা হবে।
                    </p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all",
                  tieBreakerRule === 'rally_diff_first' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="createTieBreaker" 
                    checked={tieBreakerRule === 'rally_diff_first'} 
                    onChange={() => setTieBreakerRule('rally_diff_first')} 
                    className="mt-1 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">সরাসরি গ্লোবাল র্যালি পয়েন্ট ব্যবধান (Direct Rally Points Diff)</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">
                      হেড-টু-হেড বাইপাস করে সরাসরি সব ম্যাচের মোট র্যালি পয়েন্ট ব্যবধানে (Rally Diff) টাই-ব্রেক হবে।
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Custom Rules Guidelines Text */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-1.5">অতিরিক্ত নিয়মাবলি ও নির্দেশিকা (Custom Rules & Notes)</p>
              <textarea
                value={rulesText}
                onChange={e => setRulesText(e.target.value)}
                placeholder="যেমন: প্রতিটি সেটে ১১ পয়েন্টের খেলা হবে, ডিউসে ২ পয়েন্ট ব্যবধান লাগবে। ওয়াকওভার সময় ১৫ মিনিট..."
                rows={3}
                className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#F27D26] placeholder-[#8E9299]/50"
              />
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onCancel}>CANCEL</Button>
        <Button 
          className="flex-1" 
          onClick={() => onSubmit({ 
            name, 
            sport, 
            type, 
            bestOf: parseInt(bestOf),
            pointCalculationMode,
            pointsPerWin,
            pointsPerLoss,
            pointsPerDraw,
            pointsPerForfeit,
            pointsPerSetWon,
            winBonusPoints,
            tieBreakerRule,
            rulesText
          })} 
          disabled={!name}
        >
          CREATE
        </Button>
      </div>
    </div>
  );
}

function EditForm({ tournament, onSubmit, onCancel }: { tournament: Tournament; onSubmit: (data: any) => void; onCancel: () => void }) {
  const [name, setName] = useState(tournament.name);
  const [sport, setSport] = useState(tournament.sport);
  const [type, setType] = useState(tournament.type);
  const [bestOf, setBestOf] = useState((tournament.bestOf || 3).toString());

  const [pointCalculationMode, setPointCalculationMode] = useState<'fixed_match' | 'sets_won'>(tournament.pointCalculationMode ?? 'fixed_match');
  const [pointsPerWin, setPointsPerWin] = useState(tournament.pointsPerWin ?? 2);
  const [pointsPerLoss, setPointsPerLoss] = useState(tournament.pointsPerLoss ?? 1);
  const [pointsPerDraw, setPointsPerDraw] = useState(tournament.pointsPerDraw ?? 0);
  const [pointsPerForfeit, setPointsPerForfeit] = useState(tournament.pointsPerForfeit ?? 0);
  const [pointsPerSetWon, setPointsPerSetWon] = useState(tournament.pointsPerSetWon ?? 1);
  const [winBonusPoints, setWinBonusPoints] = useState(tournament.winBonusPoints ?? 0);
  const [tieBreakerRule, setTieBreakerRule] = useState<'h2h_first' | 'rally_diff_first'>(tournament.tieBreakerRule ?? 'h2h_first');
  const [rulesText, setRulesText] = useState(tournament.rulesText ?? '');

  const [showAdvancedRules, setShowAdvancedRules] = useState(true);

  return (
    <div className="space-y-5 text-left">
      <Input label="Tournament Name (ট্যুর্নামেন্টের নাম)" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Summer Open 2026" />
      <Select 
        label="Sport (খেলা)" 
        value={sport} 
        onChange={e => setSport(e.target.value)} 
        options={[
          { label: 'Table Tennis', value: 'Table Tennis' },
          { label: 'Badminton', value: 'Badminton' },
          { label: 'Tennis', value: 'Tennis' },
          { label: 'Carrom', value: 'Carrom' },
          { label: 'Chess', value: 'Chess' },
          { label: 'Other', value: 'Other' }
        ]} 
      />
      <div className="grid grid-cols-2 gap-4">
        <Select 
          label="Format (ফরম্যাট)" 
          value={type} 
          onChange={e => setType(e.target.value as any)} 
          options={[
            { label: 'Round Robin (লিগ)', value: 'round_robin' },
            { label: 'Single Elimination (নকআউট)', value: 'single_elimination' },
            { label: 'American Doubles (আমেরিকান ডাবলস)', value: 'american_doubles' }
          ]} 
        />
        <Select 
          label="Best Of (ম্যাচ ফরম্যাট)" 
          value={bestOf} 
          onChange={e => setBestOf(e.target.value)} 
          options={[
            { label: '1 Game', value: '1' },
            { label: '3 Games', value: '3' },
            { label: '5 Games', value: '5' },
            { label: '7 Games', value: '7' },
            { label: '9 Games', value: '9' }
          ]} 
        />
      </div>

      {type === 'american_doubles' && (
        <div className="p-3.5 rounded-xl bg-[#F27D26]/10 border border-[#F27D26]/30 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-[#F27D26]">
            <Sparkles size={14} /> আমেরিকান ডাবলস ফরম্যাট (American Doubles Mode)
          </div>
          <p className="text-[11px] text-[#8E9299] leading-relaxed">
            খেলোয়াড়রা এককভাবে এন্ট্রি দেবেন। সিস্টেম স্বয়ংক্রিয়ভাবে এমনভাবে ম্যাচ সাজাবে যাতে সকল খেলোয়াড় সবার সাথে একবার করে জোড়া হয়ে খেলে (বিজোড় জুটির ক্ষেত্রে শুধু ১টি অতিরিক্ত ব্যালেন্সড ম্যাচ যোগ হবে)। শেষে অফিসিয়াল পারফরম্যান্স অনুযায়ী সেরা ২টি ডাবলস জুটি চিহ্নিত করা হবে।
          </p>
        </div>
      )}

      {/* Rules & Points System Section */}
      <div className="border border-[#2A2B2F] rounded-2xl bg-[#151619] p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-[#2A2B2F] pb-3">
          <div className="flex items-center gap-2 text-[#F27D26] font-bold text-sm uppercase tracking-wide">
            <Settings size={16} />
            <span>ট্যুর্নামেন্টের নিয়মাবলি ও পয়েন্ট বন্টন</span>
          </div>
          <button 
            type="button" 
            onClick={() => setShowAdvancedRules(!showAdvancedRules)} 
            className="text-xs text-[#8E9299] hover:text-white underline font-medium"
          >
            {showAdvancedRules ? 'Hide Rules' : 'Show Rules'}
          </button>
        </div>

        {showAdvancedRules && (
          <div className="space-y-4 pt-1 animate-in fade-in duration-200">
            {/* Points Config */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-2">পয়েন্ট বন্টন পদ্ধতি (Point Calculation Mode)</p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                <label className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all",
                  pointCalculationMode === 'fixed_match' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="editPointMode" 
                    checked={pointCalculationMode === 'fixed_match'} 
                    onChange={() => setPointCalculationMode('fixed_match')} 
                    className="mt-0.5 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">ম্যাচ ফলাফল অনুযায়ী (Fixed Match Points)</p>
                    <p className="text-[10px] text-[#8E9299] mt-0.5 leading-tight">
                      ম্যাচে জয় (Win) ও পরাজয় (Loss) এর ভিত্তিতে নির্দিষ্ট পয়েন্ট (যেমন: জয়ে ২, পরাজয়ে ১)।
                    </p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all",
                  pointCalculationMode === 'sets_won' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="editPointMode" 
                    checked={pointCalculationMode === 'sets_won'} 
                    onChange={() => setPointCalculationMode('sets_won')} 
                    className="mt-0.5 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">বিজিত সেট অনুযায়ী (Sets Won Based)</p>
                    <p className="text-[10px] text-[#8E9299] mt-0.5 leading-tight">
                      প্রতিটি বিজিত সেটের জন্য পয়েন্ট (যেমন 5 Games ম্যাচে ৩-১ হলে বিজয়ী ৩ ও বিজিত ১ পাবে)।
                    </p>
                  </div>
                </label>
              </div>

              {pointCalculationMode === 'fixed_match' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">জয়ে পয়েন্ট (Win)</label>
                    <input 
                      type="number" 
                      value={pointsPerWin} 
                      onChange={e => setPointsPerWin(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">পরাজয়ে পয়েন্ট (Loss)</label>
                    <input 
                      type="number" 
                      value={pointsPerLoss} 
                      onChange={e => setPointsPerLoss(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ড্রতে পয়েন্ট (Draw)</label>
                    <input 
                      type="number" 
                      value={pointsPerDraw} 
                      onChange={e => setPointsPerDraw(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ওয়াকওভারে পয়েন্ট (Forfeit)</label>
                    <input 
                      type="number" 
                      value={pointsPerForfeit} 
                      onChange={e => setPointsPerForfeit(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">প্রতিটি বিজিত সেটে পয়েন্ট (Per Set Won)</label>
                    <input 
                      type="number" 
                      value={pointsPerSetWon} 
                      onChange={e => setPointsPerSetWon(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">জয়ে বোনাস পয়েন্ট (Match Win Bonus)</label>
                    <input 
                      type="number" 
                      value={winBonusPoints} 
                      onChange={e => setWinBonusPoints(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-[#8E9299] font-medium block mb-1">ওয়াকওভারে পয়েন্ট (Forfeit Loss)</label>
                    <input 
                      type="number" 
                      value={pointsPerForfeit} 
                      onChange={e => setPointsPerForfeit(Number(e.target.value))}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F27D26]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Tie-Breaker Rule */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-2">টাই-ব্রেকার পদ্ধতি (Tie-Breaker Method)</p>
              <div className="space-y-2">
                <label className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all",
                  tieBreakerRule === 'h2h_first' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="editTieBreaker" 
                    checked={tieBreakerRule === 'h2h_first'} 
                    onChange={() => setTieBreakerRule('h2h_first')} 
                    className="mt-1 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">হেড-টু-হেড প্রথম (H2H First)</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">
                      সমপয়েন্ট হলে প্রথমে মুখোমুখি ম্যাচের জয়ী নির্ধারণ করা হবে। এরপর গ্লোবাল র্যালি পয়েন্ট দেখা হবে।
                    </p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all",
                  tieBreakerRule === 'rally_diff_first' ? "bg-[#F27D26]/10 border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <input 
                    type="radio" 
                    name="editTieBreaker" 
                    checked={tieBreakerRule === 'rally_diff_first'} 
                    onChange={() => setTieBreakerRule('rally_diff_first')} 
                    className="mt-1 accent-[#F27D26]"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">সরাসরি গ্লোবাল র্যালি পয়েন্ট ব্যবধান (Direct Rally Points Diff)</p>
                    <p className="text-[11px] text-[#8E9299] mt-0.5 leading-tight">
                      হেড-টু-হেড বাইপাস করে সরাসরি সব ম্যাচের মোট র্যালি পয়েন্ট ব্যবধানে (Rally Diff) টাই-ব্রেক হবে।
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Custom Rules Guidelines Text */}
            <div>
              <p className="text-xs font-bold text-[#8E9299] uppercase tracking-wider mb-1.5">অতিরিক্ত নিয়মাবলি ও নির্দেশিকা (Custom Rules & Notes)</p>
              <textarea
                value={rulesText}
                onChange={e => setRulesText(e.target.value)}
                placeholder="যেমন: প্রতিটি সেটে ১১ পয়েন্টের খেলা হবে, ডিউসে ২ পয়েন্ট ব্যবধান লাগবে। ওয়াকওভার সময় ১৫ মিনিট..."
                rows={3}
                className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#F27D26] placeholder-[#8E9299]/50"
              />
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onCancel}>CANCEL</Button>
        <Button 
          className="flex-1" 
          onClick={() => onSubmit({ 
            name, 
            sport, 
            type, 
            bestOf: parseInt(bestOf),
            pointCalculationMode,
            pointsPerWin,
            pointsPerLoss,
            pointsPerDraw,
            pointsPerForfeit,
            pointsPerSetWon,
            winBonusPoints,
            tieBreakerRule,
            rulesText
          })} 
          disabled={!name}
        >
          SAVE CHANGES
        </Button>
      </div>
    </div>
  );
}

function ImageCropModal({ image, onCrop, onCancel }: { image: string; onCrop: (croppedImage: string) => void; onCancel: () => void }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);

  const [isSaving, setIsSaving] = useState(false);

  const onCropComplete = (_: Area, croppedAreaPixels: Area) => {
    setCroppedAreaPixels(croppedAreaPixels);
  };

  const createImage = (url: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.addEventListener('load', () => resolve(image));
      image.addEventListener('error', (error) => reject(error));
      // Only set crossOrigin for non-data URLs
      if (!url.startsWith('data:')) {
        image.setAttribute('crossOrigin', 'anonymous');
      }
      image.src = url;
    });

  const getCroppedImg = async (imageSrc: string, pixelCrop: Area): Promise<string> => {
    const image = await createImage(imageSrc);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) return '';

    // Enforce a maximum dimension of 400px to maintain safe Firestore document size (1MB limit)
    const MAX_DIMENSION = 400;
    let targetWidth = pixelCrop.width;
    let targetHeight = pixelCrop.height;
    
    if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
      if (targetWidth > targetHeight) {
        targetHeight = Math.round((targetHeight * MAX_DIMENSION) / targetWidth);
        targetWidth = MAX_DIMENSION;
      } else {
        targetWidth = Math.round((targetWidth * MAX_DIMENSION) / targetHeight);
        targetHeight = MAX_DIMENSION;
      }
    }

    canvas.width = targetWidth;
    canvas.height = targetHeight;

    ctx.drawImage(
      image,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      targetWidth,
      targetHeight
    );

    return canvas.toDataURL('image/jpeg', 0.7); // 0.7 quality saves significant storage
  };

  const handleSave = async () => {
    if (croppedAreaPixels && !isSaving) {
      setIsSaving(true);
      try {
        const croppedImage = await getCroppedImg(image, croppedAreaPixels);
        onCrop(croppedImage);
      } catch (error) {
        console.error('Crop error:', error);
        alert('Failed to crop image. Please try again.');
      } finally {
        setIsSaving(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-[#151619] border border-[#2A2B2F] rounded-2xl w-full max-w-lg overflow-hidden flex flex-col"
      >
        <div className="p-4 border-b border-[#2A2B2F] flex items-center justify-between">
          <h3 className="font-bold text-lg">Crop Portrait</h3>
          <button onClick={onCancel} className="text-[#8E9299] hover:text-white">
            <LogOut size={20} />
          </button>
        </div>

        <div className="relative h-80 bg-black">
          <Cropper
            image={image}
            crop={crop}
            zoom={zoom}
            aspect={1}
            onCropChange={setCrop}
            onCropComplete={onCropComplete}
            onZoomChange={setZoom}
          />
        </div>

        <div className="p-6 space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-bold uppercase tracking-widest text-[#8E9299]">
              <span>Zoom</span>
              <span>{Math.round(zoom * 100)}%</span>
            </div>
            <input
              type="range"
              value={zoom}
              min={1}
              max={3}
              step={0.1}
              aria-labelledby="Zoom"
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full accent-[#F27D26]"
            />
          </div>

          <div className="flex gap-3">
            <button
              onClick={onCancel}
              className="flex-1 px-4 py-3 rounded-xl font-bold text-sm border border-[#2A2B2F] text-[#8E9299] hover:bg-[#2A2B2F] hover:text-white transition-all"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className={cn(
                "flex-1 px-4 py-3 rounded-xl font-bold text-sm bg-[#F27D26] text-white hover:bg-[#FF8D36] shadow-lg shadow-[#F27D26]/20 transition-all flex items-center justify-center gap-2",
                isSaving && "opacity-50 cursor-not-allowed"
              )}
            >
              {isSaving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Portrait'
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

const CaptureModal = ({ isCapturing }: { isCapturing: boolean }) => {
  if (!isCapturing) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm pointer-events-auto">
      <div className="bg-[#151619] border border-[#2A2B2F] p-8 rounded-3xl flex flex-col items-center gap-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="relative">
          <div className="w-16 h-16 border-4 border-[#F27D26]/20 border-t-[#F27D26] rounded-full animate-spin" />
          <Camera className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[#F27D26]" size={24} />
        </div>
        <div className="text-center">
          <h3 className="text-xl font-black uppercase italic tracking-tighter text-white">Capturing Moment</h3>
          <p className="text-[#8E9299] text-xs font-mono uppercase tracking-widest mt-1">Generating high-quality snapshot...</p>
        </div>
      </div>
    </div>
  );
};

function PodiumView({ tournament, players, matches }: { tournament: Tournament; players: Player[]; matches: Match[] }) {
  const [viewMode, setViewMode] = useState<'podium' | 'versus' | 'cards'>('podium');
  const [selectedCardPlayerId, setSelectedCardPlayerId] = useState<number | null>(null);
  const [themeMode, setThemeMode] = useState<'epic' | 'print'>('epic');
  const [posterTemplate, setPosterTemplate] = useState<PodiumTemplateId>(() => loadSavedPodiumTemplate());
  const [podiumDisplayMode, setPodiumDisplayMode] = useState<'poster' | 'interactive'>('poster');
  const [livePosterState, setLivePosterState] = useState<{
    url: string;
    blob: Blob;
    fileName: string;
    width: number;
    height: number;
  } | null>(null);
  const [isLivePosterLoading, setIsLivePosterLoading] = useState(false);
  const [a4PrintUrl, setA4PrintUrl] = useState<string | null>(null);
  const [topCount, setTopCount] = useState(3);
  const [isCustom, setIsCustom] = useState(false);
  const [customInput, setCustomInput] = useState('3');
  const [vsP1, setVsP1] = useState<string>('all');
  const [vsP2, setVsP2] = useState<string>('all');
  const podiumRef = useRef<HTMLDivElement>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [podiumToast, setPodiumToast] = useState<string | null>(null);
  const [podiumPreview, setPodiumPreview] = useState<{
    url: string;
    blob: Blob;
    fileName: string;
    width: number;
    height: number;
    theme: 'epic' | 'print';
    template: PodiumTemplateId;
  } | null>(null);
  const [cropState, setCropState] = useState<{
    isOpen: boolean;
    image: string;
    playerId: number;
  }>({ isOpen: false, image: '', playerId: 0 });

  // Session-only temporary overrides for printing & poster export (NEVER persisted to DB/localStorage)
  const HIDE_PHOTO_SENTINEL = '__NONE__';
  const [overrideTournamentName, setOverrideTournamentName] = useState<string | null>(null);
  const [overridePlayerNames, setOverridePlayerNames] = useState<Record<number, string>>({});
  const [overridePlayerImages, setOverridePlayerImages] = useState<Record<number, string>>({});
  const [showPrintEditModal, setShowPrintEditModal] = useState(false);

  useEffect(() => {
    setOverrideTournamentName(null);
    setOverridePlayerNames({});
    setOverridePlayerImages({});
    setShowPrintEditModal(false);
  }, [tournament.id]);

  useEffect(() => {
    return () => {
      if (podiumPreview?.url) URL.revokeObjectURL(podiumPreview.url);
    };
  }, [podiumPreview?.url]);

  useEffect(() => {
    return () => {
      if (livePosterState?.url) URL.revokeObjectURL(livePosterState.url);
    };
  }, [livePosterState?.url]);

  const handleSelectTemplate = (id: PodiumTemplateId) => {
    setPosterTemplate(id);
    savePodiumTemplate(id);
    setPodiumDisplayMode('poster');
  };

  const showPodiumToast = (msg: string) => {
    setPodiumToast(msg);
    window.setTimeout(() => setPodiumToast(prev => (prev === msg ? null : prev)), 3200);
  };

  const getAdaptiveNameClass = (name: string, kind: 'pedestal' | 'award' | 'summary' | 'hero') => {
    const len = (name || '').trim().length;
    if (kind === 'pedestal') {
      if (len > 28) return 'text-[10.5px] md:text-xs leading-tight break-words';
      if (len > 20) return 'text-xs md:text-[13px] leading-tight break-words';
      if (len > 14) return 'text-[13px] md:text-[15px] leading-tight break-words';
      return 'text-base md:text-lg leading-tight break-words';
    }
    if (kind === 'award') {
      if (len > 30) return 'text-[11px] sm:text-xs leading-snug break-words';
      if (len > 20) return 'text-xs sm:text-sm leading-snug break-words';
      return 'text-sm sm:text-base leading-snug break-words';
    }
    if (kind === 'hero') {
      if (len > 26) return 'text-lg sm:text-xl leading-tight break-words';
      if (len > 18) return 'text-xl sm:text-2xl leading-tight break-words';
      return 'text-2xl sm:text-3xl leading-none break-words';
    }
    // summary
    if (len > 26) return 'text-base sm:text-lg leading-tight break-words';
    if (len > 18) return 'text-lg sm:text-xl leading-tight break-words';
    return 'text-2xl sm:text-3xl leading-tight break-words';
  };

  const dbImages = useLiveQuery(() => tournamentService.getPodiumImages(tournament.id!), [tournament.id]);
  const preRegisteredPlayers = useLiveQuery(() => tournamentService.getPreRegisteredPlayers());

  const handleSaveToHistory = async () => {
    try {
      if (!tournament.id || allStats.length === 0) {
        showPodiumToast("আর্কাইভ করার জন্য কোনো standings পাওয়া যায়নি।");
        return;
      }

      const result = await archiveTournamentToDb(tournament.id, {
        preferUpdateExisting: true,
      });

      showPodiumToast(
        result.updated
          ? "সম্পূর্ণ স্ট্যান্ডিংস, জুটি ও ম্যাচ হিস্ট্রি আপডেট হয়েছে (Cloud Sync pending)!"
          : "সম্পূর্ণ স্ট্যান্ডিংস, জুটি ও ম্যাচ হিস্ট্রি আর্কাইভে সেভ হয়েছে (Cloud Sync pending)!"
      );
    } catch (err) {
      console.error("Historical record saving error:", err);
      showPodiumToast("স্ট্যান্ডিংস সেভ করতে ব্যর্থ হয়েছে।");
    }
  };
  
  const playerImages = useMemo(() => {
    const record: Record<number, string> = {};
    dbImages?.forEach(img => {
      record[img.playerId] = img.image;
    });
    return record;
  }, [dbImages]);

  const clubInfo = useMemo(() => {
    const record: Record<string, any> = {};
    preRegisteredPlayers?.forEach(p => {
      record[p.name.toLowerCase()] = p;
    });
    return record;
  }, [preRegisteredPlayers]);

  const displayTournamentName = useMemo(() => {
    if (overrideTournamentName !== null && overrideTournamentName.trim().length > 0) {
      return overrideTournamentName.trim();
    }
    return tournament.name;
  }, [overrideTournamentName, tournament.name]);

  const getDisplayName = (playerId: number, fallbackName: string) => {
    const custom = overridePlayerNames[playerId];
    return custom && custom.trim().length > 0 ? custom.trim() : fallbackName;
  };

  const getDisplayImage = (playerId: number, realName: string) => {
    const custom = overridePlayerImages[playerId];
    if (custom === HIDE_PHOTO_SENTINEL) return undefined;
    if (custom) return custom;
    return playerImages[playerId] || clubInfo[realName.toLowerCase()]?.photo;
  };

  const hasTournamentNameOverride =
    overrideTournamentName !== null &&
    overrideTournamentName.trim().length > 0 &&
    overrideTournamentName.trim() !== tournament.name.trim();

  const hasPrintOverrides = useMemo(() => {
    const hasNameOverride = Object.entries(overridePlayerNames).some(([idStr, val]: [string, string]) => {
      const trimmed = val.trim();
      if (!trimmed) return false;
      const orig = players.find(p => p.id === Number(idStr))?.name;
      return orig ? trimmed !== orig.trim() : true;
    });
    const hasImageOverride = Object.keys(overridePlayerImages).length > 0;
    return hasTournamentNameOverride || hasNameOverride || hasImageOverride;
  }, [hasTournamentNameOverride, overridePlayerNames, overridePlayerImages, players]);

  const resetPrintOverrides = () => {
    setOverrideTournamentName(null);
    setOverridePlayerNames({});
    setOverridePlayerImages({});
    showPodiumToast('মূল ডাটাবেস তথ্য রিস্টোর হয়েছে!');
  };

  const handleTempImageUpload = (playerId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showPodiumToast('ছবি ৫MB এর কম হতে হবে।');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setOverridePlayerImages(prev => ({ ...prev, [playerId]: reader.result as string }));
      }
    };
    reader.onerror = () => {
      showPodiumToast('ছবি পড়তে সমস্যা হয়েছে।');
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (playerId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Basic size check (5MB)
      if (file.size > 5 * 1024 * 1024) {
        alert('Image is too large. Please select an image under 5MB.');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        setCropState({
          isOpen: true,
          image: base64,
          playerId
        });
      };
      reader.onerror = () => {
        alert('Failed to read file. Please try again.');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = async (croppedImage: string) => {
    try {
      await tournamentService.savePodiumImage(tournament.id!, cropState.playerId, croppedImage);
      setCropState({ isOpen: false, image: '', playerId: 0 });
    } catch (error) {
      console.error('Database error:', error);
      alert('Failed to save image to database.');
    }
  };

  const handleRemoveImage = async (playerId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await tournamentService.deletePodiumImage(tournament.id!, playerId);
    } catch (error) {
      console.error('Database error:', error);
    }
  };

  const pointMode = tournament?.pointCalculationMode ?? 'fixed_match';
  const pointsWin = tournament?.pointsPerWin ?? 2;
  const pointsLoss = tournament?.pointsPerLoss ?? 1;
  const pointsDraw = tournament?.pointsPerDraw ?? 0;
  const pointsForfeit = tournament?.pointsPerForfeit ?? 0;
  const pointsPerSetWon = tournament?.pointsPerSetWon ?? 1;
  const winBonusPoints = tournament?.winBonusPoints ?? 0;
  const tieBreakerRule = tournament?.tieBreakerRule ?? 'h2h_first';

  const isPlayerInTeam1 = (m: Match, playerId?: number) =>
    Boolean(playerId && (m.player1Id === playerId || m.player1PartnerId === playerId));
  const isPlayerInTeam2 = (m: Match, playerId?: number) =>
    Boolean(playerId && (m.player2Id === playerId || m.player2PartnerId === playerId));
  const getTeamWon = (m: Match, team: 1 | 2) =>
    team === 1
      ? m.score1 > m.score2 || (m.winnerId !== null && (m.winnerId === m.player1Id || m.winnerId === m.player1PartnerId))
      : m.score2 > m.score1 || (m.winnerId !== null && (m.winnerId === m.player2Id || m.winnerId === m.player2PartnerId));

  const getPlayerStats = (p: Player) => {
    const playerMatches = matches
      .filter(m => m.status === 'completed' && (isPlayerInTeam1(m, p.id) || isPlayerInTeam2(m, p.id)))
      .sort((a, b) => (a.playedAt || a.lastUpdated || 0) - (b.playedAt || b.lastUpdated || 0));

    let wins = 0;
    let normalLosses = 0;
    let forfeitLosses = 0;
    let draws = 0;
    let pointsFor = 0;
    let pointsAgainst = 0;
    let rallyPointsFor = 0;
    let rallyPointsAgainst = 0;
    let currentStreak = 0;
    let maxStreak = 0;
    let bestScore = 0;

    playerMatches.forEach(m => {
      const inT1 = isPlayerInTeam1(m, p.id);
      const t1Won = getTeamWon(m, 1);
      const t2Won = getTeamWon(m, 2);
      const won = (inT1 && t1Won) || (!inT1 && t2Won);
      const lost = (inT1 && t2Won) || (!inT1 && t1Won);
      const isDraw = !won && !lost && m.winnerId === null && m.score1 === m.score2;

      if (won) {
        wins++;
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 0;
        if (lost) {
          if (m.isForfeit) forfeitLosses++;
          else normalLosses++;
        } else if (isDraw) {
          draws++;
        }
      }

      const mySets = inT1 ? m.score1 : m.score2;
      const oppSets = inT1 ? m.score2 : m.score1;
      pointsFor += mySets;
      pointsAgainst += oppSets;
      bestScore = Math.max(bestScore, mySets);

      if (m.sets && m.sets.length > 0) {
        m.sets.forEach(s => {
          if (inT1) {
            rallyPointsFor += s.s1;
            rallyPointsAgainst += s.s2;
          } else {
            rallyPointsFor += s.s2;
            rallyPointsAgainst += s.s1;
          }
        });
      } else {
        rallyPointsFor += mySets * 11;
        rallyPointsAgainst += oppSets * 11;
      }
    });

    const score =
      pointMode === 'sets_won'
        ? pointsFor * pointsPerSetWon + wins * winBonusPoints + forfeitLosses * pointsForfeit
        : wins * pointsWin + normalLosses * pointsLoss + draws * pointsDraw + forfeitLosses * pointsForfeit;

    return {
      id: p.id!,
      name: p.name,
      played: playerMatches.length,
      wins,
      losses: normalLosses + forfeitLosses,
      normalLosses,
      forfeitLosses,
      draws,
      pointsDiff: pointsFor - pointsAgainst,
      pointsFor,
      pointsAgainst,
      rallyPointsFor,
      rallyPointsAgainst,
      rallyPointsDiff: rallyPointsFor - rallyPointsAgainst,
      score,
      winRate: playerMatches.length > 0 ? Math.round((wins / playerMatches.length) * 100) : 0,
      maxStreak,
      bestScore,
      avgScore: playerMatches.length > 0 ? (rallyPointsFor / playerMatches.length).toFixed(1) : '0.0'
    };
  };

  const computedAllStats = players.map(getPlayerStats);
  const allStats = [...computedAllStats].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.score !== a.score) return b.score - a.score;
    if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;

    const tiedCount = computedAllStats.filter(p => p.wins === a.wins && p.score === a.score && p.pointsDiff === a.pointsDiff).length;

    if (tieBreakerRule === 'h2h_first' && tiedCount === 2) {
      let aH2HWins = 0;
      let bH2HWins = 0;
      matches.forEach(m => {
        if (m.status !== 'completed') return;
        const aT1 = isPlayerInTeam1(m, a.id);
        const aT2 = isPlayerInTeam2(m, a.id);
        const bT1 = isPlayerInTeam1(m, b.id);
        const bT2 = isPlayerInTeam2(m, b.id);
        if (!((aT1 && bT2) || (aT2 && bT1))) return;
        const t1Won = getTeamWon(m, 1);
        const t2Won = getTeamWon(m, 2);
        if ((aT1 && t1Won) || (aT2 && t2Won)) aH2HWins++;
        else if ((bT1 && t1Won) || (bT2 && t2Won)) bH2HWins++;
      });
      if (bH2HWins !== aH2HWins) return bH2HWins - aH2HWins;
    }

    if (b.rallyPointsDiff !== a.rallyPointsDiff) return b.rallyPointsDiff - a.rallyPointsDiff;
    if (b.rallyPointsFor !== a.rallyPointsFor) return b.rallyPointsFor - a.rallyPointsFor;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    if (a.forfeitLosses !== b.forfeitLosses) return a.forfeitLosses - b.forfeitLosses;
    return a.name.localeCompare(b.name);
  });
  const podiumStats = allStats.slice(0, topCount);

  const partnershipRankingMode = useMemo(
    () => loadPartnershipRankingMode(),
    [tournament.id]
  );

  const isAmericanDoubles = useMemo(
    () =>
      tournament.type === 'american_doubles' ||
      matches.some(m => Boolean(m.player1PartnerId || m.player2PartnerId)),
    [tournament.type, matches]
  );

  const podiumPartnerships = useMemo(
    () => computePartnerships(players, matches, partnershipRankingMode),
    [players, matches, partnershipRankingMode]
  );

  const completedTournamentMatches = useMemo(
    () => matches.filter(m => m.status === 'completed'),
    [matches]
  );

  const hasAnyDraws = useMemo(() => allStats.some(s => s.draws > 0), [allStats]);

  const totalRallyPoints = useMemo(() => {
    return completedTournamentMatches.reduce((acc, m) => {
      if (m.sets && m.sets.length > 0) {
        return acc + m.sets.reduce((sAcc, s) => sAcc + s.s1 + s.s2, 0);
      }
      return acc + (m.score1 + m.score2) * 11;
    }, 0);
  }, [completedTournamentMatches]);

  const avgRallyPerMatch =
    completedTournamentMatches.length > 0
      ? (totalRallyPoints / completedTournamentMatches.length).toFixed(1)
      : '0.0';

  const specialAwards = useMemo<PodiumPosterAward[]>(() => {
    if (allStats.length === 0) return [];
    const awards: PodiumPosterAward[] = [];
    const mostDom = [...allStats].sort((a, b) => b.rallyPointsDiff - a.rallyPointsDiff)[0];
    if (mostDom) {
      awards.push({
        label: 'Most Dominant',
        value: getDisplayName(mostDom.id, mostDom.name),
        sub: `RPD ${mostDom.rallyPointsDiff > 0 ? `+${mostDom.rallyPointsDiff}` : mostDom.rallyPointsDiff}`,
        accent: '#2DD4BF',
      });
    }
    const streakHero = [...allStats].sort((a, b) => b.maxStreak - a.maxStreak || b.wins - a.wins)[0];
    if (streakHero && streakHero.maxStreak > 0) {
      awards.push({
        label: 'Streak Master',
        value: getDisplayName(streakHero.id, streakHero.name),
        sub: `${streakHero.maxStreak} Win Streak`,
        accent: '#F59E0B',
      });
    }
    const topScorer = [...allStats].sort((a, b) => b.rallyPointsFor - a.rallyPointsFor)[0];
    if (topScorer && topScorer.rallyPointsFor > 0) {
      awards.push({
        label: 'Top Scorer',
        value: getDisplayName(topScorer.id, topScorer.name),
        sub: `${topScorer.rallyPointsFor} Rally Pts`,
        accent: '#C084FC',
      });
    }
    if (podiumPartnerships.length > 0) {
      const duo = podiumPartnerships[0];
      awards.push({
        label: 'Best Doubles Duo',
        value: `${getDisplayName(duo.p1Id, duo.p1Name)} + ${getDisplayName(duo.p2Id, duo.p2Name)}`,
        sub: `${duo.wins}W-${duo.losses}L • ${duo.winRate}% WR • RPD ${duo.rallyDiff > 0 ? `+${duo.rallyDiff}` : duo.rallyDiff}`,
        accent: '#F27D26',
      });
    } else if (allStats[0]) {
      const winRateLeader = [...allStats].sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)[0];
      awards.push({
        label: 'Win Rate Leader',
        value: getDisplayName(winRateLeader.id, winRateLeader.name),
        sub: `${winRateLeader.winRate}% Wins`,
        accent: '#22C55E',
      });
    }
    return awards;
  }, [allStats, podiumPartnerships, overridePlayerNames]);

  const printPosterBlobOnA4 = (blob: Blob) => {
    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      alert("Print might be blocked in the preview. Use the 'NEW TAB' button next to print for the best experience.");
    }
    const url = URL.createObjectURL(blob);
    setA4PrintUrl(url);
    document.body.classList.add('printing-podium-a4');
    window.setTimeout(() => {
      window.focus();
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-podium-a4');
        setA4PrintUrl(null);
        URL.revokeObjectURL(url);
      }, 600);
    }, 200);
  };

  const handlePrint = async () => {
    if (viewMode === 'podium') {
      setIsCapturing(true);
      try {
        const res = await buildPodiumPoster(themeMode, posterTemplate);
        printPosterBlobOnA4(res.blob);
      } catch {
        showPodiumToast('A4 প্রিন্ট ইমেজ তৈরি করতে সমস্যা হয়েছে।');
      } finally {
        setIsCapturing(false);
      }
      return;
    }

    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      alert("Print might be blocked in the preview. Use the 'NEW TAB' button next to print for the best experience.");
    }

    const originalTheme = themeMode;
    setThemeMode('print');
    setTimeout(() => {
      window.focus();
      window.print();
      setTimeout(() => setThemeMode(originalTheme), 500);
    }, 150);
  };

  const buildPodiumPoster = async (
    overrideTheme?: 'epic' | 'print',
    overrideTemplate?: PodiumTemplateId
  ) => {
    const posterTheme = overrideTheme ?? themeMode;
    const targetTemplate = overrideTemplate ?? posterTemplate;
    const posterTop = allStats.slice(0, 3).map((s, idx) => ({
      rank: idx + 1,
      name: getDisplayName(s.id, s.name),
      score: s.score,
      wins: s.wins,
      losses: s.losses,
      winRate: s.winRate,
      pointsDiff: s.pointsDiff,
      rallyPointsDiff: s.rallyPointsDiff,
      rallyPointsFor: s.rallyPointsFor,
      maxStreak: s.maxStreak,
      group: clubInfo[s.name.toLowerCase()]?.group,
      image: getDisplayImage(s.id, s.name),
    }));
    const doublesSection: PodiumPosterDoublesSection | undefined =
      (isAmericanDoubles && podiumPartnerships.length > 0) || allStats.length > 0
        ? {
            rankingModeLabel: partnershipRankingMode === 'sd_first' ? 'Set Diff First' : 'Rally Diff First',
            duos: isAmericanDoubles
              ? podiumPartnerships.slice(0, 5).map(d => ({
                  rank: d.rank,
                  p1Name: getDisplayName(d.p1Id ?? 0, d.p1Name),
                  p2Name: getDisplayName(d.p2Id ?? 0, d.p2Name),
                  p1Image: getDisplayImage(d.p1Id ?? 0, d.p1Name),
                  p2Image: getDisplayImage(d.p2Id ?? 0, d.p2Name),
                  wins: d.wins,
                  losses: d.losses,
                  winRate: d.winRate,
                  setsFor: d.setsFor,
                  setsAgainst: d.setsAgainst,
                  setDiff: d.setDiff,
                  rallyFor: d.rallyFor,
                  rallyAgainst: d.rallyAgainst,
                  rallyDiff: d.rallyDiff,
                  synergyRating: d.synergyRating,
                  pointSharePct: d.pointSharePct,
                  chemistryLift: d.chemistryLift,
                  isMutualBest: d.isMutualBest,
                }))
              : [],
            standings: allStats.map((s, idx) => ({
              rank: idx + 1,
              name: getDisplayName(s.id, s.name),
              group: clubInfo[s.name.toLowerCase()]?.group,
              image: getDisplayImage(s.id, s.name),
              played: s.played,
              wins: s.wins,
              losses: s.losses,
              draws: s.draws,
              winRate: s.winRate,
              score: s.score,
              setsFor: s.pointsFor,
              setsAgainst: s.pointsAgainst,
              setDiff: s.pointsDiff,
              rallyFor: s.rallyPointsFor,
              rallyAgainst: s.rallyPointsAgainst,
              rallyDiff: s.rallyPointsDiff,
            })),
          }
        : undefined;

    return renderPodiumTemplatePosterBlob(targetTemplate, {
      topPlayers: posterTop,
      awards: specialAwards,
      meta: {
        tournamentName: displayTournamentName,
        sport: tournament.sport || 'Sports',
        totalMatches: completedTournamentMatches.length,
        totalRallyPoints,
        avgRallyPerMatch,
        generatedAtLabel: format(new Date(), 'MMM d, yyyy • h:mm a'),
      },
      theme: posterTheme,
      doublesSection,
    });
  };

  // Live A4 poster preview auto-regeneration when template, theme, data, or EDIT PRINT overrides change
  useEffect(() => {
    if (viewMode !== 'podium' || podiumDisplayMode !== 'poster') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsLivePosterLoading(true);
      try {
        const res = await buildPodiumPoster(themeMode, posterTemplate);
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(res.blob);
        setLivePosterState(prev => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            url: nextUrl,
            blob: res.blob,
            fileName: res.fileName,
            width: res.width,
            height: res.height,
          };
        });
      } catch {
        // silent fallback; user can still use Interactive or IMAGE button
      } finally {
        if (!cancelled) setIsLivePosterLoading(false);
      }
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    viewMode,
    podiumDisplayMode,
    posterTemplate,
    themeMode,
    displayTournamentName,
    overridePlayerNames,
    overridePlayerImages,
    players,
    matches,
    dbImages,
    preRegisteredPlayers,
    partnershipRankingMode,
  ]);

  const handleShare = async (action: 'share' | 'download' | 'copy' | 'preview' = 'share') => {
    setIsCapturing(true);
    try {
      let blob: Blob | null = null;
      let fileName = `${displayTournamentName.replace(/\s+/g, '_')}-${posterTemplate}-A4.png`;
      let width = 0;
      let height = 0;

      // Use pure HTML5 Canvas A4 template renderer for Podium view so mobile exports & A4 print NEVER crop!
      if (viewMode === 'podium') {
        const res = await buildPodiumPoster(themeMode, posterTemplate);
        blob = res.blob;
        fileName = res.fileName;
        width = res.width;
        height = res.height;
      } else if (podiumRef.current) {
        await new Promise(resolve => setTimeout(resolve, 120));
        blob = await toBlob(podiumRef.current, {
          backgroundColor: themeMode === 'epic' ? '#0A0A0A' : '#FFFFFF',
          pixelRatio: 2,
          style: { padding: '40px', borderRadius: '0px' },
        });
      }

      if (!blob) throw new Error('Failed to generate image');

      if (action === 'preview') {
        if (podiumPreview?.url) URL.revokeObjectURL(podiumPreview.url);
        setPodiumPreview({
          url: URL.createObjectURL(blob),
          blob,
          fileName,
          width,
          height,
          theme: themeMode,
          template: posterTemplate,
        });
        return;
      }

      if (action === 'copy') {
        try {
          if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showPodiumToast('পোডিয়াম ইমেজ ক্লিপবোর্ডে কপি হয়েছে!');
            return;
          }
          throw new Error('Image clipboard unsupported');
        } catch {
          triggerBlobDownload(blob, fileName);
          showPodiumToast('কপি সাপোর্ট না থাকায় PNG সেভ করে দেওয়া হয়েছে।');
          return;
        }
      }

      if (action === 'download') {
        triggerBlobDownload(blob, fileName);
        showPodiumToast('A4 পূর্ণ HD পোডিয়াম PNG সেভ হয়েছে!');
        return;
      }

      const file = new File([blob], fileName, { type: 'image/png' });
      try {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${displayTournamentName} - Hall of Fame`,
            text: `Tournament podium results for ${displayTournamentName}`,
          });
          showPodiumToast('পোডিয়াম সফলভাবে শেয়ার হয়েছে!');
          return;
        }
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return;
      }
      triggerBlobDownload(blob, fileName);
      showPodiumToast('শেয়ার সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
    } catch (error) {
      console.error('Error capturing podium:', error);
      showPodiumToast('পোডিয়াম ইমেজ তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setIsCapturing(false);
    }
  };

  const refreshPodiumPreview = async (
    nextTheme: 'epic' | 'print',
    nextTemplate?: PodiumTemplateId
  ) => {
    const tpl = nextTemplate ?? podiumPreview?.template ?? posterTemplate;
    setThemeMode(nextTheme);
    if (nextTemplate) {
      setPosterTemplate(nextTemplate);
      savePodiumTemplate(nextTemplate);
    }
    if (!podiumPreview) return;
    setIsCapturing(true);
    try {
      const res = await buildPodiumPoster(nextTheme, tpl);
      URL.revokeObjectURL(podiumPreview.url);
      setPodiumPreview({
        url: URL.createObjectURL(res.blob),
        blob: res.blob,
        fileName: res.fileName,
        width: res.width,
        height: res.height,
        theme: nextTheme,
        template: tpl,
      });
    } catch {
      showPodiumToast('প্রিভিউ আপডেট করতে সমস্যা হয়েছে।');
    } finally {
      setIsCapturing(false);
    }
  };

  const getHeroTitle = (stats: any, index: number) => {
    if (index === 0) return "The Unstoppable Force";
    if (index === 1) return "Elite Contender";
    if (index === 2) return "Master Duelist";
    if (stats.winRate === 100) return "The Invincible";
    if (stats.maxStreak >= 3) return "Streak Master";
    if (parseFloat(stats.avgScore) > 20) return "High Scorer";
    if (stats.pointsDiff > 50) return "Dominator";
    return "Tournament Hero";
  };

  const getRankColor = (index: number) => {
    if (index === 0) return 'from-yellow-400 via-yellow-500 to-yellow-600 shadow-yellow-500/50';
    if (index === 1) return 'from-slate-300 via-slate-400 to-slate-500 shadow-slate-400/50';
    if (index === 2) return 'from-amber-600 via-amber-700 to-amber-800 shadow-amber-700/50';
    return 'from-blue-400 via-blue-500 to-blue-600 shadow-blue-500/50';
  };

  const getRankIcon = (index: number) => {
    if (index === 0) return <Trophy className="text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.5)]" size={40} />;
    if (index === 1) return <Medal className="text-slate-300 drop-shadow-[0_0_8px_rgba(203,213,225,0.5)]" size={32} />;
    if (index === 2) return <Medal className="text-amber-600 drop-shadow-[0_0_8px_rgba(180,83,9,0.5)]" size={28} />;
    return <Star className="text-blue-400" size={24} />;
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(customInput);
    if (!isNaN(val) && val > 0) {
      setTopCount(val);
      setIsCustom(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row items-center justify-between gap-6 no-print">
        <div className="flex flex-wrap items-center gap-4">
          {/* View Toggle */}
          <div className="flex bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
            <button
              onClick={() => setViewMode('podium')}
              className={cn(
                "px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                viewMode === 'podium' ? "bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20" : "text-[#8E9299] hover:text-white"
              )}
            >
              <Trophy size={14} /> Podium
            </button>
            <button
              onClick={() => setViewMode('versus')}
              className={cn(
                "px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                viewMode === 'versus' ? "bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20" : "text-[#8E9299] hover:text-white"
              )}
            >
              <Swords size={14} /> Versus
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={cn(
                "px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                viewMode === 'cards' ? "bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20" : "text-[#8E9299] hover:text-white"
              )}
            >
              <CreditCard size={14} /> Cards
            </button>
          </div>

          {/* Theme Toggle */}
          <div className="flex bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
            <button
              onClick={() => setThemeMode('epic')}
              className={cn(
                "px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                themeMode === 'epic' ? "bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20" : "text-[#8E9299] hover:text-white"
              )}
            >
              <Zap size={14} /> EPIC
            </button>
            <button
              onClick={() => setThemeMode('print')}
              className={cn(
                "px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                themeMode === 'print' ? "bg-white text-black shadow-lg shadow-white/20" : "text-[#8E9299] hover:text-white"
              )}
            >
              <Printer size={14} /> PRINT
            </button>
          </div>

          {/* Top Options */}
          {viewMode === 'podium' && (
            <div className="flex items-center gap-2 bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
              {[3, 5, 10].map(count => (
                <button
                  key={count}
                  onClick={() => {
                    setTopCount(count);
                    setIsCustom(false);
                  }}
                  className={cn(
                    "px-3 py-1.5 text-[10px] font-bold rounded transition-all",
                    (topCount === count && !isCustom) ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  {count}
                </button>
              ))}
              {isCustom ? (
                <form onSubmit={handleCustomSubmit} className="flex items-center gap-1">
                  <input 
                    type="number" 
                    value={customInput}
                    onChange={e => setCustomInput(e.target.value)}
                    className="w-12 bg-[#0A0A0A] border border-[#2A2B2F] rounded px-2 py-1 text-[10px] focus:outline-none focus:border-[#F27D26]"
                    autoFocus
                    onBlur={handleCustomSubmit}
                  />
                </form>
              ) : (
                <button
                  onClick={() => setIsCustom(true)}
                  className={cn(
                    "px-3 py-1.5 text-[10px] font-bold rounded transition-all",
                    ![3, 5, 10].includes(topCount) ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  Custom {![3, 5, 10].includes(topCount) && `(${topCount})`}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button 
            type="button"
            onClick={handleSaveToHistory}
            className="h-10 px-4 rounded-lg bg-green-500/10 hover:bg-green-500/20 text-green-400 font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 border border-green-500/20 transition-all shadow-lg shadow-green-950/20"
            title="Save these standings to History / Archive"
          >
            <History size={14} /> SAVE TO HISTORY
          </button>
          <button 
            onClick={() => window.open(window.location.href, '_blank')}
            className="h-10 px-4 rounded-lg bg-[#2A2B2F] text-white hover:bg-[#3A3B3F] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 border border-[#3A3B3F] transition-all"
            title="Open in new tab for better printing"
          >
            <ExternalLink size={14} /> NEW TAB
          </button>
          <Button variant="secondary" onClick={handlePrint} className="gap-2 h-10">
            <Printer size={16} /> PRINT
          </Button>
          <button
            type="button"
            onClick={() => setShowPrintEditModal(true)}
            className={cn(
              "h-10 px-4 rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 border transition-all",
              hasPrintOverrides
                ? "bg-[#F27D26]/15 hover:bg-[#F27D26]/25 text-[#F27D26] border-[#F27D26]/50 shadow-lg shadow-[#F27D26]/10"
                : "bg-[#151619] hover:bg-[#2A2B2F] text-white border-[#2A2B2F]"
            )}
            title="প্রিন্ট বা পোস্টারের জন্য সাময়িকভাবে নাম ও ছবি ইডিট করুন (মূল ডাটা পরিবর্তন হবে না)"
          >
            <Edit2 size={14} className="text-[#F27D26]" />
            {hasPrintOverrides ? 'EDIT PRINT •' : 'EDIT PRINT'}
          </button>
          
          <div className="flex bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]">
            <button
              onClick={() => handleShare('preview')}
              disabled={isCapturing}
              className={cn(
                "px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-1.5 disabled:opacity-60",
                "text-white hover:bg-[#2A2B2F]"
              )}
              title="Preview uncropped podium image"
            >
              <Eye size={14} className="text-[#F27D26]" /> IMAGE
            </button>
            <button
              onClick={() => handleShare('share')}
              disabled={isCapturing}
              className={cn(
                "px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
              )}
              title="Share to social apps"
            >
              <Share2 size={14} /> SHARE
            </button>
            <button
              onClick={() => handleShare('download')}
              disabled={isCapturing}
              className={cn(
                "px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
              )}
              title="Download high-quality image"
            >
              <Download size={14} /> SAVE
            </button>
            <button
              onClick={() => handleShare('copy')}
              disabled={isCapturing}
              className={cn(
                "px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-all flex items-center gap-2",
                "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
              )}
              title="Copy to clipboard"
            >
              <CheckSquare size={14} /> COPY
            </button>
          </div>
        </div>
      </div>

      {hasPrintOverrides && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#F27D26]/10 border border-[#F27D26]/30 text-xs">
          <div className="flex items-center gap-2 text-[#F5B98A]">
            <Edit2 size={14} className="text-[#F27D26] shrink-0" />
            <span>
              <strong className="text-white">সাময়িক প্রিন্ট ইডিট চালু আছে</strong> — আসল ডাটাবেস পরিবর্তন হয়নি। পরের বার ওপেন করলে আবার আসল নাম ও ছবি দেখাবে।
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPrintEditModal(true)}
              className="px-3 py-1 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-[10px] uppercase tracking-wider"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={resetPrintOverrides}
              className="px-3 py-1 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1"
            >
              <RefreshCw size={11} /> Reset
            </button>
          </div>
        </div>
      )}

      {/* 5 A4 Poster Template Selector Strip (Podium View only) */}
      {viewMode === 'podium' && (
        <div className="no-print space-y-3 bg-[#151619] border border-[#2A2B2F] rounded-2xl p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                A4 পোস্টার টেমপ্লেট (৫টি ডিজাইন)
              </h3>
              <p className="text-[11px] text-[#8E9299]">
                যেকোনো ডিজাইনে ক্লিক করলে সরাসরি A4 প্রিন্ট প্রিভিউ দেখাবে।
              </p>
            </div>
            <div className="flex bg-[#0A0A0A] p-1 rounded-lg border border-[#2A2B2F]">
              <button
                type="button"
                onClick={() => setPodiumDisplayMode('poster')}
                className={cn(
                  "px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-colors whitespace-nowrap",
                  podiumDisplayMode === 'poster' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                )}
              >
                A4 Poster
              </button>
              <button
                type="button"
                onClick={() => setPodiumDisplayMode('interactive')}
                className={cn(
                  "px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-md transition-colors whitespace-nowrap",
                  podiumDisplayMode === 'interactive' ? "bg-[#2A2B2F] text-white" : "text-[#8E9299] hover:text-white"
                )}
              >
                Interactive
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {PODIUM_TEMPLATES.map(tpl => {
              const isSelected = posterTemplate === tpl.id && podiumDisplayMode === 'poster';
              const swatches = themeMode === 'print' ? tpl.swatchPrint : tpl.swatchDark;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl.id)}
                  className={cn(
                    "text-left rounded-xl border p-2.5 transition-all flex flex-col gap-1.5",
                    isSelected
                      ? "bg-[#F27D26]/12 border-[#F27D26] shadow-lg shadow-[#F27D26]/10"
                      : "bg-[#0A0A0A] border-[#2A2B2F] hover:border-[#4A4C52]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3.5 h-3.5 rounded-sm border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {isSelected && <Check size={13} className="text-[#F27D26] shrink-0" />}
                  </div>
                  <p className={cn("text-xs font-bold leading-tight", isSelected ? "text-white" : "text-[#E5E7EB]")}>
                    {tpl.nameBn}
                  </p>
                  <p className="text-[10px] text-[#8E9299] leading-snug line-clamp-2">
                    {tpl.descBn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <CaptureModal isCapturing={isCapturing} />

      {/* Dedicated Full-Bleed A4 Portrait Print Sheet */}
      {a4PrintUrl && (
        <div className="podium-a4-print-sheet">
          <img src={a4PrintUrl} alt={`${displayTournamentName} A4 Poster`} />
        </div>
      )}

      {/* Toast Feedback */}
      {podiumToast && (
        <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border bg-[#102016] border-green-500/40 text-green-300 shadow-2xl text-xs font-bold flex items-center gap-2">
          <Check size={14} /> {podiumToast}
        </div>
      )}

      {/* Live A4 Poster Preview Stage (WYSIWYG for the 5 templates) */}
      {viewMode === 'podium' && podiumDisplayMode === 'poster' ? (
        <div className="no-print flex flex-col items-center gap-4">
          <div className="w-full max-w-[760px] aspect-[210/297] rounded-2xl border border-[#2A2B2F] bg-[#151619] shadow-2xl overflow-hidden relative flex items-center justify-center">
            {livePosterState?.url ? (
              <img
                src={livePosterState.url}
                alt={`${displayTournamentName} — ${PODIUM_TEMPLATES.find(t => t.id === posterTemplate)?.name} A4 Poster`}
                className={cn(
                  "w-full h-full object-contain transition-opacity duration-200",
                  isLivePosterLoading ? "opacity-60" : "opacity-100"
                )}
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-[#8E9299] text-xs font-mono">
                <RefreshCw size={22} className="animate-spin text-[#F27D26]" />
                <span>A4 পোস্টার তৈরি হচ্ছে...</span>
              </div>
            )}
            {isLivePosterLoading && livePosterState?.url && (
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/75 border border-white/10 text-[10px] font-mono text-white flex items-center gap-1.5">
                <RefreshCw size={11} className="animate-spin text-[#F27D26]" />
                Updating...
              </div>
            )}
          </div>
          <p className="text-[11px] text-[#8E9299] text-center">
            সঠিক A4 সাইজ (210 × 297 mm, 300 DPI) · ছবি সরাসরি আপলোড/ক্রপ করতে উপরে <strong className="text-white">Interactive</strong> বাটনে ক্লিক করুন, আর প্রিন্টের জন্য সাময়িক নাম/ছবি বদলাতে <strong className="text-[#F27D26]">EDIT PRINT</strong> ব্যবহার করুন।
          </p>
        </div>
      ) : (
      <div ref={podiumRef} className={cn(
        "print-area p-4 lg:p-8 rounded-3xl border transition-colors duration-500 relative overflow-hidden",
        themeMode === 'print' ? "bg-white border-gray-200" : "bg-[#0A0A0A] border-[#2A2B2F]/50"
      )}>
        {/* Background Effects */}
        {themeMode === 'epic' && (
          <div className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-20">
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-yellow-500/20 blur-[120px] rounded-full" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#F27D26]/20 blur-[120px] rounded-full" />
          </div>
        )}

        <AnimatePresence mode="wait">
          {viewMode === 'cards' ? (
            <motion.div 
              key="cards-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-12 relative z-10"
            >
              {/* Header */}
              <div className="text-center mb-12 no-print">
                <h2 className={cn(
                  "text-4xl font-black uppercase italic tracking-tighter mb-2",
                  themeMode === 'print' ? "text-black" : "text-white"
                )}>
                  Hero Cards
                </h2>
                <p className="text-[#8E9299] text-[10px] font-mono uppercase tracking-[0.3em]">Individual tournament stats for every participant</p>
              </div>

              {selectedCardPlayerId ? (
                <div className="relative z-10">
                   <div className="text-center mb-12">
                      <h2 className={cn(
                        "text-5xl font-black uppercase italic tracking-tighter mb-2",
                        themeMode === 'print' ? "text-black" : "text-white"
                      )}>
                        Hero Card
                      </h2>
                      <div className="flex items-center justify-center gap-4">
                        <div className={cn("h-[1px] w-12 bg-gradient-to-r", themeMode === 'print' ? "from-transparent to-black" : "from-transparent to-[#F27D26]")} />
                        <span className={cn(
                          "text-xs font-mono uppercase tracking-[0.4em] font-bold",
                          themeMode === 'print' ? "text-gray-600" : "text-[#F27D26]"
                        )}>{displayTournamentName}</span>
                        <div className={cn("h-[1px] w-12 bg-gradient-to-l", themeMode === 'print' ? "from-transparent to-black" : "from-transparent to-[#F27D26]")} />
                      </div>
                   </div>

                   <div className="max-w-md mx-auto">
                      <div className="flex justify-between items-center mb-6 no-print">
                         <button 
                           onClick={() => setSelectedCardPlayerId(null)}
                           className="flex items-center gap-2 text-[#8E9299] hover:text-white text-[10px] font-black uppercase tracking-widest"
                         >
                           <ArrowLeft size={16} /> Back to Players
                         </button>
                         <div className="flex gap-2">
                           <Button variant="secondary" onClick={() => handleShare('share')} className="h-9 px-4 text-[9px] uppercase font-black">
                              Share Card
                           </Button>
                         </div>
                      </div>
                      
                      <div className="flex justify-center">
                        {(() => {
                          const realCardPlayer = players.find(p => p.id === selectedCardPlayerId)!;
                          const realCardStats = getPlayerStats(realCardPlayer);
                          const cardDisplayName = getDisplayName(realCardStats.id, realCardStats.name);
                          return (
                            <HeroCard 
                              player={{ ...realCardStats, name: cardDisplayName }} 
                              index={allStats.findIndex(s => s.id === selectedCardPlayerId)} 
                              image={getDisplayImage(realCardStats.id, realCardStats.name)} 
                              clubPlayer={clubInfo[realCardPlayer.name.toLowerCase()]}
                              onImageUpload={(e) => handleImageUpload(selectedCardPlayerId, e)}
                              onImageRemove={(e) => handleRemoveImage(selectedCardPlayerId, e)}
                              getRankColor={getRankColor}
                              getRankIcon={getRankIcon}
                              heroTitle={getHeroTitle(allStats.find(s => s.id === selectedCardPlayerId), -1)}
                              isCapturing={isCapturing}
                              themeMode={themeMode}
                              tournament={{ ...tournament, name: displayTournamentName }}
                            />
                          );
                        })()}
                      </div>
                   </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 no-print">
                   {allStats.map((p, idx) => {
                     const pDisplayName = getDisplayName(p.id, p.name);
                     return (
                     <button
                        key={p.id}
                        onClick={() => setSelectedCardPlayerId(p.id)}
                        className="group bg-[#151619] border border-[#2A2B2F] hover:border-[#F27D26] p-4 rounded-xl transition-all text-left relative overflow-hidden"
                     >
                        <div className="absolute top-0 right-0 p-2 opacity-20 group-hover:opacity-100 transition-opacity">
                           <Trophy size={16} className={cn(idx < 3 ? "text-yellow-500" : "text-[#8E9299]")} />
                        </div>
                        <div className="flex items-center gap-3">
                           <div className="w-10 h-10 bg-[#0A0A0A] rounded-lg border border-[#2A2B2F] flex items-center justify-center text-[#F27D26] font-black italic shrink-0">
                              {pDisplayName.charAt(0)}
                           </div>
                           <div className="min-w-0">
                              <h4 className="text-sm font-black text-white uppercase italic tracking-tighter truncate group-hover:text-[#F27D26] transition-colors">{pDisplayName}</h4>
                              <p className="text-[8px] text-[#8E9299] font-mono uppercase tracking-widest">Rank #{idx + 1}</p>
                           </div>
                        </div>
                        <div className="mt-4 grid grid-cols-3 gap-2">
                           <div className="text-center bg-[#0A0A0A] p-1.5 rounded-lg border border-[#2A2B2F]">
                              <p className="text-[7px] text-[#8E9299] uppercase font-bold">WINS</p>
                              <p className="text-xs font-black text-white">{p.wins}</p>
                           </div>
                           <div className="text-center bg-[#0A0A0A] p-1.5 rounded-lg border border-[#2A2B2F]">
                              <p className="text-[7px] text-[#8E9299] uppercase font-bold">RATE</p>
                              <p className="text-xs font-black text-white">{p.winRate}%</p>
                           </div>
                           <div className="text-center bg-[#0A0A0A] p-1.5 rounded-lg border border-[#2A2B2F]">
                              <p className="text-[7px] text-[#8E9299] uppercase font-bold">STREAK</p>
                              <p className="text-xs font-black text-white">{p.maxStreak}</p>
                           </div>
                        </div>
                        <div className="mt-3 flex items-center justify-center text-[8px] font-black uppercase tracking-[0.2em] text-[#F27D26] opacity-0 group-hover:opacity-100 transition-opacity">
                           Generate Epic Card <ChevronRight size={10} className="ml-1" />
                        </div>
                     </button>
                     );
                   })}
                </div>
              )}
            </motion.div>
          ) : viewMode === 'podium' ? (
            <motion.div 
              key="podium-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative z-10"
            >
              {/* Header for Image */}
              <div className="text-center mb-12">
                <h2 className={cn(
                  "text-5xl font-black uppercase italic tracking-tighter mb-2 drop-shadow-2xl",
                  themeMode === 'print' ? "text-black" : "text-white"
                )}>
                  {displayTournamentName}
                </h2>
                <div className="flex items-center justify-center gap-4">
                  <div className={cn("h-[1px] w-12 bg-gradient-to-r", themeMode === 'print' ? "from-transparent to-black" : "from-transparent to-[#F27D26]")} />
                  <span className={cn(
                    "text-xs font-mono uppercase tracking-[0.4em] font-bold",
                    themeMode === 'print' ? "text-gray-600" : "text-[#F27D26]"
                  )}>Hall of Fame</span>
                  <div className={cn("h-[1px] w-12 bg-gradient-to-l", themeMode === 'print' ? "from-transparent to-black" : "from-transparent to-[#F27D26]")} />
                </div>
              </div>

              <div className="flex flex-col md:flex-row items-stretch md:items-end justify-center gap-6 lg:gap-10 pt-12 pb-6 px-1 lg:px-4">
                {(() => {
                  const topThree = [
                    podiumStats[1] || null, // Rank 2
                    podiumStats[0] || null, // Rank 1
                    podiumStats[2] || null, // Rank 3
                  ];

                  return topThree.map((player, idx) => {
                    const isRank1 = idx === 1;
                    const isRank2 = idx === 0;
                    const isRank3 = idx === 2;
                    const actualRank = isRank1 ? 0 : isRank2 ? 1 : 2;

                    if (!player && actualRank >= podiumStats.length) {
                      return (
                        <div 
                          key={`empty-step-${idx}`}
                          className={cn(
                            "flex-1 flex flex-col items-center justify-end transition-all duration-300 relative min-w-[200px]",
                            isRank1 ? "order-1 md:order-2" : isRank2 ? "order-2 md:order-1" : "order-3 md:order-3"
                          )}
                        >
                          <div className="w-20 h-20 md:w-24 md:h-24 rounded-full border-2 border-dashed border-zinc-700/40 flex items-center justify-center text-zinc-600/30 mb-4 bg-zinc-950/20">
                            <Users size={32} />
                          </div>
                          <div className={cn(
                            "w-full rounded-2xl border border-dashed text-center flex flex-col justify-center items-center p-5 mb-4",
                            isRank1 ? "h-52 bg-zinc-950/10 border-zinc-800/20" : isRank2 ? "h-40 bg-zinc-950/10 border-zinc-800/20" : "h-32 bg-zinc-950/10 border-zinc-800/20"
                          )}>
                            <span className="text-3xl font-black text-zinc-800/30 font-mono">#{actualRank + 1}</span>
                            <span className="text-[9px] uppercase tracking-widest text-zinc-600/30 font-black mt-1">Awaiting</span>
                          </div>
                        </div>
                      );
                    }

                    if (!player) return null;

                    const playerDisplayName = getDisplayName(player.id, player.name);
                    const playerImg = getDisplayImage(player.id, player.name);
                    const cPlayer = clubInfo[player.name.toLowerCase()];
                    
                    let pedestalHeight = "min-h-[12rem] md:min-h-[14rem]"; // Silver
                    let borderStyle = "border-slate-400/20 shadow-slate-400/5";
                    let bgGradient = "from-zinc-900/40 via-[#151619]/95 to-zinc-950";
                    let stepName = "2nd Place";
                    let ringColor = "ring-slate-400/40 border-slate-400";
                    let ribbonBg = "bg-slate-400 text-black";

                    if (isRank1) {
                      pedestalHeight = "min-h-[14rem] md:min-h-[16.5rem]"; // Gold
                      borderStyle = "border-yellow-500/30 shadow-yellow-500/10";
                      bgGradient = "from-yellow-950/25 via-[#151619]/95 to-zinc-950";
                      stepName = "Champion";
                      ringColor = "ring-yellow-400/50 border-yellow-400";
                      ribbonBg = "bg-gradient-to-r from-yellow-500 to-yellow-400 text-black font-black";
                    } else if (isRank3) {
                      pedestalHeight = "min-h-[11rem] md:min-h-[12.5rem]"; // Bronze
                      borderStyle = "border-amber-700/20 shadow-amber-700/5";
                      bgGradient = "from-amber-950/15 via-[#151619]/95 to-zinc-950";
                      stepName = "3rd Place";
                      ringColor = "ring-amber-700/40 border-amber-700";
                      ribbonBg = "bg-amber-700 text-white";
                    }

                    if (themeMode === 'print') {
                      bgGradient = "from-gray-50 to-gray-200";
                      borderStyle = "border-gray-400 shadow-none";
                      ringColor = "ring-gray-300 border-black";
                      ribbonBg = "bg-black text-white";
                    }

                    return (
                      <div 
                        key={player.id}
                        className={cn(
                          "flex-1 flex flex-col items-center justify-end transition-all duration-300 relative group/unit min-w-[200px]",
                          isRank1 ? "order-1 md:order-2 scale-100 md:scale-105 z-10" : isRank2 ? "order-2 md:order-1 scale-95" : "order-3 md:order-3 scale-90"
                        )}
                      >
                        {isRank1 && themeMode === 'epic' && (
                          <div className="absolute top-1/4 bottom-0 left-4 right-4 bg-gradient-to-r from-yellow-400 via-yellow-200 to-yellow-600 rounded-2xl blur-[24px] opacity-10 animate-pulse pointer-events-none" />
                        )}

                        <div className="relative mb-8 cursor-pointer group/avatar">
                          {isRank1 && themeMode === 'epic' && (
                            <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 animate-bounce-slow">
                              <Trophy size={28} className="text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]" />
                            </div>
                          )}
                          
                          <div className={cn(
                            "w-24 h-24 md:w-32 md:h-32 rounded-full overflow-hidden border-4 ring-8 shadow-2xl relative transition-transform duration-300",
                            !isCapturing && "group-hover/avatar:scale-105",
                            themeMode === 'print' ? "ring-gray-100 border-black" : cn("ring-[#151619]/50", ringColor)
                          )}>
                            {playerImg ? (
                              <img 
                                src={playerImg} 
                                alt={playerDisplayName} 
                                className="w-full h-full object-cover object-top"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className={cn(
                                "w-full h-full flex flex-col items-center justify-center text-xs font-black italic",
                                themeMode === 'print' ? "bg-gray-100 text-gray-500" : "bg-gradient-to-b from-[#151619] to-zinc-950 text-[#8E9299] group-hover/avatar:text-[#F27D26]"
                              )}>
                                <span className="text-3xl font-black mb-1">{playerDisplayName.charAt(0)}</span>
                                <span className="text-[7px] tracking-widest uppercase opacity-60">PORTRAIT</span>
                              </div>
                            )}

                            {!isCapturing && themeMode !== 'print' && (
                              <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity z-10">
                                <input 
                                  type="file" 
                                  accept="image/*" 
                                  className="absolute inset-0 opacity-0 cursor-pointer" 
                                  onChange={(e) => handleImageUpload(player.id, e)}
                                />
                                <Camera size={18} className="text-white mb-0.5" />
                                <span className="text-[8px] font-black uppercase text-white tracking-widest">{playerImg ? 'Change' : 'Upload'}</span>
                              </div>
                            )}
                          </div>

                          <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 z-20">
                            <div className={cn("px-4 py-1 rounded-full font-black text-[9px] uppercase tracking-wider shadow-lg flex items-center gap-1 border border-white/10 whitespace-nowrap", ribbonBg)}>
                              {stepName}
                            </div>
                          </div>
                        </div>

                        {/* Pedestal block structure */}
                        <div className={cn(
                          "w-full rounded-2xl border-2 p-5 text-center flex flex-col justify-between overflow-hidden relative transition-all duration-300",
                          themeMode === 'print' ? "bg-gray-50 border-black text-black" : "bg-zinc-950/40 text-white hover:border-[#F27D26]/40",
                          bgGradient,
                          borderStyle,
                          pedestalHeight
                        )}>
                          <div className={cn(
                            "absolute -bottom-6 -right-4 font-black italic font-mono opacity-5 text-8xl md:text-9xl pointer-events-none tracking-tighter uppercase select-none",
                            themeMode === 'print' ? "text-black" : "text-white"
                          )}>
                            #{actualRank + 1}
                          </div>

                          <div className="relative z-10 flex flex-col items-center w-full px-1">
                            <h3 className={cn(
                              "font-black uppercase italic tracking-tight mb-1 max-w-full text-center",
                              getAdaptiveNameClass(playerDisplayName, 'pedestal'),
                              themeMode === 'print' ? "text-black" : "text-white group-hover/unit:text-[#F27D26] transition-colors"
                            )}>
                              {playerDisplayName}
                            </h3>

                            {cPlayer?.group && (
                              <span className={cn(
                                "inline-block text-[8px] font-bold px-2 py-0.5 rounded uppercase tracking-wider border mb-2",
                                themeMode === 'print' ? "bg-white border-gray-300 text-gray-700" : "bg-[#F27D26]/10 border-[#F27D26]/20 text-[#F27D26]"
                              )}>
                                {cPlayer.group}
                              </span>
                            )}

                            {/* Heroic Line - Clean and non-crowded */}
                            {themeMode !== 'print' && (
                              <p className={cn(
                                "text-[9.5px] font-black italic uppercase tracking-wider mt-1 drop-shadow-sm font-display",
                                isRank1 
                                  ? "text-yellow-400/90" 
                                  : isRank2 
                                    ? "text-slate-300/90" 
                                    : "text-amber-600/90"
                              )}>
                                {isRank1 
                                  ? "⚡ Absolute Champion" 
                                  : isRank2 
                                    ? "🛡️ Elite Challenger" 
                                    : "🔥 Unyielding Force"
                                }
                              </p>
                            )}
                          </div>

                           <div className={cn(
                            "grid grid-cols-3 gap-y-2 gap-x-0.5 p-2 rounded-xl mt-auto relative z-10",
                            themeMode === 'print' ? "bg-white border border-gray-300" : "bg-[#151619]/80 border border-[#2A2B2F]/60"
                          )}>
                            {/* Row 1 */}
                            <div className="text-center">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>MP</p>
                              <p className="text-[9.5px] md:text-xs font-black text-[#F27D26]">{player.score}</p>
                            </div>
                            <div className="text-center border-l border-zinc-800/60">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>SD</p>
                              <p className={cn("text-[9.5px] md:text-xs font-black font-mono", player.pointsDiff > 0 ? "text-green-400" : player.pointsDiff < 0 ? "text-red-400" : "text-zinc-400")}>
                                {player.pointsDiff > 0 ? `+${player.pointsDiff}` : player.pointsDiff}
                              </p>
                            </div>
                            <div className="text-center border-l border-zinc-800/60">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>RPD</p>
                              <p className={cn("text-[9.5px] md:text-xs font-black font-mono text-teal-400")}>
                                {player.rallyPointsDiff > 0 ? `+${player.rallyPointsDiff}` : player.rallyPointsDiff}
                              </p>
                            </div>

                            {/* Row 2 */}
                            <div className="text-center pt-1 border-t border-zinc-800/40">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>W/L</p>
                              <p className="text-[9.5px] md:text-xs font-black text-green-500">{player.wins}-{player.losses}</p>
                            </div>
                            <div className="text-center pt-1 border-t border-l border-[#2A2B2F]/60">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>RPS</p>
                              <p className="text-[9.5px] md:text-xs font-black text-purple-400">{player.rallyPointsFor}</p>
                            </div>
                            <div className="text-center pt-1 border-t border-l border-[#2A2B2F]/60">
                              <p className={cn("text-[7px] font-bold uppercase tracking-tighter mb-0.5", themeMode === 'print' ? "text-gray-500" : "text-zinc-500")}>STK</p>
                              <p className="text-[9.5px] md:text-xs font-black text-amber-500">{player.maxStreak}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Runners-up / Contenders table list below physical block */}
              {podiumStats.slice(3).length > 0 && (
                <div className="mt-12 no-print">
                  <div className="text-center mb-6">
                    <h3 className={cn(
                      "text-[10px] font-mono uppercase tracking-[0.3em] font-bold",
                      themeMode === 'print' ? "text-gray-600" : "text-[#8E9299]"
                    )}>
                      Runner-up Finalists (Ranks #4 - #{podiumStats.length})
                    </h3>
                  </div>
                  
                  <div className={cn(
                    "max-w-2xl mx-auto rounded-xl border overflow-hidden",
                    themeMode === 'print' ? "bg-white border-gray-300" : "bg-[#151619]/40 border-[#2A2B2F]/50"
                  )}>
                    <div className="divide-y divide-[#2A2B2F]/30">
                      {podiumStats.slice(3).map((p, idx) => {
                        const actualRank = idx + 4;
                        const rDisplayName = getDisplayName(p.id, p.name);
                        const rImg = getDisplayImage(p.id, p.name);
                        return (
                          <div 
                            key={p.id}
                            className={cn(
                              "flex items-center justify-between px-5 py-3.5 transition-colors",
                              themeMode === 'print' ? "hover:bg-gray-50" : "hover:bg-white/5"
                            )}
                          >
                            <div className="flex items-center gap-4">
                              <span className={cn(
                                "font-mono font-black italic text-xs w-6",
                                themeMode === 'print' ? "text-black" : "text-zinc-500"
                              )}>
                                #{actualRank}
                              </span>

                              <div className={cn(
                                "w-8 h-8 rounded-full overflow-hidden border shrink-0",
                                themeMode === 'print' ? "border-gray-200" : "border-[#2A2B2F]"
                              )}>
                                {rImg ? (
                                  <img src={rImg} alt={rDisplayName} className="w-full h-full object-cover object-top" referrerPolicy="no-referrer" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-500 text-[10px] font-black italic">
                                    {rDisplayName.charAt(0)}
                                  </div>
                                )}
                              </div>

                              <div>
                                <h4 className={cn("text-xs md:text-sm font-black uppercase tracking-tight", themeMode === 'print' ? "text-black" : "text-white")}>
                                  {rDisplayName}
                                </h4>
                                {clubInfo[p.name.toLowerCase()]?.group && (
                                  <p className="text-[7.5px] uppercase font-bold tracking-widest text-[#F27D26] mt-0.5">
                                    {clubInfo[p.name.toLowerCase()].group}
                                  </p>
                                )}
                              </div>
                            </div>

                             <div className="flex items-center gap-3 md:gap-5">
                              <div className="text-right">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">W/L</p>
                                <p className="text-xs font-black text-green-500">{p.wins}-{p.losses}</p>
                              </div>
                              <div className="text-right border-l pl-3 md:pl-4 border-zinc-800/40">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">MP</p>
                                <p className="text-xs font-black text-[#F27D26]">{p.score}</p>
                              </div>
                              <div className="text-right border-l pl-3 md:pl-4 border-zinc-800/40">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">SD</p>
                                <p className={cn("text-xs font-black font-mono", p.pointsDiff > 0 ? "text-green-400" : p.pointsDiff < 0 ? "text-red-400" : "text-zinc-400")}>
                                  {p.pointsDiff > 0 ? `+${p.pointsDiff}` : p.pointsDiff}
                                </p>
                              </div>
                              <div className="text-right border-l pl-3 md:pl-4 border-zinc-800/40">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">RPD</p>
                                <p className="text-xs font-black font-mono text-teal-400">
                                  {p.rallyPointsDiff > 0 ? `+${p.rallyPointsDiff}` : p.rallyPointsDiff}
                                </p>
                              </div>
                              <div className="text-right border-l pl-3 md:pl-4 border-zinc-800/40">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">RPS</p>
                                <p className="text-xs font-black text-purple-400">{p.rallyPointsFor}</p>
                              </div>
                              <div className="text-right border-l pl-3 md:pl-4 border-zinc-800/40">
                                <p className="text-[7px] text-zinc-500 uppercase tracking-wider font-bold">STK</p>
                                <p className="text-xs font-black text-amber-500">{p.maxStreak}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Immersive American Doubles Showcase & Essential Standings Table (all formats) */}
              {((isAmericanDoubles && podiumPartnerships.length > 0) || allStats.length > 0) && (
                <div className="mt-14 space-y-8">
                  {/* Best Performing Duos Showcase (American Doubles only) */}
                  {isAmericanDoubles && podiumPartnerships.length > 0 && (() => {
                    const bestDuo = podiumPartnerships[0];
                    const bestP1Name = getDisplayName(bestDuo.p1Id ?? 0, bestDuo.p1Name);
                    const bestP2Name = getDisplayName(bestDuo.p2Id ?? 0, bestDuo.p2Name);
                    const bestP1Img = getDisplayImage(bestDuo.p1Id ?? 0, bestDuo.p1Name);
                    const bestP2Img = getDisplayImage(bestDuo.p2Id ?? 0, bestDuo.p2Name);
                    const remainingDuos = podiumPartnerships.slice(1);
                    const isPrint = themeMode === 'print';

                    return (
                      <div className="space-y-5">
                        <div className="text-center space-y-1">
                          <p className={cn(
                            "text-[11px] font-mono uppercase tracking-[0.25em] font-bold",
                            isPrint ? "text-amber-700" : "text-[#F27D26]"
                          )}>
                            American Doubles Showcase
                          </p>
                          <h3 className={cn(
                            "text-2xl sm:text-3xl font-black tracking-tight",
                            isPrint ? "text-black" : "text-white"
                          )}>
                            Best Performing Duos
                          </h3>
                          <p className={cn(
                            "text-xs",
                            isPrint ? "text-gray-600" : "text-[#8E9299]"
                          )}>
                            Ranked by Wins · Win% · {partnershipRankingMode === 'sd_first' ? 'Set Diff First' : 'Rally Diff First'}
                          </p>
                        </div>

                        {/* #1 Champion Duo Immersive Spotlight */}
                        <div className={cn(
                          "relative rounded-3xl border-2 p-6 sm:p-8 overflow-hidden transition-colors",
                          isPrint
                            ? "bg-amber-50/70 border-amber-500 text-black"
                            : "bg-gradient-to-br from-yellow-500/15 via-[#151619] to-[#F27D26]/12 border-yellow-400/50 text-white shadow-2xl shadow-yellow-500/5"
                        )}>
                          {!isPrint && (
                            <div className="pointer-events-none absolute -top-24 left-1/4 w-72 h-72 rounded-full bg-yellow-400/10 blur-[90px]" />
                          )}
                          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-8">
                            {/* Dual Portrait Lockup */}
                            <div className="flex items-center justify-center shrink-0">
                              <div className="relative flex items-center">
                                <div className={cn(
                                  "w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full overflow-hidden border-4 shadow-xl relative z-10",
                                  isPrint ? "border-amber-600 bg-gray-100" : "border-yellow-400 bg-[#0A0A0A]"
                                )}>
                                  {bestP1Img ? (
                                    <img
                                      src={bestP1Img}
                                      alt={bestP1Name}
                                      className="w-full h-full object-cover object-top"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <div className={cn(
                                      "w-full h-full flex items-center justify-center text-3xl sm:text-4xl font-black italic",
                                      isPrint ? "text-amber-800" : "text-yellow-400"
                                    )}>
                                      {bestP1Name.charAt(0)}
                                    </div>
                                  )}
                                </div>

                                <div className={cn(
                                  "relative z-20 -mx-3 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center border-4 font-black text-lg shadow-lg",
                                  isPrint
                                    ? "bg-amber-500 border-amber-50 text-white"
                                    : "bg-yellow-400 border-[#151619] text-black"
                                )}>
                                  +
                                </div>

                                <div className={cn(
                                  "w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full overflow-hidden border-4 shadow-xl relative z-10",
                                  isPrint ? "border-amber-600 bg-gray-100" : "border-yellow-400 bg-[#0A0A0A]"
                                )}>
                                  {bestP2Img ? (
                                    <img
                                      src={bestP2Img}
                                      alt={bestP2Name}
                                      className="w-full h-full object-cover object-top"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <div className={cn(
                                      "w-full h-full flex items-center justify-center text-3xl sm:text-4xl font-black italic",
                                      isPrint ? "text-amber-800" : "text-yellow-400"
                                    )}>
                                      {bestP2Name.charAt(0)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Champion Duo Identity */}
                            <div className="flex-1 min-w-0 text-center lg:text-left space-y-2">
                              <div className={cn(
                                "inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest",
                                isPrint ? "text-amber-800" : "text-yellow-400"
                              )}>
                                <Trophy size={14} />
                                <span>Champion Duo · #1 Best Partnership</span>
                                {bestDuo.isMutualBest && (
                                  <span className={isPrint ? "text-amber-700" : "text-[#F27D26]"}>· Mutual Best</span>
                                )}
                              </div>
                              <h4 className={cn(
                                "font-black tracking-tight leading-tight break-words",
                                getAdaptiveNameClass(`${bestP1Name} + ${bestP2Name}`, 'summary'),
                                isPrint ? "text-black" : "text-white"
                              )}>
                                {bestP1Name}{' '}
                                <span className={isPrint ? "text-amber-600" : "text-yellow-400"}>+</span>{' '}
                                {bestP2Name}
                              </h4>
                              <p className={cn(
                                "text-xs font-mono tabular-nums",
                                isPrint ? "text-gray-700" : "text-[#A1A5AC]"
                              )}>
                                Synergy {bestDuo.synergyRating}/100
                                {bestDuo.chemistryLift !== undefined && (
                                  <> · Lift {bestDuo.chemistryLift > 0 ? `+${bestDuo.chemistryLift}` : bestDuo.chemistryLift}</>
                                )}
                                {bestDuo.pointSharePct !== undefined && (
                                  <> · Point Share {bestDuo.pointSharePct.toFixed(1)}%</>
                                )}
                                {bestDuo.cleanSweeps > 0 && (
                                  <> · {bestDuo.cleanSweeps} Clean Sweep</>
                                )}
                              </p>
                            </div>

                            {/* 4 Essential Metrics Strip */}
                            <div className={cn(
                              "grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 rounded-2xl border divide-y sm:divide-y-0 sm:divide-x lg:divide-y lg:divide-x-0 xl:divide-y-0 xl:divide-x shrink-0",
                              isPrint
                                ? "bg-white border-amber-300 divide-amber-200"
                                : "bg-[#0A0A0A]/80 border-[#2A2B2F] divide-[#2A2B2F]"
                            )}>
                              <div className="px-4 py-3 text-center">
                                <p className={cn("text-[10px] font-mono uppercase tracking-wider", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Record</p>
                                <p className={cn("text-lg font-black font-mono tabular-nums mt-0.5", isPrint ? "text-emerald-700" : "text-emerald-400")}>
                                  {bestDuo.wins}W-{bestDuo.losses}L
                                </p>
                                <p className={cn("text-[10px] font-mono tabular-nums", isPrint ? "text-gray-600" : "text-[#8E9299]")}>
                                  {bestDuo.winRate}% Win
                                </p>
                              </div>
                              <div className="px-4 py-3 text-center">
                                <p className={cn("text-[10px] font-mono uppercase tracking-wider", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Sets</p>
                                <p className={cn("text-lg font-black font-mono tabular-nums mt-0.5", isPrint ? "text-black" : "text-white")}>
                                  {bestDuo.setsFor}-{bestDuo.setsAgainst}
                                </p>
                                <p className={cn("text-[10px] font-mono tabular-nums", bestDuo.setDiff >= 0 ? (isPrint ? "text-emerald-700" : "text-emerald-400") : "text-rose-400")}>
                                  SD {bestDuo.setDiff > 0 ? `+${bestDuo.setDiff}` : bestDuo.setDiff}
                                </p>
                              </div>
                              <div className="px-4 py-3 text-center">
                                <p className={cn("text-[10px] font-mono uppercase tracking-wider", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Rally Diff</p>
                                <p className={cn("text-lg font-black font-mono tabular-nums mt-0.5", bestDuo.rallyDiff >= 0 ? (isPrint ? "text-teal-700" : "text-teal-400") : "text-rose-400")}>
                                  {bestDuo.rallyDiff > 0 ? `+${bestDuo.rallyDiff}` : bestDuo.rallyDiff}
                                </p>
                                <p className={cn("text-[10px] font-mono tabular-nums", isPrint ? "text-gray-600" : "text-[#8E9299]")}>
                                  {bestDuo.rallyFor}-{bestDuo.rallyAgainst}
                                </p>
                              </div>
                              <div className="px-4 py-3 text-center">
                                <p className={cn("text-[10px] font-mono uppercase tracking-wider", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Synergy</p>
                                <p className={cn("text-lg font-black font-mono tabular-nums mt-0.5", isPrint ? "text-amber-700" : "text-amber-400")}>
                                  {bestDuo.synergyRating}
                                </p>
                                <p className={cn("text-[10px] font-mono", isPrint ? "text-gray-600" : "text-[#8E9299]")}>
                                  out of 100
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Runner-Up & Other Duos */}
                        {remainingDuos.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {remainingDuos.map((duo, idx) => {
                              const dP1Name = getDisplayName(duo.p1Id ?? 0, duo.p1Name);
                              const dP2Name = getDisplayName(duo.p2Id ?? 0, duo.p2Name);
                              const dP1Img = getDisplayImage(duo.p1Id ?? 0, duo.p1Name);
                              const dP2Img = getDisplayImage(duo.p2Id ?? 0, duo.p2Name);
                              const isRunnerUp = idx === 0;

                              return (
                                <div
                                  key={`${duo.p1Id ?? duo.p1Name}-${duo.p2Id ?? duo.p2Name}`}
                                  className={cn(
                                    "rounded-2xl border p-4 flex items-center gap-4 transition-colors",
                                    isRunnerUp
                                      ? isPrint
                                        ? "bg-slate-50 border-slate-400 text-black"
                                        : "bg-gradient-to-br from-slate-400/10 via-[#151619] to-[#0A0A0A] border-slate-400/35 text-white"
                                      : isPrint
                                        ? "bg-white border-gray-200 text-black"
                                        : "bg-[#151619] border-[#2A2B2F] text-white"
                                  )}
                                >
                                  <div className="flex items-center shrink-0">
                                    <div className={cn(
                                      "w-11 h-11 rounded-full overflow-hidden border-2 relative z-10 flex items-center justify-center text-xs font-black",
                                      isRunnerUp
                                        ? isPrint ? "border-slate-500 bg-slate-100 text-slate-700" : "border-slate-300 bg-[#0A0A0A] text-slate-300"
                                        : isPrint ? "border-gray-300 bg-gray-100 text-gray-600" : "border-[#3A3B3F] bg-[#0A0A0A] text-[#8E9299]"
                                    )}>
                                      {dP1Img ? (
                                        <img src={dP1Img} alt={dP1Name} className="w-full h-full object-cover object-top" referrerPolicy="no-referrer" />
                                      ) : (
                                        dP1Name.charAt(0)
                                      )}
                                    </div>
                                    <div className={cn(
                                      "-ml-3 w-11 h-11 rounded-full overflow-hidden border-2 relative z-0 flex items-center justify-center text-xs font-black",
                                      isRunnerUp
                                        ? isPrint ? "border-slate-500 bg-slate-100 text-slate-700" : "border-slate-300 bg-[#0A0A0A] text-slate-300"
                                        : isPrint ? "border-gray-300 bg-gray-100 text-gray-600" : "border-[#3A3B3F] bg-[#0A0A0A] text-[#8E9299]"
                                    )}>
                                      {dP2Img ? (
                                        <img src={dP2Img} alt={dP2Name} className="w-full h-full object-cover object-top" referrerPolicy="no-referrer" />
                                      ) : (
                                        dP2Name.charAt(0)
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex-1 min-w-0 space-y-1">
                                    <p className={cn(
                                      "text-[10px] font-mono uppercase tracking-wider font-bold flex items-center gap-1",
                                      isRunnerUp
                                        ? isPrint ? "text-slate-600" : "text-slate-300"
                                        : isPrint ? "text-gray-500" : "text-[#8E9299]"
                                    )}>
                                      {isRunnerUp && <Award size={12} />}
                                      #{duo.rank} {isRunnerUp ? 'Runner-Up Duo' : 'Pairing'}
                                      {duo.isMutualBest && (
                                        <span className={isPrint ? "text-amber-700" : "text-[#F27D26]"}>· Mutual Best</span>
                                      )}
                                    </p>
                                    <p className="text-sm sm:text-base font-black leading-snug break-words">
                                      {dP1Name}{' '}
                                      <span className={isPrint ? "text-gray-500" : "text-[#8E9299]"}>+</span>{' '}
                                      {dP2Name}
                                    </p>
                                    <p className={cn(
                                      "text-[11px] font-mono tabular-nums",
                                      isPrint ? "text-gray-700" : "text-[#A1A5AC]"
                                    )}>
                                      <span className={isPrint ? "font-bold text-emerald-700" : "font-bold text-emerald-400"}>
                                        {duo.wins}W-{duo.losses}L ({duo.winRate}%)
                                      </span>
                                      {' · '}Sets {duo.setsFor}-{duo.setsAgainst}
                                      {' · '}
                                      <span className={duo.rallyDiff >= 0 ? (isPrint ? "font-bold text-teal-700" : "font-bold text-teal-400") : "font-bold text-rose-400"}>
                                        RPD {duo.rallyDiff > 0 ? `+${duo.rallyDiff}` : duo.rallyDiff}
                                      </span>
                                      {' · '}Syn {duo.synergyRating}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Essential Standings Table (matching StandingsView ranking & core columns, all formats) */}
                  {allStats.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                        <div>
                          <h4 className={cn(
                            "text-base sm:text-lg font-black tracking-tight",
                            themeMode === 'print' ? "text-black" : "text-white"
                          )}>
                            Standings Table
                          </h4>
                          <p className={cn(
                            "text-[11px]",
                            themeMode === 'print' ? "text-gray-600" : "text-[#8E9299]"
                          )}>
                            টুর্নামেন্টের মূল স্ট্যান্ডিংস ও প্রয়োজনীয় পরিসংখ্যান
                          </p>
                        </div>
                        <span className={cn(
                          "text-[11px] font-mono tabular-nums font-bold",
                          themeMode === 'print' ? "text-gray-600" : "text-[#8E9299]"
                        )}>
                          {allStats.length} Players
                        </span>
                      </div>

                      <div className={cn(
                        "rounded-2xl border overflow-hidden",
                        themeMode === 'print' ? "bg-white border-gray-300" : "bg-[#151619] border-[#2A2B2F]"
                      )}>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse min-w-[640px]">
                            <thead>
                              <tr className={cn(
                                "border-b text-[10px] font-mono uppercase tracking-wider font-bold",
                                themeMode === 'print'
                                  ? "bg-gray-100 border-gray-300 text-gray-600"
                                  : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
                              )}>
                                <th className="py-3 px-3 text-center w-16">Rank</th>
                                <th className="py-3 px-3">Player</th>
                                <th className="py-3 px-2 text-center w-12">P</th>
                                <th className="py-3 px-2 text-center w-20">{hasAnyDraws ? 'W-L-D' : 'W-L'}</th>
                                <th className="py-3 px-2 text-center w-16">Win%</th>
                                <th className="py-3 px-2 text-center w-16">MP</th>
                                <th className="py-3 px-2 text-center w-20">Sets</th>
                                <th className="py-3 px-2 text-center w-16">SD</th>
                                <th className="py-3 px-4 text-right w-24">RPD</th>
                              </tr>
                            </thead>
                            <tbody className={cn(
                              "divide-y text-xs",
                              themeMode === 'print' ? "divide-gray-200" : "divide-[#2A2B2F]/70"
                            )}>
                              {allStats.map((s, idx) => {
                                const rank = idx + 1;
                                const sDisplayName = getDisplayName(s.id, s.name);
                                const sImg = getDisplayImage(s.id, s.name);
                                const sGroup = clubInfo[s.name.toLowerCase()]?.group;
                                const isPrint = themeMode === 'print';
                                const rankBadgeCls =
                                  rank === 1
                                    ? isPrint
                                      ? "bg-yellow-100 text-yellow-800 border-yellow-400"
                                      : "bg-yellow-500/20 text-yellow-300 border-yellow-500/40"
                                    : rank === 2
                                      ? isPrint
                                        ? "bg-slate-200 text-slate-800 border-slate-400"
                                        : "bg-slate-400/20 text-slate-200 border-slate-400/40"
                                      : rank === 3
                                        ? isPrint
                                          ? "bg-orange-100 text-orange-800 border-orange-400"
                                          : "bg-amber-600/20 text-amber-300 border-amber-500/40"
                                        : isPrint
                                          ? "bg-gray-100 text-gray-700 border-gray-300"
                                          : "bg-[#0A0A0A] text-[#8E9299] border-[#2A2B2F]";

                                return (
                                  <tr
                                    key={s.id}
                                    className={cn(
                                      "transition-colors",
                                      isPrint ? "hover:bg-gray-50" : "hover:bg-white/[0.02]"
                                    )}
                                  >
                                    <td className="py-3 px-3 text-center">
                                      <span className={cn(
                                        "inline-flex items-center justify-center w-8 h-6 rounded-md border text-[11px] font-mono font-black tabular-nums",
                                        rankBadgeCls
                                      )}>
                                        #{rank}
                                      </span>
                                    </td>
                                    <td className="py-3 px-3">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className={cn(
                                          "w-8 h-8 rounded-full overflow-hidden border shrink-0 flex items-center justify-center text-[11px] font-black italic",
                                          rank === 1
                                            ? isPrint ? "border-amber-500 bg-amber-50 text-amber-800" : "border-yellow-400/70 bg-[#0A0A0A] text-yellow-400"
                                            : rank === 2
                                              ? isPrint ? "border-slate-400 bg-slate-100 text-slate-700" : "border-slate-400/60 bg-[#0A0A0A] text-slate-300"
                                              : rank === 3
                                                ? isPrint ? "border-orange-400 bg-orange-50 text-orange-800" : "border-amber-600/60 bg-[#0A0A0A] text-amber-500"
                                                : isPrint ? "border-gray-300 bg-gray-100 text-gray-600" : "border-[#2A2B2F] bg-[#0A0A0A] text-[#8E9299]"
                                        )}>
                                          {sImg ? (
                                            <img src={sImg} alt={sDisplayName} className="w-full h-full object-cover object-top" referrerPolicy="no-referrer" />
                                          ) : (
                                            sDisplayName.charAt(0)
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <p className={cn(
                                            "font-bold leading-snug break-words",
                                            isPrint ? "text-black" : "text-white"
                                          )}>
                                            {sDisplayName}
                                          </p>
                                          {sGroup && (
                                            <p className={cn(
                                              "text-[10px] font-mono uppercase tracking-wider truncate",
                                              isPrint ? "text-amber-700" : "text-[#F27D26]"
                                            )}>
                                              {sGroup}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono font-bold tabular-nums",
                                      isPrint ? "text-gray-700" : "text-[#A1A5AC]"
                                    )}>
                                      {s.played}
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono font-bold tabular-nums whitespace-nowrap",
                                      isPrint ? "text-emerald-700" : "text-emerald-400"
                                    )}>
                                      {hasAnyDraws ? `${s.wins}-${s.losses}-${s.draws}` : `${s.wins}-${s.losses}`}
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono font-bold tabular-nums",
                                      isPrint ? "text-gray-800" : "text-[#E5E7EB]"
                                    )}>
                                      {s.winRate}%
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono font-black tabular-nums",
                                      isPrint ? "text-orange-700" : "text-[#F27D26]"
                                    )}>
                                      {s.score}
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono tabular-nums whitespace-nowrap",
                                      isPrint ? "text-gray-700" : "text-[#A1A5AC]"
                                    )}>
                                      {s.pointsFor}-{s.pointsAgainst}
                                    </td>
                                    <td className={cn(
                                      "py-3 px-2 text-center font-mono font-bold tabular-nums whitespace-nowrap",
                                      s.pointsDiff > 0
                                        ? isPrint ? "text-emerald-700" : "text-emerald-400"
                                        : s.pointsDiff < 0
                                          ? isPrint ? "text-rose-700" : "text-rose-400"
                                          : isPrint ? "text-gray-500" : "text-[#8E9299]"
                                    )}>
                                      {s.pointsDiff > 0 ? `+${s.pointsDiff}` : s.pointsDiff}
                                    </td>
                                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                      <div className={cn(
                                        "font-bold",
                                        s.rallyPointsDiff > 0
                                          ? isPrint ? "text-teal-700" : "text-teal-400"
                                          : s.rallyPointsDiff < 0
                                            ? isPrint ? "text-rose-700" : "text-rose-400"
                                            : isPrint ? "text-gray-500" : "text-[#8E9299]"
                                      )}>
                                        {s.rallyPointsDiff > 0 ? `+${s.rallyPointsDiff}` : s.rallyPointsDiff}
                                      </div>
                                      <div className={cn(
                                        "text-[10px]",
                                        isPrint ? "text-gray-500" : "text-[#6B7280]"
                                      )}>
                                        {s.rallyPointsFor}-{s.rallyPointsAgainst}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Special Awards & Recognition Row */}
              {specialAwards.length > 0 && (
                <div className="mt-12 space-y-3">
                  <div className="text-center">
                    <h3 className={cn(
                      "text-[10px] font-mono uppercase tracking-[0.3em] font-bold",
                      themeMode === 'print' ? "text-gray-600" : "text-[#8E9299]"
                    )}>
                      Tournament Honors &amp; Special Awards
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {specialAwards.map(aw => (
                      <div
                        key={aw.label}
                        className={cn(
                          "rounded-2xl border p-4 space-y-1.5 relative overflow-hidden",
                          themeMode === 'print' ? "bg-gray-50 border-gray-300 text-black" : "bg-[#151619] border-[#2A2B2F] text-white"
                        )}
                      >
                        <div className="w-7 h-1 rounded-full" style={{ backgroundColor: aw.accent }} />
                        <p className={cn("text-[10px] font-mono uppercase tracking-wider font-bold", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>
                          {aw.label}
                        </p>
                        <p className={cn("font-black", getAdaptiveNameClass(aw.value, 'award'))}>{aw.value}</p>
                        <p className="text-[11px] font-mono font-bold" style={{ color: aw.accent }}>
                          {aw.sub}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tournament Summary Stats (Accurate Rally Totals) */}
              <div className={cn(
                "mt-12 grid grid-cols-2 md:grid-cols-4 gap-6 border-t pt-10",
                themeMode === 'print' ? "border-gray-200" : "border-[#2A2B2F]/50"
              )}>
                <div className="text-center group">
                  <p className={cn("text-[10px] font-black uppercase tracking-[0.25em] mb-2", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>Completed Matches</p>
                  <p className={cn("text-3xl font-black italic", themeMode === 'print' ? "text-black" : "text-white")}>{completedTournamentMatches.length}</p>
                </div>
                <div className="text-center group">
                  <p className={cn("text-[10px] font-black uppercase tracking-[0.25em] mb-2", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>Total Rally Points</p>
                  <p className={cn("text-3xl font-black italic", themeMode === 'print' ? "text-black" : "text-white")}>{totalRallyPoints}</p>
                </div>
                <div className="text-center group">
                  <p className={cn("text-[10px] font-black uppercase tracking-[0.25em] mb-2", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>Avg Pts / Match</p>
                  <p className={cn("text-3xl font-black italic", themeMode === 'print' ? "text-black" : "text-white")}>{avgRallyPerMatch}</p>
                </div>
                <div className="text-center group">
                  <p className={cn("text-[10px] font-black uppercase tracking-[0.25em] mb-2", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>Champion / MVP</p>
                  {(() => {
                    const champDisplayName = allStats[0] ? getDisplayName(allStats[0].id, allStats[0].name) : 'N/A';
                    return (
                      <p className={cn("font-black italic max-w-full", getAdaptiveNameClass(champDisplayName === 'N/A' ? '' : champDisplayName, 'summary'), themeMode === 'print' ? "text-black" : "text-[#F27D26]")}>{champDisplayName}</p>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="versus-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-8 relative z-10"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center no-print">
                <SearchableSelect 
                  label="Hero 1"
                  placeholder="Select Player 1"
                  value={vsP1}
                  onChange={setVsP1}
                  options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                    value: p.id?.toString() || '',
                    label: p.id ? getDisplayName(p.id, p.name) : p.name
                  }))}
                />
                <SearchableSelect 
                  label="Hero 2"
                  placeholder="Select Player 2"
                  value={vsP2}
                  onChange={setVsP2}
                  options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                    value: p.id?.toString() || '',
                    label: p.id ? getDisplayName(p.id, p.name) : p.name
                  }))}
                />
              </div>

              {vsP1 !== 'all' && vsP2 !== 'all' ? (
                <div className="relative">
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 hidden lg:block">
                    <div className={cn(
                      "w-24 h-24 rounded-full flex items-center justify-center border-8 shadow-2xl",
                      themeMode === 'print' ? "bg-black border-white" : "bg-[#F27D26] border-[#0A0A0A]"
                    )}>
                      <span className="text-4xl font-black italic text-white">VS</span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-24">
                    {/* Player 1 */}
                    {(() => {
                      const p1 = players.find(p => p.id?.toString() === vsP1)!;
                      const p1Stats = getPlayerStats(p1);
                      return (
                        <HeroCard 
                          player={{ ...p1Stats, name: getDisplayName(p1Stats.id, p1Stats.name) }} 
                          index={-1} 
                          image={getDisplayImage(p1Stats.id, p1.name)} 
                          clubPlayer={clubInfo[p1.name.toLowerCase()]}
                          onImageUpload={(e) => handleImageUpload(parseInt(vsP1), e)}
                          onImageRemove={(e) => handleRemoveImage(parseInt(vsP1), e)}
                          getRankColor={() => themeMode === 'print' ? 'from-gray-100 to-gray-200' : 'from-blue-500 to-blue-700'}
                          getRankIcon={() => <Swords className={themeMode === 'print' ? "text-black" : "text-blue-400"} size={32} />}
                          heroTitle="CHALLENGER A"
                          isCapturing={isCapturing}
                          themeMode={themeMode}
                          tournament={{ ...tournament, name: displayTournamentName }}
                        />
                      );
                    })()}
                    {/* Player 2 */}
                    {(() => {
                      const p2 = players.find(p => p.id?.toString() === vsP2)!;
                      const p2Stats = getPlayerStats(p2);
                      return (
                        <HeroCard 
                          player={{ ...p2Stats, name: getDisplayName(p2Stats.id, p2Stats.name) }} 
                          index={-1} 
                          image={getDisplayImage(p2Stats.id, p2.name)} 
                          clubPlayer={clubInfo[p2.name.toLowerCase()]}
                          onImageUpload={(e) => handleImageUpload(parseInt(vsP2), e)}
                          onImageRemove={(e) => handleRemoveImage(parseInt(vsP2), e)}
                          getRankColor={() => themeMode === 'print' ? 'from-gray-100 to-gray-200' : 'from-red-500 to-red-700'}
                          getRankIcon={() => <Swords className={themeMode === 'print' ? "text-black" : "text-red-400"} size={32} />}
                          heroTitle="CHALLENGER B"
                          isCapturing={isCapturing}
                          themeMode={themeMode}
                          tournament={{ ...tournament, name: displayTournamentName }}
                        />
                      );
                    })()}
                  </div>

                  {/* Versus Comparison Table */}
                  <div className={cn(
                    "mt-12 rounded-2xl border overflow-hidden",
                    themeMode === 'print' ? "bg-white border-gray-200" : "bg-[#151619] border-[#2A2B2F]"
                  )}>
                    <div className={cn(
                      "grid grid-cols-3 p-4 border-b",
                      themeMode === 'print' ? "bg-gray-100 border-gray-200" : "bg-[#0A0A0A] border-[#2A2B2F]"
                    )}>
                      <div className={cn("text-center font-black uppercase tracking-widest text-xs", themeMode === 'print' ? "text-black" : "text-blue-400")}>Hero 1</div>
                      <div className={cn("text-center font-black uppercase tracking-widest text-xs italic", themeMode === 'print' ? "text-gray-500" : "text-[#8E9299]")}>Versus</div>
                      <div className={cn("text-center font-black uppercase tracking-widest text-xs", themeMode === 'print' ? "text-black" : "text-red-400")}>Hero 2</div>
                    </div>
                    {[
                      { label: 'Win Rate', key: 'winRate', suffix: '%' },
                      { label: 'Total Score', key: 'score' },
                      { label: 'Max Streak', key: 'maxStreak' },
                      { label: 'Avg Score', key: 'avgScore' },
                      { label: 'Best Score', key: 'bestScore' },
                      { label: 'Point Diff', key: 'pointsDiff' },
                    ].map((stat, idx) => {
                      const s1 = getPlayerStats(players.find(p => p.id?.toString() === vsP1)!);
                      const s2 = getPlayerStats(players.find(p => p.id?.toString() === vsP2)!);
                      const v1 = s1[stat.key as keyof typeof s1];
                      const v2 = s2[stat.key as keyof typeof s2];
                      
                      return (
                        <div key={stat.label} className={cn(
                          "grid grid-cols-3 p-4 items-center", 
                          idx % 2 === 0 ? (themeMode === 'print' ? "bg-gray-50" : "bg-white/5") : ""
                        )}>
                          <div className={cn("text-center font-bold", v1 > v2 ? (themeMode === 'print' ? "text-black underline" : "text-blue-400") : (themeMode === 'print' ? "text-gray-600" : "text-white"))}>
                            {v1}{stat.suffix}
                          </div>
                          <div className={cn("text-center text-[10px] font-black uppercase tracking-tighter", themeMode === 'print' ? "text-gray-400" : "text-[#8E9299]")}>
                            {stat.label}
                          </div>
                          <div className={cn("text-center font-bold", v2 > v1 ? (themeMode === 'print' ? "text-black underline" : "text-red-400") : (themeMode === 'print' ? "text-gray-600" : "text-white"))}>
                            {v2}{stat.suffix}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className={cn(
                  "py-20 text-center border-2 border-dashed rounded-xl no-print",
                  themeMode === 'print' ? "border-gray-200 text-gray-400" : "border-[#2A2B2F] text-[#8E9299]"
                )}>
                  <Swords size={48} className="mx-auto mb-4 opacity-20" />
                  <p>Select two heroes to compare their tournament power</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Heroic Footer for Print/Image */}
        <div className={cn(
          "mt-20 text-center border-t pt-8",
          themeMode === 'print' ? "border-gray-200" : "border-[#2A2B2F]/50"
        )}>
          <p className={cn("text-[10px] font-mono uppercase tracking-[0.5em]", themeMode === 'print' ? "text-gray-400" : "text-[#8E9299]")}>Tournament Hall of Fame • Generated {format(new Date(), 'MMM d, yyyy')}</p>
        </div>
      </div>
      )}

      {/* Full Podium Poster Image Preview Modal */}
      {podiumPreview && (
        <div className="no-print fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[#2A2B2F] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Podium আনক্রপড ইমেজ প্রিভিউ {podiumPreview.width > 0 ? `(${podiumPreview.width}×${podiumPreview.height}px)` : ''}
                </h3>
                <p className="text-[11px] text-[#8E9299]">
                  মোবাইলে ইমেজটির ওপর চেপে ধরেও Save/Share করতে পারবেন।
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {viewMode === 'podium' && (
                  <div className="flex bg-[#0A0A0A] p-0.5 rounded-lg border border-[#2A2B2F]">
                    <button
                      type="button"
                      onClick={() => refreshPodiumPreview('epic')}
                      disabled={isCapturing}
                      className={cn(
                        'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                        podiumPreview.theme === 'epic' ? 'bg-[#2A2B2F] text-white' : 'text-[#8E9299] hover:text-white'
                      )}
                    >
                      Dark
                    </button>
                    <button
                      type="button"
                      onClick={() => refreshPodiumPreview('print')}
                      disabled={isCapturing}
                      className={cn(
                        'px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-colors',
                        podiumPreview.theme === 'print' ? 'bg-white text-black' : 'text-[#8E9299] hover:text-white'
                      )}
                    >
                      Print
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(podiumPreview.url);
                    setPodiumPreview(null);
                  }}
                  className="p-1.5 rounded-lg bg-[#2A2B2F] text-[#8E9299] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {viewMode === 'podium' && (
              <div className="px-4 py-2.5 border-b border-[#2A2B2F] bg-[#0F1013] flex items-center gap-2 overflow-x-auto">
                {PODIUM_TEMPLATES.map(tpl => {
                  const active = podiumPreview.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={isCapturing}
                      onClick={() => refreshPodiumPreview(podiumPreview.theme, tpl.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors disabled:opacity-50",
                        active
                          ? "bg-[#F27D26]/15 border-[#F27D26] text-white"
                          : "bg-[#151619] border-[#2A2B2F] text-[#A1A5AC] hover:text-white"
                      )}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: (podiumPreview.theme === 'print' ? tpl.swatchPrint : tpl.swatchDark)[2] }}
                      />
                      {tpl.nameBn}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex-1 overflow-auto p-3 sm:p-5 bg-[#0A0A0A] flex items-start justify-center">
              <img
                src={podiumPreview.url}
                alt={`${displayTournamentName} Podium`}
                className="max-w-full h-auto rounded-xl border border-[#2A2B2F] shadow-xl"
              />
            </div>

            <div className="p-3 sm:p-4 border-t border-[#2A2B2F] flex flex-wrap items-center justify-end gap-2 bg-[#151619]">
              {viewMode === 'podium' && (
                <button
                  type="button"
                  onClick={() => printPosterBlobOnA4(podiumPreview.blob)}
                  className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5"
                >
                  <Printer size={14} className="text-[#F27D26]" /> Print A4
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                      await navigator.clipboard.write([new ClipboardItem({ 'image/png': podiumPreview.blob })]);
                      showPodiumToast('পোডিয়াম ইমেজ ক্লিপবোর্ডে কপি হয়েছে!');
                      return;
                    }
                    throw new Error('unsupported');
                  } catch {
                    triggerBlobDownload(podiumPreview.blob, podiumPreview.fileName);
                    showPodiumToast('ব্রাউজারে ইমেজ কপি সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
                  }
                }}
                className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <CheckSquare size={14} /> Copy Image
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerBlobDownload(podiumPreview.blob, podiumPreview.fileName);
                  showPodiumToast('A4 পূর্ণ HD পোডিয়াম PNG সেভ হয়েছে!');
                }}
                className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Download size={14} /> Save PNG
              </button>
              <button
                type="button"
                onClick={async () => {
                  const file = new File([podiumPreview.blob], podiumPreview.fileName, { type: 'image/png' });
                  try {
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                      await navigator.share({
                        files: [file],
                        title: `${displayTournamentName} - Hall of Fame`,
                      });
                      return;
                    }
                  } catch (e: any) {
                    if (e?.name === 'AbortError') return;
                  }
                  triggerBlobDownload(podiumPreview.blob, podiumPreview.fileName);
                  showPodiumToast('শেয়ার সাপোর্ট না থাকায় PNG সেভ করা হয়েছে।');
                }}
                className="h-9 px-4 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Share2 size={14} /> Share PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Temporary Print/Poster Edit Modal (Non-persistent) */}
      {showPrintEditModal && (
        <div className="no-print fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#2A2B2F] flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Edit2 size={16} className="text-[#F27D26]" />
                  প্রিন্ট ও পোস্টারের জন্য সাময়িক ইডিট
                </h3>
                <p className="text-[11px] text-[#8E9299] mt-1 leading-relaxed">
                  এখানে করা পরিবর্তন আসল ডাটাবেস পরিবর্তন করবে না। শুধু প্রিন্ট/ইমেজের জন্য দেখানো হবে—পরের বার Podium ওপেন করলে আবার আসল নাম ও ছবি দেখাবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintEditModal(false)}
                className="p-1.5 rounded-lg bg-[#2A2B2F] text-[#8E9299] hover:text-white shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* Tournament Name Override */}
              <div className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#8E9299]">
                    Tournament Name
                  </label>
                  {hasTournamentNameOverride && (
                    <button
                      type="button"
                      onClick={() => setOverrideTournamentName(null)}
                      className="text-[10px] font-bold text-[#F27D26] hover:text-[#ff9c52] flex items-center gap-1"
                    >
                      <RefreshCw size={11} /> Reset
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={overrideTournamentName ?? tournament.name}
                  onChange={e => setOverrideTournamentName(e.target.value)}
                  placeholder={tournament.name}
                  className="w-full h-10 px-3 rounded-lg bg-[#151619] border border-[#2A2B2F] focus:border-[#F27D26] focus:outline-none text-sm font-bold text-white"
                />
                <p className="text-[10px] text-[#8E9299] truncate">
                  Original: <span className="text-[#D1D5DB]">{tournament.name}</span>
                </p>
              </div>

              {/* Players List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#8E9299]">
                    Players ({allStats.length}) — ডাকনাম ও ছবি সাময়িকভাবে বদলান
                  </span>
                </div>

                {allStats.map((p, idx) => {
                  const customName = overridePlayerNames[p.id] ?? '';
                  const customImg = overridePlayerImages[p.id];
                  const isPhotoHidden = customImg === HIDE_PHOTO_SENTINEL;
                  const isPhotoOverridden = customImg !== undefined;
                  const isNameOverridden = customName.trim().length > 0 && customName.trim() !== p.name.trim();
                  const hasRowOverride = isNameOverridden || isPhotoOverridden;
                  const previewImg = getDisplayImage(p.id, p.name);
                  const previewName = getDisplayName(p.id, p.name);

                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "bg-[#0A0A0A] border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-3 transition-colors",
                        hasRowOverride ? "border-[#F27D26]/40" : "border-[#2A2B2F]"
                      )}
                    >
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#2A2B2F] bg-[#151619] flex items-center justify-center shrink-0">
                          {previewImg ? (
                            <img src={previewImg} alt={previewName} className="w-full h-full object-cover object-top" referrerPolicy="no-referrer" />
                          ) : (
                            <span className="text-sm font-black italic text-[#8E9299]">{previewName.charAt(0)}</span>
                          )}
                        </div>
                        <div className="flex flex-col gap-1">
                          <label className="cursor-pointer px-2 py-1 rounded bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-[10px] font-bold text-white flex items-center gap-1 justify-center">
                            <Camera size={11} className="text-[#F27D26]" /> Photo
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={e => handleTempImageUpload(p.id, e)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setOverridePlayerImages(prev => {
                                const next = { ...prev };
                                if (prev[p.id] === HIDE_PHOTO_SENTINEL) delete next[p.id];
                                else next[p.id] = HIDE_PHOTO_SENTINEL;
                                return next;
                              });
                            }}
                            className={cn(
                              "px-2 py-1 rounded border text-[10px] font-bold transition-colors",
                              isPhotoHidden
                                ? "bg-[#F27D26]/20 border-[#F27D26]/40 text-[#F27D26]"
                                : "bg-[#151619] hover:bg-[#2A2B2F] border-[#2A2B2F] text-[#8E9299] hover:text-white"
                            )}
                          >
                            {isPhotoHidden ? 'Show' : 'Hide'}
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] text-[#8E9299] truncate">
                            <span className="font-mono font-bold text-[#F27D26]">#{idx + 1}</span> Original: <span className="text-[#D1D5DB]">{p.name}</span>
                            {isPhotoOverridden && (
                              <span className="ml-1.5 text-[9px] font-bold uppercase text-[#F27D26]">
                                ({isPhotoHidden ? 'Photo Hidden' : 'Temp Photo'})
                              </span>
                            )}
                          </p>
                          <button
                            type="button"
                            disabled={!hasRowOverride}
                            onClick={() => {
                              setOverridePlayerNames(prev => {
                                const next = { ...prev };
                                delete next[p.id];
                                return next;
                              });
                              setOverridePlayerImages(prev => {
                                const next = { ...prev };
                                delete next[p.id];
                                return next;
                              });
                            }}
                            className={cn(
                              "text-[10px] font-bold flex items-center gap-1 shrink-0 transition-opacity",
                              hasRowOverride ? "text-[#F27D26] hover:text-[#ff9c52]" : "text-[#555] cursor-not-allowed"
                            )}
                          >
                            <RefreshCw size={11} /> Reset
                          </button>
                        </div>
                        <input
                          type="text"
                          value={customName}
                          onChange={e => setOverridePlayerNames(prev => ({ ...prev, [p.id]: e.target.value }))}
                          placeholder={p.name}
                          className="w-full h-9 px-3 rounded-lg bg-[#151619] border border-[#2A2B2F] focus:border-[#F27D26] focus:outline-none text-xs font-bold text-white placeholder:text-[#555]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3 sm:p-4 border-t border-[#2A2B2F] flex flex-wrap items-center justify-between gap-2 bg-[#151619]">
              <button
                type="button"
                disabled={!hasPrintOverrides}
                onClick={resetPrintOverrides}
                className={cn(
                  "h-9 px-3.5 rounded-lg font-bold text-xs flex items-center gap-1.5 border transition-colors",
                  hasPrintOverrides
                    ? "bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white border-[#3A3B3F]"
                    : "bg-[#151619] text-[#555] border-[#2A2B2F] cursor-not-allowed"
                )}
              >
                <RefreshCw size={13} /> Reset All to Original
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPrintEditModal(false);
                    if (viewMode === 'podium') {
                      handleShare('preview');
                    }
                  }}
                  className="h-9 px-3.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white font-bold text-xs flex items-center gap-1.5"
                >
                  <Eye size={14} className="text-[#F27D26]" /> Preview Image
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintEditModal(false)}
                  className="h-9 px-4 rounded-lg bg-[#F27D26] hover:bg-[#ff8a34] text-white font-bold text-xs"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Crop Modal */}
      {cropState.isOpen && (
        <ImageCropModal
          image={cropState.image}
          onCrop={handleCropComplete}
          onCancel={() => setCropState({ isOpen: false, image: '', playerId: 0 })}
        />
      )}
    </div>
  );
}

function HeroCard({ player, index, image, clubPlayer, onImageUpload, onImageRemove, getRankColor, getRankIcon, heroTitle, isCapturing, themeMode = 'epic', tournament }: { 
  player: any; 
  index: number; 
  image?: string; 
  clubPlayer?: any;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onImageRemove: (e: React.MouseEvent) => void;
  getRankColor: (index: number) => string;
  getRankIcon: (index: number) => React.ReactNode;
  heroTitle: string;
  isCapturing?: boolean;
  themeMode?: 'epic' | 'print';
  tournament?: Tournament;
  key?: any;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isPrint = themeMode === 'print';

  // Epic scaling for top 3
  const scale = index === 0 ? 'scale-105 z-10' : index === 1 || index === 2 ? 'scale-100' : 'scale-95 opacity-90';

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={!isCapturing && !isPrint ? { 
        scale: index === 0 ? 1.08 : 1.02,
        rotateY: 5,
        rotateX: -5,
        transition: { duration: 0.2 }
      } : {}}
      transition={{ duration: 0.5, delay: index >= 0 ? index * 0.1 : 0 }}
      className={cn("group relative perspective-1000", scale)}
    >
      {/* Glow Effect for Rank 1 */}
      {index === 0 && !isPrint && (
        <div className="absolute inset-[-4px] bg-gradient-to-r from-yellow-400 via-yellow-200 to-yellow-600 rounded-2xl blur-[12px] opacity-30 animate-pulse" />
      )}

      {/* Heroic Card */}
      <div className={cn(
        "relative rounded-2xl border-2 overflow-hidden shadow-2xl transition-all",
        isPrint ? "bg-white border-black" : "bg-[#151619] border-[#2A2B2F] hover:border-[#F27D26]/50 hover:shadow-[#F27D26]/30"
      )}>
        {/* Shimmer Effect */}
        {!isPrint && (
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full animate-shimmer pointer-events-none" />
        )}
        
        {/* Rank Badge */}
        {index >= 0 && (
          <div className={cn(
            "absolute top-0 left-0 w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center bg-gradient-to-br z-10 rounded-br-3xl shadow-2xl border-r-2 border-b-2",
            isPrint ? "bg-black border-black" : cn("border-white/10", getRankColor(index))
          )}>
            <div className="flex flex-col items-center">
              <span className={cn("text-[9px] sm:text-[10px] font-black uppercase tracking-tighter leading-none mb-1", isPrint ? "text-gray-400" : "text-white/60")}>Rank</span>
              <span className="text-2xl sm:text-3xl font-black text-white italic shadow-black drop-shadow-md leading-none">#{index + 1}</span>
            </div>
          </div>
        )}

        {/* Official Header */}
        <div className={cn(
          "h-10 flex flex-col items-center justify-center px-4 overflow-hidden relative",
          isPrint ? "bg-gray-50 border-b border-black" : "bg-gradient-to-r from-[#F27D26]/20 via-[#F27D26]/5 to-[#F27D26]/20 border-b border-white/5"
        )}>
          <div className={cn("text-[8px] font-black uppercase tracking-[0.4em] flex items-center gap-2", isPrint ? "text-gray-600" : "text-[#F27D26]")}>
            <Trophy size={10} /> Tournament Achievement <Trophy size={10} />
          </div>
          {tournament && (
            <div className={cn("text-[6px] font-bold uppercase tracking-widest mt-0.5 opacity-60", isPrint ? "text-gray-400" : "text-white")}>
              {tournament.name} • {tournament.sport}
            </div>
          )}
        </div>

        {/* Image Section */}
        <div className={cn("relative h-72 sm:h-80 overflow-hidden", isPrint ? "bg-gray-100" : "bg-[#0A0A0A]")}>
          {image ? (
            <img 
              src={image} 
              alt={player.name} 
              className={cn("w-full h-full object-cover transition-transform duration-1000 object-top", !isPrint && "group-hover:scale-110")}
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className={cn("w-full h-full flex flex-col items-center justify-center transition-colors", isPrint ? "text-gray-300" : "text-[#2A2B2F] group-hover:text-[#F27D26]/20")}>
              <Users size={100} strokeWidth={0.5} />
              <p className="text-[10px] uppercase tracking-[0.3em] mt-6 font-black opacity-50">Hero Awaiting Portrait</p>
            </div>
          )}
          
          {/* Image Upload Overlay */}
          {!isPrint && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity no-print z-20">
              <input 
                ref={fileInputRef}
                type="file" 
                accept="image/*" 
                className="hidden" 
                onClick={(e) => (e.currentTarget.value = '')}
                onChange={onImageUpload} 
              />
              <div className="flex flex-col items-center gap-3 transform translate-y-4 group-hover:translate-y-0 transition-transform">
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center border border-white/20 hover:bg-white/20 transition-colors"
                >
                  <Camera size={32} className="text-white" />
                </button>
                <div className="flex gap-2">
                  <span 
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[10px] font-black text-white uppercase tracking-[0.2em] bg-black/50 px-4 py-2 rounded-full border border-white/10 cursor-pointer hover:bg-[#F27D26] transition-colors"
                  >
                    {image ? 'Change' : 'Upload'}
                  </span>
                  {image && (
                    <span 
                      onClick={onImageRemove}
                      className="text-[10px] font-black text-white uppercase tracking-[0.2em] bg-red-500/50 px-4 py-2 rounded-full border border-red-500/20 cursor-pointer hover:bg-red-500 transition-colors"
                    >
                      Remove
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Rank Icon Floating */}
          <div className={cn("absolute top-4 right-4 z-10", !isPrint && "animate-bounce-slow")}>
            {getRankIcon(index)}
          </div>

          {/* Gradient Overlay */}
          <div className={cn(
            "absolute bottom-0 left-0 right-0 h-1/3 bg-gradient-to-t",
            isPrint 
              ? "from-white via-white/80 to-transparent" 
              : "from-[#151619] via-[#151619]/40 to-transparent"
          )} />
        </div>

        {/* Content Section */}
        <div className="p-6 pt-0 relative">
          <div className="text-center mb-6">
            <h3 className={cn(
              "font-black uppercase italic tracking-tight transition-colors mb-2 break-words",
              player.name.length > 26 ? "text-lg sm:text-xl leading-tight" : player.name.length > 18 ? "text-xl sm:text-2xl leading-tight" : "text-2xl sm:text-3xl leading-none",
              isPrint ? "text-black" : "text-white group-hover:text-[#F27D26]"
            )}>
              {player.name}
            </h3>
            {clubPlayer && (
              <div className="flex items-center justify-center gap-2 mb-2">
                {clubPlayer.class && (
                  <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded border", isPrint ? "bg-gray-100 border-gray-300 text-gray-700" : "bg-white/5 border-white/10 text-[#8E9299]")}>
                    CLASS: {clubPlayer.class}
                  </span>
                )}
                {clubPlayer.group && (
                  <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded border", isPrint ? "bg-gray-100 border-gray-300 text-gray-700" : "bg-[#F27D26]/10 border-[#F27D26]/20 text-[#F27D26]")}>
                    {clubPlayer.group}
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center justify-center gap-2">
              {!isPrint && (
                <div className={cn("w-2 h-2 rounded-full animate-pulse", index === 0 ? "bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.5)]" : "bg-[#F27D26]")} />
              )}
              <span className={cn("text-[10px] font-black uppercase tracking-[0.3em]", isPrint ? "text-gray-500" : "text-[#8E9299]")}>
                {heroTitle}
              </span>
            </div>
          </div>

          {/* Main Stats Row */}
          <div className="grid grid-cols-3 gap-2 mb-6">
            <div className={cn("p-3 rounded-xl border flex flex-col items-center", isPrint ? "bg-gray-50 border-gray-200" : "bg-[#0A0A0A] border-[#2A2B2F]")}>
              {!isPrint && <Zap size={14} className="text-yellow-400 mb-1" />}
              <span className={cn("text-[9px] font-black uppercase tracking-tighter mb-1", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Win Rate</span>
              <span className={cn("text-lg font-black", isPrint ? "text-black" : "text-white")}>{player.winRate}%</span>
            </div>
            <div className={cn("p-3 rounded-xl border flex flex-col items-center", isPrint ? "bg-gray-50 border-gray-200" : "bg-[#0A0A0A] border-[#F27D26]/30 shadow-[inset_0_0_12px_rgba(242,125,38,0.05)]")}>
              {!isPrint && <Target size={14} className="text-[#F27D26] mb-1" />}
              <span className={cn("text-[9px] font-black uppercase tracking-tighter mb-1", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Score</span>
              <span className={cn("text-lg font-black", isPrint ? "text-black" : "text-[#F27D26]")}>{player.score}</span>
            </div>
            <div className={cn("p-3 rounded-xl border flex flex-col items-center", isPrint ? "bg-gray-50 border-gray-200" : "bg-[#0A0A0A] border-[#2A2B2F]")}>
              {!isPrint && <TrendingUp size={14} className="text-blue-400 mb-1" />}
              <span className={cn("text-[9px] font-black uppercase tracking-tighter mb-1", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Streak</span>
              <span className={cn("text-lg font-black", isPrint ? "text-black" : "text-white")}>{player.maxStreak}</span>
            </div>
          </div>

          {/* Detailed Insights Grid */}
          <div className={cn("grid grid-cols-2 gap-4 p-4 rounded-2xl border mb-6", isPrint ? "bg-gray-50 border-gray-200" : "bg-[#0A0A0A]/50 border-[#2A2B2F]")}>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Played</span>
                <span className={cn("text-[11px] font-bold", isPrint ? "text-black" : "text-white")}>{player.played}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Wins</span>
                <span className={cn("text-[11px] font-bold", isPrint ? "text-green-600" : "text-green-500")}>{player.wins}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Draws</span>
                <span className={cn("text-[11px] font-bold", isPrint ? "text-gray-600" : "text-slate-400")}>{player.draws}</span>
              </div>
            </div>
            <div className={cn("space-y-1 border-l pl-4", isPrint ? "border-gray-200" : "border-[#2A2B2F]")}>
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Best</span>
                <span className={cn("text-[11px] font-bold", isPrint ? "text-yellow-600" : "text-yellow-400")}>{player.bestScore} pts</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Avg</span>
                <span className={cn("text-[11px] font-bold", isPrint ? "text-blue-600" : "text-blue-400")}>{player.avgScore}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={cn("text-[9px] font-black uppercase tracking-widest", isPrint ? "text-gray-400" : "text-[#8E9299]")}>Diff</span>
                <span className={cn("text-[11px] font-bold", isPrint ? (player.pointsDiff >= 0 ? "text-blue-600" : "text-red-600") : (player.pointsDiff >= 0 ? "text-blue-400" : "text-red-400"))}>
                  {player.pointsDiff > 0 ? `+${player.pointsDiff}` : player.pointsDiff}
                </span>
              </div>
            </div>
          </div>

          {/* Heroic Quote/Insight */}
          <div className="relative mb-6">
            <div className="absolute -left-2 top-0 text-3xl text-[#F27D26]/20 font-serif">"</div>
            <p className="text-[11px] text-[#8E9299] italic leading-relaxed px-4 text-center">
              {index === 0 ? (
                `The undisputed ruler of the arena. With a devastating ${player.maxStreak}-match win streak, they've redefined tournament dominance.`
              ) : index === 1 ? (
                `A relentless warrior who pushed the limits. Their average of ${player.avgScore} points per match kept every opponent on edge.`
              ) : index === 2 ? (
                `A master of precision and strategy. Securing ${player.wins} victories through sheer tactical brilliance.`
              ) : (
                `A true hero who fought with honor. Their peak performance of ${player.bestScore} points shows the potential of a future champion.`
              )}
            </p>
            <div className="absolute -right-2 bottom-0 text-3xl text-[#F27D26]/20 font-serif">"</div>
          </div>

          {/* Official Footer */}
          <div className={cn("grid grid-cols-2 gap-8 pt-4 border-t", isPrint ? "border-gray-200" : "border-white/5")}>
             <div className="text-center">
               <div className={cn("h-8 border-b-2 mb-1 border-dotted flex items-end justify-center", isPrint ? "border-black" : "border-white/20")}>
                  <p className={cn("font-serif italic text-sm opacity-50", isPrint ? "text-black" : "text-white")}>School Official</p>
               </div>
               <p className={cn("text-[7px] font-black uppercase tracking-widest", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Signature</p>
             </div>
             <div className="text-center">
               <div className={cn("h-8 border-b-2 mb-1 border-dotted flex items-end justify-center", isPrint ? "border-black" : "border-white/20")}>
                  <p className={cn("font-mono text-[10px]", isPrint ? "text-black" : "text-white")}>{new Date().toLocaleDateString()}</p>
               </div>
               <p className={cn("text-[7px] font-black uppercase tracking-widest", isPrint ? "text-gray-500" : "text-[#8E9299]")}>Date Issued</p>
             </div>
          </div>
        </div>

        {/* Bottom Bar Decorative */}
        <div className={cn(
          "h-1 w-full bg-gradient-to-r",
          index === 0 ? "from-yellow-400 via-yellow-200 to-yellow-600" : "from-[#F27D26] to-transparent"
        )} />
      </div>
    </motion.div>
  );
}

function TournamentDetail({ id, onBack, user, syncToCloud, showConfirm }: { id: number; onBack: () => void; user: User | null; syncToCloud: (isManual?: boolean) => void; showConfirm: any }) {
  const [activeTab, setActiveTab] = useState<'players' | 'control' | 'matches' | 'standings' | 'stats' | 'quick-entry' | 'podium' | 'rules'>('players');
  const [isEditing, setIsEditing] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const tournament = useLiveQuery(() => tournamentService.getTournament(id));
  const players = useLiveQuery(() => tournamentService.getPlayers(id), [id]);
  const matches = useLiveQuery(() => db.matches.where('tournamentId').equals(id).toArray(), [id]);
  const preRegistered = useLiveQuery(() => tournamentService.getPreRegisteredPlayers());

  const [newPlayerName, setNewPlayerName] = useState('');
  const [showPreReg, setShowPreReg] = useState(false);
  const [preRegSearch, setPreRegSearch] = useState('');
  const [preRegTagFilter, setPreRegTagFilter] = useState('all');
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState(false);

  const handleAddPlayer = async (name?: string) => {
    const playerName = name || newPlayerName;
    if (!playerName) return;
    try {
      await tournamentService.addPlayer(id, playerName);
      if (!name) setNewPlayerName('');
    } catch (error: any) {
      showConfirm('Duplicate Player', error.message, () => {}, 'primary');
    }
  };

  const handleAddFromPreReg = async (p: any) => {
    if (players?.find(player => player.name === p.name)) {
      showConfirm('Duplicate Player', 'This player is already in the tournament.', () => {}, 'primary');
      return;
    }
    await tournamentService.addFromPreReg(id, p);
    syncToCloud();
  };

  const preRegTags = useMemo(() => {
    const set = new Set<string>();
    preRegistered?.forEach(p => {
      p.tags?.forEach(t => { if (t) set.add(t); });
      if (p.group) set.add(p.group);
      if (p.class) set.add(p.class);
    });
    return Array.from(set).sort();
  }, [preRegistered]);

  const filteredPreReg = preRegistered?.filter(pr => {
    const isAlreadyIn = players?.find(p => p.name === pr.name);
    if (isAlreadyIn) return false;
    
    const term = preRegSearch.toLowerCase();
    const ageInfo = calculatePlayerAge(pr.dob);
    const ageStr = ageInfo ? `${ageInfo.age}` : '';
    const matchesSearch = !term || 
      pr.name.toLowerCase().includes(term) || 
      (pr.playerId || '').toLowerCase().includes(term) ||
      (pr.class || '').toLowerCase().includes(term) || 
      (pr.dob || '').toLowerCase().includes(term) ||
      (ageInfo && (ageInfo.formatted.toLowerCase().includes(term) || ageStr === term)) ||
      (pr.tags || []).some(t => t.toLowerCase().includes(term)) ||
      (pr.group || '').toLowerCase().includes(term);

    const matchesTag = preRegTagFilter === 'all' || 
      (pr.tags && pr.tags.includes(preRegTagFilter)) || 
      pr.group === preRegTagFilter ||
      pr.class === preRegTagFilter;
    
    return matchesSearch && matchesTag;
  });

  const handleAddAllFiltered = async () => {
    if (!filteredPreReg || filteredPreReg.length === 0) return;
    showConfirm(
      'Add All Filtered',
      `Are you sure you want to add all ${filteredPreReg.length} filtered players to the tournament?`,
      async () => {
        const playersData = filteredPreReg.map(p => ({ name: p.name, id: p.id }));
        await tournamentService.bulkAddPlayers(id, playersData);
        syncToCloud();
      },
      'primary'
    );
  };

  const handleDeleteAllPlayers = () => {
    if (!players || players.length === 0) return;
    showConfirm(
      'Delete All Players',
      'Are you sure you want to remove all players from this tournament? This cannot be undone.',
      async () => {
        await tournamentService.deleteAllPlayers(id);
      },
      'danger'
    );
  };

  const [isStarting, setIsStarting] = useState(false);

  const handleStartTournament = async () => {
    setIsStarting(true);
    try {
      await tournamentService.generateMatches(id);
    } finally {
      setIsStarting(false);
    }
  };

  const handleResetTournament = () => {
    showConfirm(
      'Reset Bracket?',
      'This will delete all current matches and results. The tournament will return to "Draft" status so you can add/remove players. Continue?',
      async () => {
        await tournamentService.resetMatches(id);
        setActiveTab('players');
      },
      'danger'
    );
  };

  const [isSafeDeleteOpen, setIsSafeDeleteOpen] = useState(false);
  const [isArchivingDelete, setIsArchivingDelete] = useState(false);
  const [existingArchiveTime, setExistingArchiveTime] = useState<number | null>(null);

  const handleDeleteTournament = async () => {
    try {
      const existing = tournament
        ? await db.savedStandings
            .filter(s => s.sourceTournamentId === id || s.tournamentName === tournament.name)
            .first()
        : undefined;
      setExistingArchiveTime(existing?.completedAt || existing?.lastUpdated || null);
    } catch {
      setExistingArchiveTime(null);
    }
    setIsSafeDeleteOpen(true);
  };

  const handleArchiveAndDelete = async () => {
    if (isArchivingDelete) return;
    setIsArchivingDelete(true);
    try {
      await archiveTournamentToDb(id, { preferUpdateExisting: true });
      await tournamentService.deleteTournament(id);
      setIsSafeDeleteOpen(false);
      syncToCloud();
      onBack();
    } catch (err) {
      console.error('Archive & delete error:', err);
      setIsArchivingDelete(false);
    }
  };

  const handleForceDeleteWithoutArchive = async () => {
    if (isArchivingDelete) return;
    setIsArchivingDelete(true);
    try {
      await tournamentService.deleteTournament(id);
      setIsSafeDeleteOpen(false);
      syncToCloud();
      onBack();
    } finally {
      setIsArchivingDelete(false);
    }
  };

  const handleExportExcel = () => {
    if (!tournament || !players || !matches) return;

    // 1. Tournament Info
    const infoData = [
      { Field: 'Tournament Name', Value: tournament.name },
      { Field: 'Sport', Value: tournament.sport },
      { Field: 'Type', Value: tournament.type.replace('_', ' ').toUpperCase() },
      { Field: 'Status', Value: tournament.status.toUpperCase() },
      { Field: 'Match Format', Value: `Best of ${tournament.bestOf}` },
      { Field: 'Created At', Value: new Date(tournament.createdAt).toLocaleString() },
      { Field: 'Total Players', Value: players.length },
      { Field: 'Total Matches', Value: matches.length }
    ];

    // 2. Standings
    const pointMode = tournament.pointCalculationMode ?? 'fixed_match';
    const pWin = tournament.pointsPerWin ?? 2;
    const pLoss = tournament.pointsPerLoss ?? 1;
    const pDraw = tournament.pointsPerDraw ?? 0;
    const pForfeit = tournament.pointsPerForfeit ?? 0;
    const pSetWon = tournament.pointsPerSetWon ?? 1;
    const winBonus = tournament.winBonusPoints ?? 0;
    const tieBreakerRule = tournament.tieBreakerRule ?? 'h2h_first';

    const standingsData = players.map(p => {
      const pMatches = matches.filter(m => m.status === 'completed' && (m.player1Id === p.id || m.player2Id === p.id));
      const wins = pMatches.filter(m => m.winnerId === p.id).length;
      const normalLosses = pMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && !m.isForfeit).length;
      const forfeitLosses = pMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && m.isForfeit).length;
      const draws = pMatches.filter(m => m.winnerId === null).length;
      const pointsFor = pMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score1 : m.score2), 0);
      const pointsAgainst = pMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score2 : m.score1), 0);
      
      let score = 0;
      if (pointMode === 'sets_won') {
        score = (pointsFor * pSetWon) + (wins * winBonus) + (forfeitLosses * pForfeit);
      } else {
        score = (wins * pWin) + (normalLosses * pLoss) + (draws * pDraw) + (forfeitLosses * pForfeit);
      }
      
      return {
        'Player Name': p.name,
        'Played': pMatches.length,
        'Wins': wins,
        'Losses': normalLosses + forfeitLosses,
        'Points For': pointsFor,
        'Points Against': pointsAgainst,
        'Points Diff': pointsFor - pointsAgainst,
        'Score': score
      };
    }).sort((a, b) => {
      if (b.Wins !== a.Wins) return b.Wins - a.Wins;
      if (b.Score !== a.Score) return b.Score - a.Score;
      if (b['Points Diff'] !== a['Points Diff']) return b['Points Diff'] - a['Points Diff'];
      
      const pA = players.find(p => p.name === a['Player Name']);
      const pB = players.find(p => p.name === b['Player Name']);
      if (pA && pB && tieBreakerRule === 'h2h_first') {
        const directMatches = matches.filter(m => 
          m.status === 'completed' && 
          ((m.player1Id === pA.id && m.player2Id === pB.id) || 
           (m.player1Id === pB.id && m.player2Id === pA.id))
        );
        let aH2HWins = 0;
        let bH2HWins = 0;
        directMatches.forEach(m => {
          if (m.winnerId === pA.id) aH2HWins++;
          else if (m.winnerId === pB.id) bH2HWins++;
        });
        if (bH2HWins !== aH2HWins) return bH2HWins - aH2HWins;
      }

      if (b['Points For'] !== a['Points For']) return b['Points For'] - a['Points For'];

      return a['Player Name'].localeCompare(b['Player Name']);
    });

    // 3. Matches
    const matchesData = matches.map(m => {
      const p1 = players.find(p => p.id === m.player1Id)?.name || 'TBD';
      const p2 = players.find(p => p.id === m.player2Id)?.name || 'TBD';
      const winner = players.find(p => p.id === m.winnerId)?.name || (m.status === 'completed' ? 'Draw' : 'Pending');
      
      return {
        'Round': m.round,
        'Match #': m.matchOrder + 1,
        'Player 1': p1,
        'Player 2': p2,
        'Score 1': m.score1,
        'Score 2': m.score2,
        'Status': m.status.toUpperCase(),
        'Winner': winner,
        'Forfeit': m.isForfeit ? 'Yes' : 'No'
      };
    }).sort((a, b) => a.Round - b.Round || a['Match #'] - b['Match #']);

    // Create Workbook
    const wb = XLSX.utils.book_new();
    
    const wsInfo = XLSX.utils.json_to_sheet(infoData);
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info');

    const wsStandings = XLSX.utils.json_to_sheet(standingsData);
    XLSX.utils.book_append_sheet(wb, wsStandings, 'Standings');

    const wsMatches = XLSX.utils.json_to_sheet(matchesData);
    XLSX.utils.book_append_sheet(wb, wsMatches, 'Matches');

    // Download
    XLSX.writeFile(wb, `${tournament.name.replace(/\s+/g, '_')}_Report.xlsx`);
  };

  if (!tournament) return (
    <div className="py-20 text-center">
      <p className="text-[#8E9299]">Tournament not found or loading...</p>
      <Button variant="ghost" onClick={onBack} className="mt-4 no-print">Return to List</Button>
    </div>
  );

  const totalMatches = matches?.length || 0;
  const completedMatches = matches?.filter(m => m.status === 'completed').length || 0;
  const progressPercent = totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex items-center gap-4 no-print px-2 sm:px-0">
        <button 
          onClick={onBack}
          className="group flex items-center gap-2 text-[#8E9299] hover:text-white transition-colors p-2 -ml-2"
        >
          <div className="w-8 h-8 rounded-full bg-[#151619] border border-[#2A2B2F] flex items-center justify-center group-hover:border-[#F27D26] group-hover:text-[#F27D26] transition-all">
            <ArrowLeft size={16} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.2em]">Back to Tournaments</span>
        </button>
      </div>

      {/* Header Info */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-[#151619] p-6 sm:p-8 rounded-3xl border border-[#2A2B2F] shadow-2xl relative overflow-hidden group no-print">
        <div className="absolute top-0 right-0 w-64 h-64 bg-[#F27D26]/5 rounded-full -mr-32 -mt-32 blur-3xl" />
        
        <div className="relative z-10">
          <div className="flex items-center gap-3 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.2em] mb-3">
            <div className="w-1.5 h-1.5 rounded-full bg-[#F27D26] animate-pulse" />
            {tournament.sport} • {tournament.type.replace('_', ' ')} • Best of {tournament.bestOf}
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tighter uppercase italic text-white group-hover:text-[#F27D26] transition-colors duration-500">{tournament.name}</h2>
          <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-3 text-[#8E9299] text-[10px] font-mono uppercase tracking-widest">
            <span className="flex items-center gap-1.5"><Calendar size={12} className="text-[#F27D26]" /> {format(tournament.createdAt, 'MMM dd, yyyy')}</span>
            <span className="w-1 h-1 rounded-full bg-[#2A2B2F]" />
            <span className={cn(
              "font-bold",
              tournament.status === 'active' ? "text-green-500" : 
              tournament.status === 'completed' ? "text-blue-500" : "text-yellow-500"
            )}>
              {tournament.status.toUpperCase()}
            </span>
            {tournament.status === 'active' && (
              <>
                <span className="w-1 h-1 rounded-full bg-[#2A2B2F]" />
                <span className="text-[#F27D26] font-bold"> PROGRESS: {progressPercent}%</span>
              </>
            )}
          </div>
          {tournament.status === 'active' && (
            <div className="mt-4 w-full max-w-xs space-y-1">
              <div className="h-1 bg-[#0A0A0A] border border-[#2A2B2F] rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${progressPercent}%` }}
                  className="h-full bg-[#F27D26]"
                />
              </div>
              <div className="flex justify-between text-[7px] font-mono text-[#8E9299]">
                <span>{completedMatches} / {totalMatches} MATCHES</span>
              </div>
            </div>
          )}
        </div>
        
        <div className="flex flex-wrap gap-3 no-print relative z-10">
          {user && (
            <button 
              onClick={() => syncToCloud(true)}
              className="h-11 px-4 rounded-lg bg-[#2A2B2F]/50 text-[#8E9299] hover:text-[#F27D26] border border-[#2A2B2F] hover:border-[#F27D26]/30 flex items-center gap-2 transition-all group"
              title="Upload tournament changes to cloud"
            >
              <Cloud size={18} className="group-hover:scale-110 transition-transform" />
              <span className="text-[10px] font-black uppercase tracking-widest">Upload Changes</span>
            </button>
          )}
          {tournament.status === 'draft' && (
            <>
              <Button variant="secondary" className="h-11 px-6" onClick={() => setIsEditing(true)}>
                <Settings size={18} /> EDIT
              </Button>
              <Button onClick={handleStartTournament} disabled={(players?.length || 0) < 2 || isStarting} className="h-11 px-8">
                <Play size={18} fill="currentColor" />
                {isStarting ? 'GENERATING...' : 'GENERATE BRACKET'}
              </Button>
            </>
          )}
          {tournament.status === 'active' && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={handleResetTournament} className="h-11 px-4 border-red-500/20 hover:bg-red-500/10 text-red-400">
                <RefreshCw size={18} /> RESET BRACKET
              </Button>
              {(matches?.length || 0) > 0 && matches?.every(m => m.status === 'completed') && (
                <Button
                  variant="secondary"
                  onClick={() => showConfirm(
                    'Complete Tournament',
                    'Mark this tournament as Completed? You can reopen it anytime.',
                    async () => {
                      await tournamentService.updateTournament(id, { status: 'completed' });
                      syncToCloud();
                    },
                    'primary'
                  )}
                  className="h-11 px-4 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300"
                >
                  <CheckCircle2 size={18} /> FINISH EVENT
                </Button>
              )}
              <Button onClick={() => setActiveTab('control')} variant="secondary" className="h-11 px-4 border-[#F27D26]/30 text-[#F27D26] hover:bg-[#F27D26]/10">
                <Radio size={18} /> CONTROL DESK
              </Button>
              <Button onClick={() => setIsQuickEntryOpen(true)} className="h-11 px-8 shadow-xl shadow-[#F27D26]/30">
                <Zap size={18} fill="currentColor" /> QUICK ENTRY
              </Button>
            </div>
          )}
          {tournament.status === 'completed' && (
            <Button
              variant="secondary"
              onClick={() => showConfirm(
                'Reopen Tournament',
                'Reopen this event to edit scores or run additional matches?',
                async () => {
                  await tournamentService.updateTournament(id, { status: 'active' });
                  syncToCloud();
                },
                'primary'
              )}
              className="h-11 px-5 border-amber-500/30 text-amber-300 hover:bg-amber-500/10"
            >
              <RefreshCw size={16} /> REOPEN EVENT
            </Button>
          )}
          <div className="flex gap-2">
            <Button 
              variant="secondary" 
              className="w-11 h-11 p-0 rounded-xl" 
              onClick={() => {
                if (navigator.share) {
                  navigator.share({
                    title: `Tournament Hero: ${tournament.name}`,
                    text: `Check out the ${tournament.sport} tournament: ${tournament.name}`,
                    url: window.location.href
                  }).catch(() => {});
                } else {
                  navigator.clipboard.writeText(window.location.href);
                  // Could add a toast here
                }
              }} 
            >
              <Share2 size={18} />
            </Button>
            <Button variant="secondary" className="w-11 h-11 p-0 rounded-xl" onClick={handleExportExcel}>
              <Download size={18} />
            </Button>
            <Button variant="danger" className="w-11 h-11 p-0 rounded-xl" onClick={handleDeleteTournament}>
              <Trash2 size={18} />
            </Button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isEditing && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <Card className="max-w-md w-full p-6 space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-bold">Edit Tournament</h2>
                <p className="text-[#8E9299] text-sm mt-1">Update event configuration</p>
              </div>
              <EditForm 
                tournament={tournament} 
                onSubmit={async (data) => {
                  await tournamentService.updateTournament(id, data);
                  setIsEditing(false);
                }} 
                onCancel={() => setIsEditing(false)} 
              />
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Standing Save Warning Modal: Always warn before deleting a tournament, allow ignoring */}
      {isSafeDeleteOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
          onClick={() => !isArchivingDelete && setIsSafeDeleteOpen(false)}
        >
          <div className="max-w-md w-full" onClick={(e) => e.stopPropagation()}>
          <Card
            className={cn(
              "w-full p-6 space-y-5 bg-[#141519]",
              existingArchiveTime ? "border-emerald-500/40" : "border-amber-500/50"
            )}
          >
            <div className="flex items-start gap-3">
              <div className={cn(
                "w-11 h-11 rounded-xl border flex items-center justify-center shrink-0",
                existingArchiveTime
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-400"
              )}>
                {existingArchiveTime ? <CheckCircle2 size={22} /> : <AlertTriangle size={22} />}
              </div>
              <div>
                <h2 className="text-lg font-black uppercase italic text-white leading-tight">
                  {existingArchiveTime ? 'Delete Tournament?' : 'Warning: Save Standings First!'}
                </h2>
                <p className="text-xs text-[#8E9299] mt-1 leading-relaxed">
                  {existingArchiveTime ? (
                    <>
                      <strong className="text-white">&ldquo;{tournament.name}&rdquo;</strong> এর স্ট্যান্ডিং ইতিমধ্যে{' '}
                      <strong className="text-emerald-400">
                        {format(existingArchiveTime, 'MMM dd, yyyy')}
                      </strong>{' '}
                      তারিখে Saved Standings-এ সংরক্ষিত আছে। ডিলিট করার আগে কি সর্বশেষ আপডেটটি আবার সেভ করবেন?
                    </>
                  ) : (
                    <>
                      <strong className="text-white">&ldquo;{tournament.name}&rdquo;</strong> এর স্ট্যান্ডিং এখনো{' '}
                      <strong className="text-amber-300">Saved Standings</strong>-এ সেভ করা হয়নি।
                      {(matches || []).filter(m => m.status === 'completed').length > 0 && (
                        <> এতে <strong className="text-[#F27D26]">{(matches || []).filter(m => m.status === 'completed').length}টি সম্পন্ন ম্যাচ</strong> আছে।</>
                      )}{' '}
                      ডিলিট করলে এই টুর্নামেন্টের সব ডেটা মুছে যাবে—চাইলে আগে সেভ করে নিতে পারেন অথবা ওয়ার্নিং ইগনোর করে সরাসরি ডিলিট করতে পারেন।
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={isArchivingDelete}
                onClick={handleArchiveAndDelete}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50"
              >
                <CheckCircle2 size={16} />
                {isArchivingDelete
                  ? 'Saving & Deleting...'
                  : existingArchiveTime
                  ? 'Update Saved Standing & Delete'
                  : 'Save Standings & Delete (Recommended)'}
              </button>
              <button
                type="button"
                disabled={isArchivingDelete}
                onClick={handleForceDeleteWithoutArchive}
                className="w-full h-10 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-black uppercase tracking-wider disabled:opacity-50"
              >
                {existingArchiveTime ? 'Delete Tournament Now' : 'Ignore Warning & Delete'}
              </button>
              <button
                type="button"
                disabled={isArchivingDelete}
                onClick={() => setIsSafeDeleteOpen(false)}
                className="w-full h-9 rounded-xl bg-[#2A2B2F] hover:bg-[#3A3B40] text-zinc-200 text-xs font-bold disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </Card>
          </div>
        </div>
      )}

      {/* Offline Guide Banner */}
      <Card className="bg-[#F27D26]/10 border-[#F27D26]/30 p-3">
        <div className="flex items-start gap-3">
          <div className="p-1.5 bg-[#F27D26] rounded text-white">
            <Settings size={14} />
          </div>
          <div>
            <h4 className="font-bold text-xs">Cloud Sync & Offline Mode</h4>
            <p className="text-[10px] text-[#8E9299] mt-0.5">
              Login with Gmail to sync your data across devices. For offline use: Open this in Chrome/Safari, tap <span className="text-white font-bold">Share</span>, and select <span className="text-white font-bold">"Add to Home Screen"</span>.
            </p>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex bg-[#151619] p-1 rounded-2xl border border-[#2A2B2F] overflow-x-auto no-scrollbar no-print snap-x snap-mandatory">
        {[
          { id: 'players', label: 'Players', icon: Users },
          { id: 'control', label: 'Control Desk', icon: Radio },
          { id: 'podium', label: 'Podium', icon: Star },
          { id: 'quick-entry', label: 'Quick Entry', icon: Edit2 },
          { id: 'matches', label: 'Matches', icon: List },
          { id: 'standings', label: 'Standings', icon: Trophy },
          { id: 'stats', label: 'Stats', icon: BarChart3 },
          { id: 'rules', label: 'Rules & Config', icon: Settings },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id as any);
              setSelectedPlayerId(null);
            }}
            className={cn(
              "px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-all relative whitespace-nowrap snap-start",
              activeTab === tab.id ? "bg-[#2A2B2F] text-[#F27D26] shadow-lg" : "text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]/50"
            )}
          >
            <tab.icon size={14} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="py-4">
        {activeTab === 'players' && (
          <div className="space-y-6">
            {tournament.status === 'draft' && (
              <div className="space-y-4">
                <div className="flex gap-2 max-w-md">
                  <div className="flex-1">
                    <Input label="Add Player" value={newPlayerName} onChange={e => setNewPlayerName(e.target.value)} placeholder="Full Name" />
                  </div>
                  <div className="flex items-end pb-0.5">
                    <Button onClick={() => handleAddPlayer()} className="h-[42px]">
                      <UserPlus size={18} />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="secondary" className="text-xs py-1.5" onClick={() => setShowPreReg(!showPreReg)}>
                    <Users size={14} />
                    {showPreReg ? 'HIDE CLUB LIST' : 'ADD FROM CLUB LIST'}
                  </Button>
                  {players && players.length > 0 && (
                    <Button variant="ghost" className="text-xs py-1.5 text-red-500 hover:bg-red-500/10" onClick={handleDeleteAllPlayers}>
                      <Trash2 size={14} />
                      DELETE ALL PLAYERS
                    </Button>
                  )}
                </div>

                {showPreReg && (
                  <Card className="p-4 bg-[#0A0A0A] border-dashed border-[#2A2B2F] space-y-4">
                    <div className="flex flex-col md:flex-row gap-2">
                      <div className="flex-1 relative">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                        <input 
                          type="text" 
                          placeholder="Search club list by name, tag, or class..." 
                          className="w-full bg-[#151619] border border-[#2A2B2F] rounded py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:border-[#F27D26]"
                          value={preRegSearch}
                          onChange={e => setPreRegSearch(e.target.value)}
                        />
                      </div>
                      <select 
                        className="bg-[#151619] border border-[#2A2B2F] rounded py-1.5 px-3 text-xs focus:outline-none focus:border-[#F27D26]"
                        value={preRegTagFilter}
                        onChange={e => setPreRegTagFilter(e.target.value)}
                      >
                        <option value="all">All Tags & Classes</option>
                        {preRegTags.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      {filteredPreReg && filteredPreReg.length > 0 && (
                        <Button variant="secondary" className="text-[10px] py-1.5 h-auto" onClick={handleAddAllFiltered}>
                          ADD ALL ({filteredPreReg.length})
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                      {filteredPreReg?.map(p => (
                        <button 
                          key={p.id} 
                          onClick={() => handleAddFromPreReg(p)}
                          className="text-left p-2 bg-[#151619] border border-[#2A2B2F] rounded hover:border-[#F27D26] transition-colors flex items-center justify-between group"
                        >
                          <div className="flex flex-col min-w-0 flex-1 mr-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="text-xs font-medium truncate text-white">{p.name}</span>
                              {p.playerId && (
                                <span className="text-[8px] font-mono bg-[#F27D26]/10 text-[#F27D26] border border-[#F27D26]/20 px-1 py-0.2 rounded shrink-0">
                                  {p.playerId}
                                </span>
                              )}
                              {p.dob && calculatePlayerAge(p.dob) && (
                                <span className="text-[8px] bg-emerald-500/15 text-emerald-400 font-bold px-1 py-0.2 rounded shrink-0">
                                  {calculatePlayerAge(p.dob)?.formatted}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {p.class && (
                                <span className="text-[8px] bg-white/10 text-white/80 px-1 rounded">
                                  {p.class}
                                </span>
                              )}
                              {p.tags && p.tags.length > 0 ? (
                                p.tags.slice(0, 2).map((t, idx) => (
                                  <span key={idx} className="text-[8px] bg-[#F27D26]/10 text-[#F27D26] font-bold px-1 rounded truncate max-w-[80px]">
                                    #{t}
                                  </span>
                                ))
                              ) : p.group ? (
                                <span className="text-[8px] text-[#F27D26] font-bold uppercase">{p.group}</span>
                              ) : null}
                            </div>
                          </div>
                          <Plus size={12} className="text-[#8E9299] group-hover:text-[#F27D26] shrink-0" />
                        </button>
                      ))}
                      {filteredPreReg?.length === 0 && (
                        <div className="col-span-full py-4 text-center text-xs text-[#8E9299]">
                          {preRegSearch || preRegTagFilter !== 'all' ? 'No matching players found.' : 'Club list is empty.'}
                        </div>
                      )}
                    </div>
                  </Card>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {players?.map((p, i) => (
                <Card key={p.id} className="p-3 flex items-center justify-between group">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-mono text-[#2A2B2F] font-bold">#{i + 1}</span>
                    <span className="font-medium">{p.name}</span>
                  </div>
                  {tournament.status === 'draft' && (
                    <button onClick={async () => {
                      await tournamentService.deletePlayer(p.id!);
                    }} className="text-[#2A2B2F] hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100">
                      <Trash2 size={16} />
                    </button>
                  )}
                </Card>
              ))}
              {players?.length === 0 && (
                <div className="col-span-full py-12 text-center text-[#8E9299]">
                  No players added yet.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'control' && (
          <OperationsView
            tournament={tournament!}
            players={players || []}
            matches={matches || []}
            syncToCloud={syncToCloud}
            showConfirm={showConfirm}
          />
        )}

        {activeTab === 'podium' && (
          <PodiumView 
            tournament={tournament!} 
            players={players || []} 
            matches={matches || []} 
          />
        )}

        {activeTab === 'quick-entry' && (
          <div className="py-12 text-center border-2 border-dashed border-[#2A2B2F] rounded-2xl bg-[#151619]/30">
            <div className="relative inline-block mb-6">
              <div className="absolute inset-0 bg-[#F27D26]/20 blur-2xl rounded-full" />
              <Zap size={64} className="relative text-[#F27D26] animate-pulse" />
            </div>
            <h3 className="text-2xl font-black uppercase italic tracking-tighter text-white mb-2">Ready for Speed?</h3>
            <p className="text-[#8E9299] text-sm max-w-xs mx-auto mb-8">Launch the full-screen Quick Entry mode for the fastest way to record match results on any device.</p>
            <Button 
              onClick={() => setIsQuickEntryOpen(true)}
              className="h-14 px-8 text-lg shadow-xl shadow-[#F27D26]/20"
            >
              <Zap size={20} fill="currentColor" className="mr-2" />
              OPEN QUICK ENTRY
            </Button>
          </div>
        )}

        {activeTab === 'matches' && (
          <div className="space-y-8">
            {tournament.status === 'draft' ? (
              <div className="py-20 text-center text-[#8E9299]">
                Matches will be generated once you start the tournament.
              </div>
            ) : (
              <MatchList matches={matches || []} players={players || []} user={user} syncToCloud={syncToCloud} showConfirm={showConfirm} bestOf={tournament.bestOf} tournamentName={tournament.name} />
            )}
          </div>
        )}


        {activeTab === 'standings' && (
          selectedPlayerId ? (
            <PlayerTournamentDetail 
              playerId={selectedPlayerId}
              tournament={tournament}
              players={players || []}
              matches={matches || []}
              user={user}
              syncToCloud={syncToCloud}
              showConfirm={showConfirm}
              onClose={() => setSelectedPlayerId(null)}
            />
          ) : (
            <StandingsView 
              tournament={tournament} 
              players={players || []} 
              matches={matches || []} 
              onPlayerClick={setSelectedPlayerId}
              renderSynergySection={(ep, em, isPrint) => (
                <PartnershipSynergySection
                  players={ep}
                  matches={em}
                  isPrint={isPrint}
                  tournamentName={tournament.name}
                />
              )}
            />
          )
        )}

        {activeTab === 'stats' && (
          <StatisticsView tournamentId={id} />
        )}

        {activeTab === 'rules' && (
          <div className="space-y-6 max-w-3xl mx-auto">
            <Card className="p-6 space-y-6 text-left">
              <div className="flex items-center justify-between border-b border-[#2A2B2F] pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-[#F27D26]/10 text-[#F27D26] rounded-xl border border-[#F27D26]/20">
                    <Settings size={24} />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-white">ট্যুর্নামেন্টের নিয়মাবলি ও কনফিগারেশন</h3>
                    <p className="text-xs text-[#8E9299]">Tournament Rules & Point System Configuration</p>
                  </div>
                </div>
                <Button 
                  onClick={() => setIsEditing(true)} 
                  variant="secondary"
                  className="gap-2 text-xs"
                >
                  <Edit2 size={14} /> EDIT RULES
                </Button>
              </div>

              {/* Tournament Basic Specs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[#0A0A0A] p-4 rounded-xl border border-[#2A2B2F]">
                <div>
                  <span className="text-[10px] text-[#8E9299] font-bold uppercase tracking-wider block">Sport</span>
                  <span className="text-sm font-bold text-white">{tournament.sport}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8E9299] font-bold uppercase tracking-wider block">Format</span>
                  <span className="text-sm font-bold text-[#F27D26] capitalize">{tournament.type.replace('_', ' ')}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8E9299] font-bold uppercase tracking-wider block">Match Format</span>
                  <span className="text-sm font-bold text-white">Best of {tournament.bestOf || 3}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8E9299] font-bold uppercase tracking-wider block">Status</span>
                  <span className="text-sm font-bold text-emerald-400 capitalize">{tournament.status}</span>
                </div>
              </div>

              {/* Score Allocation Specs */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-[#8E9299] uppercase tracking-wider flex items-center gap-2">
                  <Trophy size={14} className="text-[#F27D26]" /> পয়েন্ট বন্টন পদ্ধতি (Points Allocation System)
                </h4>
                
                {(tournament.pointCalculationMode ?? 'fixed_match') === 'sets_won' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                        <span className="text-[10px] text-[#8E9299] block font-medium">প্রতি বিজিত সেটে (Per Set Won)</span>
                        <span className="text-xl font-black text-emerald-400">{tournament.pointsPerSetWon ?? 1} Pts</span>
                      </div>
                      <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                        <span className="text-[10px] text-[#8E9299] block font-medium">জয়ে বোনাস (Match Win Bonus)</span>
                        <span className="text-xl font-black text-blue-400">{tournament.winBonusPoints ?? 0} Pts</span>
                      </div>
                      <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                        <span className="text-[10px] text-[#8E9299] block font-medium">ওয়াকওভার (Forfeit)</span>
                        <span className="text-xl font-black text-rose-400">{tournament.pointsPerForfeit ?? 0} Pts</span>
                      </div>
                    </div>
                    <div className="bg-[#0A0A0A] p-3 rounded-xl border border-[#2A2B2F] text-xs text-[#8E9299] leading-relaxed">
                      💡 <span className="text-white font-bold">বিজিত সেট ভিত্তিক পয়েন্ট:</span> খেলোয়াড়গণ জয়ী হওয়া প্রতিটি সেটের জন্য পয়েন্ট পাবেন (যেমন Best of {tournament.bestOf || 3} এর খেলায় ৩-১ সেটে জিতলে বিজয়ী ৩টি সেটের পয়েন্ট {tournament.winBonusPoints ? `+ ${tournament.winBonusPoints} বোনাস` : ''} এবং বিজিত ১টি সেটের পয়েন্ট পাবে)।
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                      <span className="text-[10px] text-[#8E9299] block font-medium">জয়ে পয়েন্ট (Win)</span>
                      <span className="text-xl font-black text-emerald-400">{tournament.pointsPerWin ?? 2} Pts</span>
                    </div>
                    <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                      <span className="text-[10px] text-[#8E9299] block font-medium">পরাজয়ে পয়েন্ট (Loss)</span>
                      <span className="text-xl font-black text-amber-400">{tournament.pointsPerLoss ?? 1} Pts</span>
                    </div>
                    <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                      <span className="text-[10px] text-[#8E9299] block font-medium">ড্রতে পয়েন্ট (Draw)</span>
                      <span className="text-xl font-black text-blue-400">{tournament.pointsPerDraw ?? 0} Pts</span>
                    </div>
                    <div className="bg-[#151619] p-3 rounded-xl border border-[#2A2B2F] text-center">
                      <span className="text-[10px] text-[#8E9299] block font-medium">ওয়াকওভার (Forfeit)</span>
                      <span className="text-xl font-black text-rose-400">{tournament.pointsPerForfeit ?? 0} Pts</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Tie Breaker Spec */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#8E9299] uppercase tracking-wider flex items-center gap-2">
                  <BarChart3 size={14} className="text-[#F27D26]" /> টাই-ব্রেকার পদ্ধতি (Tie-Breaker Method)
                </h4>
                <div className="bg-[#0A0A0A] p-4 rounded-xl border border-[#2A2B2F] flex items-start gap-3">
                  <div className="p-2 bg-[#F27D26]/10 text-[#F27D26] rounded-lg mt-0.5">
                    <CheckCircle2 size={16} />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-white block">
                      {(tournament.tieBreakerRule ?? 'h2h_first') === 'h2h_first' 
                        ? '১. হেড-টু-হেড প্রথম (Head-to-Head First)' 
                        : '১. সরাসরি গ্লোবাল র্যালি পয়েন্ট ব্যবধান (Direct Rally Points Diff)'}
                    </span>
                    <p className="text-xs text-[#8E9299] mt-1 leading-relaxed">
                      {(tournament.tieBreakerRule ?? 'h2h_first') === 'h2h_first'
                        ? 'পয়েন্ট ও জয় সমান হলে প্রথমে দুই খেলোয়ারের মধ্যে সরাসরি মুখোমুখি লড়াইয়ের (H2H) ফল দেখা হয়। এরপর গ্লোবাল র্যালি পয়েন্ট ব্যবধান গণনা হয়।'
                        : 'পয়েন্ট ও জয় সমান হলে হেড-টু-হেড বাইপাস করে সরাসরি সব ম্যাচের মোট র্যালি পয়েন্টের ব্যবধান (Rally Points Scored - Rally Points Conceded) হিসেব করা হবে।'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Custom Guidelines */}
              {tournament.rulesText && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#8E9299] uppercase tracking-wider">অতিরিক্ত নির্দেশিকা (Custom Guidelines)</h4>
                  <div className="bg-[#0A0A0A] p-4 rounded-xl border border-[#2A2B2F] text-xs text-[#E1E2E5] whitespace-pre-line leading-relaxed">
                    {tournament.rulesText}
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}

        <div className="mt-8 pt-8 border-t border-[#2A2B2F] no-print">
          <Button variant="ghost" onClick={onBack} className="gap-2">
            <ArrowLeft size={16} /> RETURN TO LIST
          </Button>
        </div>
      </div>

      {/* Floating Action Button for Quick Entry */}
      {tournament.status === 'active' && (
        <motion.button
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setIsQuickEntryOpen(true)}
          className="fixed bottom-6 right-6 w-16 h-16 bg-[#F27D26] text-white rounded-full shadow-2xl shadow-[#F27D26]/40 flex items-center justify-center z-40 md:hidden"
        >
          <Zap size={28} fill="currentColor" />
        </motion.button>
      )}

      <QuickEntryModal 
        isOpen={isQuickEntryOpen}
        onClose={() => setIsQuickEntryOpen(false)}
        tournamentId={id}
        players={players || []}
        matches={matches || []}
        user={user}
        syncToCloud={syncToCloud}
        showConfirm={showConfirm}
        bestOf={tournament.bestOf}
      />
    </motion.div>
  );
}

function QuickEntryModal({ 
  isOpen, 
  onClose, 
  tournamentId, 
  players, 
  matches, 
  user, 
  syncToCloud, 
  showConfirm,
  bestOf
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  tournamentId: number | null;
  players: Player[]; 
  matches: Match[]; 
  user: User | null; 
  syncToCloud: (isManual?: boolean) => void; 
  showConfirm: any;
  bestOf: number;
}) {
  const [quickP1, setQuickP1] = useState<string>('all');
  const [quickP2, setQuickP2] = useState<string>('all');
  const [quickStatusFilter, setQuickStatusFilter] = useState<'all' | 'pending' | 'completed'>('pending');

  const getPlayerName = (id: number | null) => {
    if (id === null) return 'TBD';
    return players.find(p => p.id === id)?.name || 'Unknown';
  };

  const handleSwap = () => {
    const temp = quickP1;
    setQuickP1(quickP2);
    setQuickP2(temp);
  };

  const handleClear = () => {
    setQuickP1('all');
    setQuickP2('all');
    setQuickStatusFilter('pending');
  };

  const quickEntryMatches = matches.filter(m => 
    quickP1 !== 'all' && quickP2 !== 'all' && quickP1 !== quickP2 &&
    ((m.player1Id?.toString() === quickP1 && m.player2Id?.toString() === quickP2) ||
     (m.player1Id?.toString() === quickP2 && m.player2Id?.toString() === quickP1)) &&
    (quickStatusFilter === 'all' || m.status === quickStatusFilter)
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] bg-[#0A0A0A] flex flex-col no-print"
        >
          {/* Header */}
          <div className="bg-[#151619] border-b border-[#2A2B2F] p-4 flex items-center justify-between sticky top-0 z-20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[#F27D26] rounded-xl flex items-center justify-center text-white shadow-lg shadow-[#F27D26]/20">
                <Zap size={20} fill="currentColor" />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase italic tracking-tighter text-white leading-none">Quick Entry</h3>
                <p className="text-[9px] text-[#8E9299] font-mono uppercase tracking-widest mt-1">Focused Score Mode</p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-[#2A2B2F]/50 flex items-center justify-center text-[#8E9299] hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-3xl mx-auto w-full space-y-4">
            <div className="bg-[#151619] p-4 rounded-2xl border border-[#2A2B2F] relative overflow-hidden shadow-2xl">
              {/* Background Glow */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-[#F27D26]/5 blur-[100px] rounded-full -mr-32 -mt-32 pointer-events-none" />
              
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-black uppercase tracking-[0.3em] text-[#8E9299]">Match Selection</span>
                  {(quickP1 !== 'all' || quickP2 !== 'all') && (
                    <button 
                      onClick={handleClear}
                      className="text-[10px] font-black text-red-500 hover:underline uppercase tracking-widest"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <SearchableSelect 
                    label="P1"
                    placeholder="Search..."
                    value={quickP1}
                    onChange={setQuickP1}
                    isInline
                    isLabelLeft
                    className="w-full"
                    options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                      value: p.id?.toString() || '',
                      label: p.name
                    }))}
                  />
                  
                  <SearchableSelect 
                    label="P2"
                    placeholder="Search..."
                    value={quickP2}
                    onChange={setQuickP2}
                    isInline
                    isLabelLeft
                    className="w-full"
                    options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                      value: p.id?.toString() || '',
                      label: p.name
                    }))}
                  />
                </div>
              </div>
            </div>

            {quickP1 !== 'all' && quickP2 !== 'all' && quickP1 !== quickP2 && (
              <div className="flex items-center justify-center gap-4">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#2A2B2F]" />
                <div className="flex bg-[#151619] p-1 rounded-xl border border-[#2A2B2F] shadow-lg">
                  {(['all', 'pending', 'completed'] as const).map(status => (
                    <button
                      key={status}
                      onClick={() => setQuickStatusFilter(status)}
                      className={cn(
                        "px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all",
                        quickStatusFilter === status 
                          ? "bg-[#F27D26] text-white shadow-lg shadow-[#F27D26]/20" 
                          : "text-[#8E9299] hover:text-white"
                      )}
                    >
                      {status}
                    </button>
                  ))}
                </div>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#2A2B2F]" />
              </div>
            )}

            <AnimatePresence mode="wait">
              {quickP1 !== 'all' && quickP2 !== 'all' && quickP1 === quickP2 ? (
                <motion.div 
                  key="same-player"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-12 bg-yellow-500/5 border border-yellow-500/20 rounded-3xl text-center"
                >
                  <div className="w-16 h-16 bg-yellow-500/10 rounded-full flex items-center justify-center mx-auto mb-4 text-yellow-500">
                    <UserX size={32} />
                  </div>
                  <h4 className="text-white text-xl font-bold mb-2">Mirror Match</h4>
                  <p className="text-sm text-[#8E9299]">Please select two different players to record results.</p>
                </motion.div>
              ) : quickEntryMatches.length > 0 ? (
                <motion.div 
                  key="match-found"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between px-4">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                      <span className="text-[11px] font-black text-green-500 uppercase tracking-[0.2em]">
                        {quickEntryMatches.length} {quickEntryMatches.length === 1 ? 'Match' : 'Matches'} Found
                      </span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-6 pb-20">
                    {quickEntryMatches.map(m => (
                      <MatchCard 
                        key={m.id}
                        match={m}
                        p1Name={getPlayerName(m.player1Id)}
                        p2Name={getPlayerName(m.player2Id)}
                        user={user}
                        syncToCloud={syncToCloud}
                        showConfirm={showConfirm}
                        isSwapped={m.player2Id?.toString() === quickP1}
                        bestOf={bestOf}
                      />
                    ))}
                  </div>
                </motion.div>
              ) : quickP1 !== 'all' && quickP2 !== 'all' ? (
                <motion.div 
                  key="no-match"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-16 bg-[#151619] border border-[#2A2B2F] border-dashed rounded-3xl text-center"
                >
                  <div className="w-20 h-20 bg-[#0A0A0A] rounded-full flex items-center justify-center mx-auto mb-6 text-[#2A2B2F]">
                    <History size={40} />
                  </div>
                  <h4 className="text-white text-xl font-bold mb-2">No History</h4>
                  <p className="text-sm text-[#8E9299] max-w-[240px] mx-auto">
                    No {quickStatusFilter !== 'all' ? quickStatusFilter : ''} matches exist between these two players.
                  </p>
                </motion.div>
              ) : (
                <div className="py-24 text-center border-2 border-dashed border-[#2A2B2F] rounded-3xl bg-[#151619]/20">
                  <div className="relative inline-block mb-8">
                    <div className="absolute inset-0 bg-[#F27D26]/20 blur-3xl rounded-full" />
                    <Edit2 size={64} className="relative text-[#2A2B2F]" />
                  </div>
                  <h4 className="text-white text-2xl font-bold mb-3">Ready to Score?</h4>
                  <p className="text-sm text-[#8E9299] max-w-[280px] mx-auto">Select two players to quickly find and record their match results in this focused view.</p>
                </div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function QuickEntryView({ matches, players, user, syncToCloud, showConfirm, bestOf }: { matches: Match[]; players: Player[]; user: User | null; syncToCloud: (isManual?: boolean) => void; showConfirm: any; bestOf: number }) {
  const [quickP1, setQuickP1] = useState<string>('all');
  const [quickP2, setQuickP2] = useState<string>('all');
  const [quickStatusFilter, setQuickStatusFilter] = useState<'all' | 'pending' | 'completed'>('pending');

  const getPlayerName = (id: number | null) => {
    if (id === null) return 'TBD';
    return players.find(p => p.id === id)?.name || 'Unknown';
  };

  const handleSwap = () => {
    const temp = quickP1;
    setQuickP1(quickP2);
    setQuickP2(temp);
  };

  const handleClear = () => {
    setQuickP1('all');
    setQuickP2('all');
    setQuickStatusFilter('pending');
  };

  const quickEntryMatches = matches.filter(m => 
    quickP1 !== 'all' && quickP2 !== 'all' && quickP1 !== quickP2 &&
    ((m.player1Id?.toString() === quickP1 && m.player2Id?.toString() === quickP2) ||
     (m.player1Id?.toString() === quickP2 && m.player2Id?.toString() === quickP1)) &&
    (quickStatusFilter === 'all' || m.status === quickStatusFilter)
  );

  return (
    <div className="space-y-6">
      <div className="bg-[#151619] p-4 sm:p-8 rounded-2xl border border-[#F27D26]/20 shadow-2xl relative overflow-hidden">
        {/* Decorative Background */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-[#F27D26]/5 blur-3xl rounded-full -mr-16 -mt-16 pointer-events-none" />
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#F27D26] to-[#FF8D36] rounded-xl flex items-center justify-center text-white shadow-lg shadow-[#F27D26]/20">
              <Zap size={24} fill="currentColor" />
            </div>
            <div>
              <h3 className="text-xl font-black uppercase italic tracking-tighter text-white">Quick Score Entry</h3>
              <p className="text-[10px] text-[#8E9299] font-mono uppercase tracking-widest">Fast-track match results</p>
            </div>
          </div>
          
          {(quickP1 !== 'all' || quickP2 !== 'all') && (
            <Button 
              variant="ghost" 
              onClick={handleClear}
              className="self-end sm:self-auto text-[10px] h-8 px-3 text-red-500 hover:bg-red-500/10 border border-red-500/20"
            >
              <Trash2 size={14} /> CLEAR SELECTION
            </Button>
          )}
        </div>

        <div className="relative flex flex-col gap-2 mb-6">
          <div className="grid grid-cols-2 gap-2">
            <SearchableSelect 
              label="P1"
              placeholder="Search Player 1..."
              value={quickP1}
              onChange={setQuickP1}
              isInline
              isLabelLeft
              className="w-full"
              options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                value: p.id?.toString() || '',
                label: p.name
              }))}
            />
            
            <SearchableSelect 
              label="P2"
              placeholder="Search Player 2..."
              value={quickP2}
              onChange={setQuickP2}
              isInline
              isLabelLeft
              className="w-full"
              options={players.sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
                value: p.id?.toString() || '',
                label: p.name
              }))}
            />
          </div>
        </div>

        {quickP1 !== 'all' && quickP2 !== 'all' && quickP1 !== quickP2 && (
          <div className="flex flex-wrap items-center gap-3 py-4 border-t border-[#2A2B2F]/50 mb-6">
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#8E9299] font-black mr-2">Status:</span>
            <div className="flex bg-[#0A0A0A] p-1 rounded-lg border border-[#2A2B2F]">
              {(['all', 'pending', 'completed'] as const).map(status => (
                <button
                  key={status}
                  onClick={() => setQuickStatusFilter(status)}
                  className={cn(
                    "px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-md transition-all",
                    quickStatusFilter === status 
                      ? "bg-[#F27D26] text-white shadow-lg" 
                      : "text-[#8E9299] hover:text-white"
                  )}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {quickP1 !== 'all' && quickP2 !== 'all' && quickP1 === quickP2 ? (
            <motion.div 
              key="same-player"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-8 bg-yellow-500/5 border border-yellow-500/20 rounded-2xl text-center"
            >
              <div className="w-12 h-12 bg-yellow-500/10 rounded-full flex items-center justify-center mx-auto mb-4 text-yellow-500">
                <UserX size={24} />
              </div>
              <h4 className="text-white font-bold mb-1">Mirror Match?</h4>
              <p className="text-xs text-[#8E9299]">Please select two different players to record a result.</p>
            </motion.div>
          ) : quickEntryMatches.length > 0 ? (
            <motion.div 
              key="match-found"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between px-2">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                  <span className="text-[10px] font-black text-green-500 uppercase tracking-[0.2em]">
                    {quickEntryMatches.length} {quickEntryMatches.length === 1 ? 'Match' : 'Matches'} Ready
                  </span>
                </div>
              </div>
              
              <div className="grid grid-cols-1 gap-4">
                {quickEntryMatches.map(m => (
                  <MatchCard 
                    key={m.id}
                    match={m}
                    p1Name={getPlayerName(m.player1Id)}
                    p2Name={getPlayerName(m.player2Id)}
                    user={user}
                    syncToCloud={syncToCloud}
                    showConfirm={showConfirm}
                    isSwapped={m.player2Id?.toString() === quickP1}
                    bestOf={bestOf}
                  />
                ))}
              </div>
            </motion.div>
          ) : quickP1 !== 'all' && quickP2 !== 'all' ? (
            <motion.div 
              key="no-match"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-12 bg-[#0A0A0A] border border-[#2A2B2F] border-dashed rounded-2xl text-center"
            >
              <div className="w-16 h-16 bg-[#151619] rounded-full flex items-center justify-center mx-auto mb-4 text-[#2A2B2F]">
                <History size={32} />
              </div>
              <h4 className="text-white font-bold mb-1">No History Found</h4>
              <p className="text-xs text-[#8E9299] max-w-[200px] mx-auto">
                No {quickStatusFilter !== 'all' ? quickStatusFilter : ''} matches exist between these players.
              </p>
            </motion.div>
          ) : (
            <div className="py-16 text-center border-2 border-dashed border-[#2A2B2F] rounded-2xl bg-[#0A0A0A]/30">
              <div className="relative inline-block mb-6">
                <div className="absolute inset-0 bg-[#F27D26]/20 blur-2xl rounded-full" />
                <Edit2 size={48} className="relative text-[#2A2B2F]" />
              </div>
              <h4 className="text-white font-bold mb-2">Ready to Score?</h4>
              <p className="text-xs text-[#8E9299] max-w-[240px] mx-auto">Select two players from the dropdowns above to quickly find and record their match results.</p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function MatchCompactSheet({
  matches,
  players,
  tournamentName,
  bestOf,
  onPrint
}: {
  matches: Match[];
  players: Player[];
  tournamentName?: string;
  bestOf: number;
  onPrint: () => void;
}) {
  const [viewStyle, setViewStyle] = useState<'table' | 'card'>('table');
  const [cols, setCols] = useState<1 | 2 | 3>(1);
  const [showStatusFilter, setShowStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [snapshotTheme, setSnapshotTheme] = useState<'light' | 'epic'>('light');
  
  // Column visibility controls
  const [showCheckboxCol, setShowCheckboxCol] = useState<boolean>(true);
  const [showIndexCol, setShowIndexCol] = useState<boolean>(true);
  const [showRoundCol, setShowRoundCol] = useState<boolean>(true);
  const [showScoreCol, setShowScoreCol] = useState<boolean>(true);
  const [showResultCol, setShowResultCol] = useState<boolean>(true);
  const [showSignature, setShowSignature] = useState<boolean>(true);

  const [copied, setCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  // Set of checked match IDs (defaults to completed matches)
  const [checkedMatchIds, setCheckedMatchIds] = useState<Set<number>>(() => {
    return new Set(matches.filter(m => m.status === 'completed').map(m => m.id));
  });

  const toggleCheckMatch = (id: number) => {
    setCheckedMatchIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getPlayerName = (id: number | null) => {
    if (id === null) return 'TBD';
    return players.find(p => p.id === id)?.name || 'Unknown';
  };

  const getTeamName = (pId: number | null, partnerId?: number | null) => {
    if (pId === null) return 'TBD';
    const main = getPlayerName(pId);
    if (partnerId) {
      const partner = getPlayerName(partnerId);
      return `${main} + ${partner}`;
    }
    return main;
  };

  const sortedMatches = useMemo(() => {
    return [...matches]
      .filter(m => showStatusFilter === 'all' || m.status === showStatusFilter)
      .sort((a, b) => {
        if (a.round !== b.round) return a.round - b.round;
        return a.id - b.id;
      });
  }, [matches, showStatusFilter]);

  // Split matches into `cols` chunks for multi-column table layout
  const tableChunks = useMemo(() => {
    const items = sortedMatches.map((m, idx) => ({ match: m, overallIndex: idx }));
    if (cols <= 1 || items.length === 0) return [items];
    const chunkSize = Math.ceil(items.length / cols);
    const chunks: typeof items[] = [];
    for (let i = 0; i < items.length; i += chunkSize) {
      chunks.push(items.slice(i, i + chunkSize));
    }
    return chunks;
  }, [sortedMatches, cols]);

  const handleCopyText = () => {
    let text = `=== ${tournamentName || 'টুর্নামেন্ট'} - ম্যাচ সিডিউল চেকলিস্ট ===\n`;
    text += `মোট ম্যাচ: ${sortedMatches.length} টি\n\n`;

    sortedMatches.forEach((m, idx) => {
      const p1 = getTeamName(m.player1Id, m.player1PartnerId);
      const p2 = getTeamName(m.player2Id, m.player2PartnerId);
      const isChecked = checkedMatchIds.has(m.id);
      const mark = isChecked ? '[✓]' : '[ ]';
      const resultStr = m.status === 'completed' 
        ? ` (স্কোর: ${m.score1} - ${m.score2}${m.isForfeit ? ' - ওয়াকওভার' : ''})` 
        : '';
      
      text += `${mark} #${idx + 1} [Round ${m.round}]: ${p1} vs ${p2}${resultStr}\n`;
    });

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // High-Resolution Snapshot Generator
  const handleSnapshot = async (action: 'download' | 'copy' | 'share' = 'download') => {
    if (!sheetRef.current) return;
    setIsCapturing(true);

    try {
      await new Promise(resolve => setTimeout(resolve, 150));
      
      const blob = await toBlob(sheetRef.current, {
        backgroundColor: snapshotTheme === 'epic' ? '#0A0A0A' : '#FFFFFF',
        pixelRatio: 2.5, // Ultra-crisp high DPI output
        style: {
          padding: '24px',
          borderRadius: '0px'
        }
      });

      if (!blob) throw new Error('Failed to generate image blob');

      const safeName = (tournamentName || 'Tournament').replace(/\s+/g, '_');
      const fileName = `${safeName}-match-sheet.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (action === 'download') {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        setToastMsg('📸 হাই-কোয়ালিটি স্নাপশট ডাউনলোড সম্পন্ন হয়েছে!');
        setTimeout(() => setToastMsg(null), 3500);
      } else if (action === 'copy') {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob })
          ]);
          setToastMsg('📋 ম্যাচ শিটের স্নাপশট ক্লিপবোর্ডে কপি হয়েছে! মেসেঞ্জার/হোয়াটসঅ্যাপে পেস্ট করুন।');
          setTimeout(() => setToastMsg(null), 3500);
        } catch (clipErr) {
          console.error('Clipboard copy error:', clipErr);
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = fileName;
          link.click();
          URL.revokeObjectURL(url);
          setToastMsg('ক্লিপবোর্ড সীমাবদ্ধতার কারণে স্নাপশট ডাউনলোড হয়েছে।');
          setTimeout(() => setToastMsg(null), 3500);
        }
      } else if (action === 'share') {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${tournamentName || 'Tournament'} - Match Schedule`,
            text: `Match Schedule & Offline Sheet for ${tournamentName || 'Tournament'}`
          });
        } else {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = fileName;
          link.click();
          URL.revokeObjectURL(url);
          setToastMsg('স্নাপশট ডাউনলোড হয়েছে!');
          setTimeout(() => setToastMsg(null), 3500);
        }
      }
    } catch (err) {
      console.error('Snapshot capture error:', err);
      alert('স্নাপশট তৈরি করতে সমস্যা হয়েছে। দয়া করে আবার চেষ্টা করুন।');
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Capturing Overlay Spinner */}
      <CaptureModal isCapturing={isCapturing} />

      {/* Toast alert */}
      {toastMsg && (
        <div className="bg-emerald-600 text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-xl flex items-center justify-between no-print animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <Check size={16} />
            <span>{toastMsg}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-white/80 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Control Bar - Hidden when printing */}
      <div className="no-print bg-[#151619] border border-[#2A2B2F] rounded-xl p-3 flex flex-col gap-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <CheckSquare size={16} className="text-[#F27D26]" /> অফলাইন চেকলিস্ট ও প্রিন্ট শিট
            </span>
            <span className="text-[10px] bg-[#2A2B2F] text-[#8E9299] px-2 py-0.5 rounded font-mono">
              {sortedMatches.length} Matches ({checkedMatchIds.size} Checked)
            </span>
          </div>

          {/* Primary Action Buttons: Snapshot, Copy Image, Print */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Snapshot Download Button */}
            <button
              type="button"
              onClick={() => handleSnapshot('download')}
              className="h-8 px-3 rounded-lg bg-[#F27D26] hover:bg-[#F27D26]/90 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-95"
              title="Save high-resolution snapshot image (PNG)"
            >
              <Camera size={14} />
              <span>স্নাপশট (PNG)</span>
            </button>

            {/* Copy Image Button */}
            <button
              type="button"
              onClick={() => handleSnapshot('copy')}
              className="h-8 px-2.5 rounded-lg bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white text-xs font-bold border border-[#3A3B3F] flex items-center gap-1.5 transition-all"
              title="Copy snapshot image directly to clipboard"
            >
              <Copy size={13} className="text-[#F27D26]" />
              <span className="hidden sm:inline">ছবি কপি</span>
            </button>

            {/* Print Button */}
            <Button 
              onClick={onPrint} 
              className="h-8 text-xs px-3 gap-1.5 bg-[#1C1D22] hover:bg-[#2A2B2F] text-white border border-[#2A2B2F] font-bold"
              title="Print to printer or PDF"
            >
              <Printer size={14} className="text-emerald-400" />
              <span>প্রিন্ট শিট</span>
            </Button>

            {/* Text Copy Button */}
            <button
              type="button"
              onClick={handleCopyText}
              className="h-8 px-2.5 rounded-lg bg-[#1C1D22] hover:bg-[#2A2B2F] text-white text-xs font-medium border border-[#2A2B2F] flex items-center gap-1 transition-all"
              title="Copy text list"
            >
              {copied ? <CheckSquare size={13} className="text-emerald-400" /> : <FileText size={13} className="text-[#8E9299]" />}
              <span className="hidden sm:inline">{copied ? 'কপি হয়েছে' : 'টেক্সট'}</span>
            </button>
          </div>
        </div>

        {/* View, Layout & Theme Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#2A2B2F]/60">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Format Mode: Table vs Card */}
            <div className="flex bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewStyle('table')}
                className={cn("px-2.5 py-1 rounded text-[10px] font-bold transition-all flex items-center gap-1", viewStyle === 'table' ? "bg-[#F27D26] text-white shadow-sm" : "text-[#8E9299] hover:text-white")}
                title="Ultra Compact Table Checklist"
              >
                <List size={12} />
                <span>টেবিল</span>
              </button>
              <button
                type="button"
                onClick={() => setViewStyle('card')}
                className={cn("px-2.5 py-1 rounded text-[10px] font-bold transition-all flex items-center gap-1", viewStyle === 'card' ? "bg-[#F27D26] text-white shadow-sm" : "text-[#8E9299] hover:text-white")}
              >
                <LayoutGrid size={12} />
                <span>কার্ড</span>
              </button>
            </div>

            {/* Columns Selector */}
            <div className="flex bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCols(1)}
                className={cn("px-2 py-1 rounded text-[10px] font-bold transition-all", cols === 1 ? "bg-[#F27D26] text-white shadow-sm" : "text-[#8E9299] hover:text-white")}
              >
                ১ কলাম
              </button>
              <button
                type="button"
                onClick={() => setCols(2)}
                className={cn("px-2 py-1 rounded text-[10px] font-bold transition-all", cols === 2 ? "bg-[#F27D26] text-white shadow-sm" : "text-[#8E9299] hover:text-white")}
              >
                ২ কলাম
              </button>
              <button
                type="button"
                onClick={() => setCols(3)}
                className={cn("px-2 py-1 rounded text-[10px] font-bold transition-all", cols === 3 ? "bg-[#F27D26] text-white shadow-sm" : "text-[#8E9299] hover:text-white")}
              >
                ৩ কলাম
              </button>
            </div>

            {/* Snapshot Theme Selector */}
            <div className="flex bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSnapshotTheme('light')}
                className={cn("px-2.5 py-1 rounded text-[10px] font-bold transition-all flex items-center gap-1", snapshotTheme === 'light' ? "bg-white text-black font-black shadow-sm" : "text-[#8E9299] hover:text-white")}
                title="White Paper Theme (Best for Ink-Saving Print & Clean Snapshot)"
              >
                <span>সাদা পেপার</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapshotTheme('epic')}
                className={cn("px-2.5 py-1 rounded text-[10px] font-bold transition-all flex items-center gap-1", snapshotTheme === 'epic' ? "bg-[#F27D26] text-white font-black shadow-sm" : "text-[#8E9299] hover:text-white")}
                title="Epic Dark Theme (Best for Social Media & Chat Sharing)"
              >
                <Sparkles size={11} />
                <span>ডার্ক থিম</span>
              </button>
            </div>
          </div>

          {/* Status Filter */}
          <select
            value={showStatusFilter}
            onChange={e => setShowStatusFilter(e.target.value as any)}
            className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg px-2.5 py-1 text-[11px] text-white focus:outline-none focus:border-[#F27D26]"
          >
            <option value="all">সব ম্যাচ ({matches.length})</option>
            <option value="pending">কেবল বাকি থাকা ম্যাচ</option>
            <option value="completed">সম্পন্ন ম্যাচ</option>
          </select>
        </div>

        {/* Visible Columns Toggle Bar */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-[#2A2B2F] w-full text-xs text-[#8E9299]">
          <span className="text-[11px] font-bold text-white flex items-center gap-1 mr-1">
            <SlidersHorizontal size={13} className="text-[#F27D26]" /> কলাম প্রদর্শন:
          </span>
          <button
            type="button"
            onClick={() => setShowCheckboxCol(!showCheckboxCol)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showCheckboxCol ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            <CheckSquare size={11} className={showCheckboxCol ? "text-[#F27D26]" : ""} /> [✓] চেকবক্স
          </button>
          <button
            type="button"
            onClick={() => setShowIndexCol(!showIndexCol)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showIndexCol ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            # ম্যাচ নম্বর
          </button>
          <button
            type="button"
            onClick={() => setShowRoundCol(!showRoundCol)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showRoundCol ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            R রাউন্ড
          </button>
          <button
            type="button"
            onClick={() => setShowScoreCol(!showScoreCol)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showScoreCol ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            স্কোর বক্স (পেন)
          </button>
          <button
            type="button"
            onClick={() => setShowResultCol(!showResultCol)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showResultCol ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            জয়ী / ফলাফল
          </button>
          <button
            type="button"
            onClick={() => setShowSignature(!showSignature)}
            className={cn(
              "px-2 py-0.5 rounded text-[10px] font-bold border transition-all flex items-center gap-1",
              showSignature ? "bg-[#2A2B2F] text-white border-[#F27D26]/60 shadow-sm" : "bg-[#0A0A0A] text-[#8E9299] hover:text-white border-[#2A2B2F]"
            )}
          >
            অফিসিয়াল স্বাক্ষর
          </button>
        </div>
      </div>

      {/* Printable Sheet Container (Ref for High-Quality Snapshot Capture & Print) */}
      <div 
        ref={sheetRef}
        className={cn(
          "p-4 md:p-6 rounded-xl border shadow-xl print-area transition-colors",
          snapshotTheme === 'epic'
            ? "bg-[#0E0F12] text-white border-[#2A2B2F]"
            : "bg-white text-black border-gray-300 print:bg-white print:text-black print:border-black"
        )}
      >
        {/* Printable & Snapshot Header */}
        <div className={cn(
          "pb-3 mb-3 flex items-center justify-between border-b-2",
          snapshotTheme === 'epic' ? "border-[#F27D26]/40" : "border-black"
        )}>
          <div>
            <h2 className={cn(
              "text-lg md:text-xl font-black uppercase italic tracking-tight flex items-center gap-2",
              snapshotTheme === 'epic' ? "text-white" : "text-black"
            )}>
              <span>{tournamentName || 'Tournament Match Schedule'}</span>
              <span className={cn(
                "text-xs px-2 py-0.5 rounded not-italic font-mono font-bold",
                snapshotTheme === 'epic' ? "bg-[#F27D26] text-black" : "bg-black text-white"
              )}>
                অফলাইন চেকলিস্ট
              </span>
            </h2>
            <p className={cn(
              "text-[11px] font-mono font-bold uppercase mt-0.5",
              snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-700"
            )}>
              সিরিয়াল ম্যাচ তালিকা ও অফলাইন স্কোর শিট • মোট ম্যাচ: {sortedMatches.length} টি ({cols} কলাম {viewStyle === 'table' ? 'টেবিল' : 'গ্রিড'})
            </p>
          </div>
          <div className={cn(
            "text-right text-[10px] font-mono",
            snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-800"
          )}>
            <p className={cn("font-bold", snapshotTheme === 'epic' ? "text-white" : "text-black")}>
              তারিখ: {format(new Date(), 'dd/MM/yyyy')}
            </p>
            <p className="text-emerald-500 font-bold">Best of {bestOf} Games</p>
          </div>
        </div>

        {/* TABLE CHECKLIST FORMAT (Supports 1, 2, or 3 Columns) */}
        {viewStyle === 'table' ? (
          <div className={cn(
            "grid gap-3 items-start",
            cols === 1 ? "grid-cols-1" : cols === 2 ? "grid-cols-1 sm:grid-cols-2 print-grid-2" : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 print-grid-3"
          )}>
            {tableChunks.map((chunk, cIdx) => (
              <div key={cIdx} className="overflow-x-auto">
                <table className={cn(
                  "w-full text-left border-collapse border-2 text-xs font-mono",
                  snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black"
                )}>
                  <thead>
                    <tr className={cn(
                      "border-b-2 font-black uppercase text-[9px] sm:text-[10px]",
                      snapshotTheme === 'epic' 
                        ? "bg-[#1C1D22] text-[#F27D26] border-[#2A2B2F]" 
                        : "bg-gray-200 text-black border-black"
                    )}>
                      {showCheckboxCol && (
                        <th className={cn("p-1 border-r text-center w-6 sm:w-7", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                          [✓]
                        </th>
                      )}
                      {showIndexCol && (
                        <th className={cn("p-1 border-r text-center w-7 sm:w-8", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                          #
                        </th>
                      )}
                      {showRoundCol && (
                        <th className={cn("p-1 border-r text-center w-8 sm:w-10", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                          R
                        </th>
                      )}
                      <th className={cn("p-1 border-r", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                        টিম ১
                      </th>
                      <th className={cn("p-1 border-r text-center w-5", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                        vs
                      </th>
                      <th className={cn("p-1 border-r", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                        টিম ২
                      </th>
                      {showScoreCol && (
                        <th className={cn("p-1 border-r text-center w-16 sm:w-20", snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black")}>
                          স্কোর
                        </th>
                      )}
                      {showResultCol && (
                        <th className="p-1 text-center w-16 sm:w-20">
                          জয়ী
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className={cn("divide-y", snapshotTheme === 'epic' ? "divide-[#2A2B2F]" : "divide-black")}>
                    {chunk.map(({ match: m, overallIndex }) => {
                      const p1 = getTeamName(m.player1Id, m.player1PartnerId);
                      const p2 = getTeamName(m.player2Id, m.player2PartnerId);
                      const isChecked = checkedMatchIds.has(m.id);
                      const isCompleted = m.status === 'completed';

                      return (
                        <tr 
                          key={m.id} 
                          className={cn(
                            "print-break-inside-avoid transition-colors",
                            snapshotTheme === 'epic'
                              ? isChecked ? "bg-white/[0.04]" : "bg-transparent hover:bg-white/[0.02]"
                              : isChecked ? "bg-gray-100" : "bg-white hover:bg-gray-50"
                          )}
                        >
                          {/* Checkbox Square */}
                          {showCheckboxCol && (
                            <td 
                              onClick={() => toggleCheckMatch(m.id)}
                              className={cn(
                                "p-1 border-r text-center cursor-pointer select-none",
                                snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black"
                              )}
                            >
                              <div className={cn(
                                "w-3.5 h-3.5 border-2 rounded-sm mx-auto flex items-center justify-center text-[10px] font-black",
                                snapshotTheme === 'epic'
                                  ? "border-[#F27D26] bg-[#121316] text-[#F27D26]"
                                  : "border-black bg-white text-black"
                              )}>
                                {isChecked ? '✓' : ''}
                              </div>
                            </td>
                          )}

                          {/* Match Index */}
                          {showIndexCol && (
                            <td className={cn(
                              "p-1 border-r text-center font-bold text-[10px]",
                              snapshotTheme === 'epic' ? "border-[#2A2B2F] text-white" : "border-black text-black"
                            )}>
                              #{overallIndex + 1}
                            </td>
                          )}

                          {/* Round */}
                          {showRoundCol && (
                            <td className={cn(
                              "p-1 border-r text-center text-[9px]",
                              snapshotTheme === 'epic' ? "border-[#2A2B2F] text-[#8E9299]" : "border-black text-gray-700"
                            )}>
                              R-{m.round}
                            </td>
                          )}

                          {/* Player 1 */}
                          <td className={cn(
                            "p-1 border-r font-bold text-[10px] sm:text-xs truncate max-w-[80px] sm:max-w-[120px]",
                            snapshotTheme === 'epic' ? "border-[#2A2B2F] text-white" : "border-black text-black",
                            m.winnerId === m.player1Id ? "underline decoration-2 font-black text-[#F27D26]" : ""
                          )}>
                            {p1}
                          </td>

                          {/* VS */}
                          <td className={cn(
                            "p-1 border-r text-center text-[8px] sm:text-[9px] italic",
                            snapshotTheme === 'epic' ? "border-[#2A2B2F] text-[#8E9299]" : "border-black text-gray-500"
                          )}>
                            v
                          </td>

                          {/* Player 2 */}
                          <td className={cn(
                            "p-1 border-r font-bold text-[10px] sm:text-xs truncate max-w-[80px] sm:max-w-[120px]",
                            snapshotTheme === 'epic' ? "border-[#2A2B2F] text-white" : "border-black text-black",
                            m.winnerId === m.player2Id ? "underline decoration-2 font-black text-[#F27D26]" : ""
                          )}>
                            {p2}
                          </td>

                          {/* Set Score pen boxes */}
                          {showScoreCol && (
                            <td className={cn(
                              "p-1 border-r text-center",
                              snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-black"
                            )}>
                              {isCompleted ? (
                                <span className={cn(
                                  "font-bold text-[10px]",
                                  snapshotTheme === 'epic' ? "text-emerald-400" : "text-black"
                                )}>
                                  {m.score1}-{m.score2}
                                </span>
                              ) : (
                                <div className="flex items-center justify-center gap-0.5">
                                  {Array.from({ length: bestOf }).map((_, sIdx) => (
                                    <div key={sIdx} className={cn(
                                      "flex items-center gap-0.5 border rounded px-0.5 text-[8px]",
                                      snapshotTheme === 'epic'
                                        ? "border-[#2A2B2F] bg-[#121316] text-[#8E9299]"
                                        : "border-gray-400 bg-white text-gray-800"
                                    )}>
                                      <span className={cn("w-2 inline-block text-center border-b", snapshotTheme === 'epic' ? "border-[#8E9299]" : "border-black")}></span>
                                      <span>-</span>
                                      <span className={cn("w-2 inline-block text-center border-b", snapshotTheme === 'epic' ? "border-[#8E9299]" : "border-black")}></span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          )}

                          {/* Winner / Status */}
                          {showResultCol && (
                            <td className="p-1 text-center font-bold text-[10px]">
                              {isCompleted ? (
                                <span className={cn(
                                  "truncate block max-w-[70px] mx-auto font-black",
                                  snapshotTheme === 'epic' ? "text-[#F27D26]" : "text-black"
                                )}>
                                  {m.winnerId ? getPlayerName(m.winnerId) : 'ড্র'}
                                </span>
                              ) : (
                                <span className={cn(
                                  "font-normal underline decoration-dotted text-[9px]",
                                  snapshotTheme === 'epic' ? "text-[#8E9299]/40" : "text-gray-300"
                                )}>______</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        ) : (
          /* GRID CARD FORMAT (1, 2, or 3 Columns) */
          <div className={cn(
            "grid gap-2",
            cols === 1 ? "grid-cols-1" : cols === 2 ? "grid-cols-1 sm:grid-cols-2 print-grid-2" : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 print-grid-3"
          )}>
            {sortedMatches.map((m, idx) => {
              const p1 = getTeamName(m.player1Id, m.player1PartnerId);
              const p2 = getTeamName(m.player2Id, m.player2PartnerId);
              const isChecked = checkedMatchIds.has(m.id);
              const isCompleted = m.status === 'completed';

              return (
                <div 
                  key={m.id}
                  className={cn(
                    "border-2 rounded-lg p-2 text-xs flex flex-col justify-between print-break-inside-avoid transition-colors",
                    snapshotTheme === 'epic'
                      ? "border-[#2A2B2F] bg-[#151619] text-white"
                      : "border-black bg-white text-black",
                    isChecked && (snapshotTheme === 'epic' ? "border-[#F27D26]/50 bg-[#1A1B20]" : "bg-gray-50")
                  )}
                >
                  {/* Match Header info */}
                  <div className={cn(
                    "flex items-center justify-between border-b pb-1 mb-1 text-[10px]",
                    snapshotTheme === 'epic' ? "border-[#2A2B2F]" : "border-gray-300"
                  )}>
                    <div className="flex items-center gap-1.5 font-bold">
                      {/* Tick Checkbox */}
                      {showCheckboxCol && (
                        <button
                          type="button"
                          onClick={() => toggleCheckMatch(m.id)}
                          className={cn(
                            "w-4 h-4 border-2 rounded-sm flex items-center justify-center font-black shrink-0",
                            snapshotTheme === 'epic'
                              ? "border-[#F27D26] bg-[#0A0A0A] text-[#F27D26]"
                              : "border-black bg-white text-black"
                          )}
                        >
                          {isChecked ? '✓' : ''}
                        </button>
                      )}
                      {showIndexCol && (
                        <span className={cn(
                          "font-mono px-1.5 py-0.5 rounded text-[10px]",
                          snapshotTheme === 'epic' ? "bg-[#F27D26] text-black font-black" : "bg-black text-white font-bold"
                        )}>
                          #{idx + 1}
                        </span>
                      )}
                      {showRoundCol && (
                        <span className={cn("font-mono font-bold", snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-800")}>
                          [R-{m.round}]
                        </span>
                      )}
                    </div>
                    {showResultCol && (
                      isCompleted ? (
                        <span className={cn(
                          "font-bold text-[9px] uppercase border px-1 rounded",
                          snapshotTheme === 'epic' ? "border-emerald-500/50 text-emerald-400 bg-emerald-500/10" : "border-black text-black"
                        )}>
                          {m.isForfeit ? 'ওয়াকওভার' : 'সম্পন্ন'}
                        </span>
                      ) : (
                        <span className={cn("text-[9px] italic", snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-500")}>ম্যাচ বাকী</span>
                      )
                    )}
                  </div>

                  {/* Match Players & Score Line */}
                  <div className="py-1">
                    <div className="flex items-center justify-between font-bold text-xs my-0.5">
                      <span className={cn(
                        "truncate max-w-[45%]",
                        m.winnerId === m.player1Id ? "underline decoration-2 font-black text-[#F27D26]" : ""
                      )}>
                        {p1}
                      </span>
                      <span className={cn("text-[10px] font-normal px-1", snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-500")}>VS</span>
                      <span className={cn(
                        "truncate max-w-[45%] text-right",
                        m.winnerId === m.player2Id ? "underline decoration-2 font-black text-[#F27D26]" : ""
                      )}>
                        {p2}
                      </span>
                    </div>

                    {/* Score boxes or result display */}
                    {isCompleted ? (
                      showResultCol && (
                        <div className={cn(
                          "mt-1 border rounded px-2 py-0.5 flex justify-between items-center text-[11px] font-mono font-bold",
                          snapshotTheme === 'epic' ? "bg-[#0A0A0A] border-[#2A2B2F] text-white" : "bg-gray-100 border-black text-black"
                        )}>
                          {showScoreCol && <span>স্কোর: {m.score1} - {m.score2}</span>}
                          <span className={cn("text-[10px] font-black", snapshotTheme === 'epic' ? "text-[#F27D26]" : "text-black")}>
                            জয়ী: {m.winnerId ? getPlayerName(m.winnerId) : 'ড্র'}
                          </span>
                        </div>
                      )
                    ) : showScoreCol ? (
                      <div className={cn(
                        "mt-1 flex items-center justify-center gap-1.5 font-mono text-[10px]",
                        snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-600"
                      )}>
                        {Array.from({ length: bestOf }).map((_, sIdx) => (
                          <div key={sIdx} className={cn(
                            "flex items-center gap-0.5 border rounded px-1",
                            snapshotTheme === 'epic' ? "border-[#2A2B2F] bg-[#0A0A0A]" : "border-black bg-white"
                          )}>
                            <span className="text-[8px]">S{sIdx+1}:</span>
                            <span className={cn("w-3 text-center border-b", snapshotTheme === 'epic' ? "border-[#8E9299]" : "border-black")}></span>
                            <span>-</span>
                            <span className={cn("w-3 text-center border-b", snapshotTheme === 'epic' ? "border-[#8E9299]" : "border-black")}></span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {sortedMatches.length === 0 && (
          <div className={cn("py-12 text-center font-mono text-xs", snapshotTheme === 'epic' ? "text-[#8E9299]" : "text-gray-500")}>
            কোনো ম্যাচ পাওয়া যায়নি।
          </div>
        )}

        {/* Footer with Signature and Verification Section */}
        {showSignature && (
          <div className={cn(
            "mt-4 pt-3 border-t-2 flex flex-col sm:flex-row justify-between items-center gap-3 text-[9px] font-mono font-bold",
            snapshotTheme === 'epic' ? "border-[#2A2B2F] text-[#8E9299]" : "border-black text-gray-700"
          )}>
            <div>
              <p>অফলাইনে পেন দিয়ে টিক চিহ্ন ও ফলাফল রেকর্ড করার অফিশিয়াল শিট</p>
              <p>মোট ম্যাচ: {sortedMatches.length} টি • Tournament Hero Match Director</p>
            </div>
            <div className={cn(
              "w-48 text-center pt-1 border-t font-semibold",
              snapshotTheme === 'epic' ? "border-[#8E9299] text-white" : "border-gray-800 text-black"
            )}>
              ম্যাচ রেফারি / অফিসিয়াল স্বাক্ষর
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MatchList({ matches, players, user, syncToCloud, showConfirm, bestOf, tournamentName }: { matches: Match[]; players: Player[]; user: User | null; syncToCloud: (isManual?: boolean) => void; showConfirm: any; bestOf: number; tournamentName?: string }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [roundFilter, setRoundFilter] = useState<string>('all');
  const [playerFilter, setPlayerFilter] = useState<string>('all');
  const [playerQuery, setPlayerQuery] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table' | 'sheet'>(() => (localStorage.getItem('match_view_mode') as any) || 'table');
  
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('match_view_mode', viewMode);
  }, [viewMode]);

  const rounds = Array.from(new Set(matches.map(m => m.round))).sort((a, b) => a - b);
  
  const getPlayerName = (id: number | null) => {
    if (id === null) return 'TBD';
    return players.find(p => p.id === id)?.name || 'Unknown';
  };

  const getTeamName = (pId: number | null, partnerId?: number | null) => {
    if (pId === null) return 'TBD';
    const main = getPlayerName(pId);
    if (partnerId) {
      const partner = getPlayerName(partnerId);
      return `${main} + ${partner}`;
    }
    return main;
  };

  const filteredMatches = matches.filter(m => {
    const p1 = getTeamName(m.player1Id, m.player1PartnerId).toLowerCase();
    const p2 = getTeamName(m.player2Id, m.player2PartnerId).toLowerCase();
    
    const searchTerms = search.toLowerCase().split(/\s+(?:vs|v)?\s+/).filter(Boolean);
    let matchesSearch = true;
    
    if (searchTerms.length > 0) {
      if (searchTerms.length === 1) {
        matchesSearch = p1.includes(searchTerms[0]) || p2.includes(searchTerms[0]);
      } else {
        const t1 = searchTerms[0];
        const t2 = searchTerms[1];
        matchesSearch = (p1.includes(t1) && p2.includes(t2)) || (p1.includes(t2) && p2.includes(t1));
      }
    }

    const matchesStatus = filter === 'all' || m.status === filter;
    const matchesRound = roundFilter === 'all' || m.round?.toString() === roundFilter;
    const matchesPlayer = playerFilter === 'all' 
      ? (playerQuery.trim() === '' || p1.includes(playerQuery.toLowerCase()) || p2.includes(playerQuery.toLowerCase()))
      : (m.player1Id?.toString() === playerFilter || m.player1PartnerId?.toString() === playerFilter || m.player2Id?.toString() === playerFilter || m.player2PartnerId?.toString() === playerFilter);
    
    const matchesResult = resultFilter === 'all' || (
      m.status === 'completed' && (
        (resultFilter === 'win' && playerFilter !== 'all' && (m.winnerId?.toString() === playerFilter || (m.winnerId === m.player1Id && m.player1PartnerId?.toString() === playerFilter) || (m.winnerId === m.player2Id && m.player2PartnerId?.toString() === playerFilter))) ||
        (resultFilter === 'loss' && playerFilter !== 'all' && m.winnerId !== null && m.winnerId !== undefined) ||
        (resultFilter === 'draw' && m.winnerId === null)
      )
    );

    return matchesSearch && matchesStatus && matchesRound && matchesPlayer && matchesResult;
  });

  const clearFilters = () => {
    setSearch('');
    setFilter('all');
    setRoundFilter('all');
    setPlayerFilter('all');
    setPlayerQuery('');
    setResultFilter('all');
  };

  const handlePrint = () => {
    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      alert("Print might be blocked in the preview. If nothing happens, please use the 'OPEN IN NEW TAB' button.");
    }
    window.focus();
    window.print();
  };

  return (
    <div className="space-y-6 print-area">
      {/* Search & Filters */}
      <div className="bg-[#151619] rounded-lg border border-[#2A2B2F] shadow-lg no-print overflow-hidden">
        <div className="flex items-center justify-between p-3 border-b border-[#2A2B2F]/50">
          <div className="flex items-center gap-2 text-[#8E9299]">
            <Filter size={14} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Search & Filters</span>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant={viewMode === 'sheet' ? 'primary' : 'secondary'}
              onClick={() => setViewMode(viewMode === 'sheet' ? 'table' : 'sheet')}
              className="h-8 px-2.5 text-[10px] gap-1.5 font-bold text-white shadow-md"
              title="প্রিন্ট ও টিক চিহ্নের জন্য অফলাইন কমপ্যাক্ট শিট"
            >
              <FileText size={14} />
              {viewMode === 'sheet' ? 'স্বাভাবিক ম্যাচ কার্ড ভিউ' : 'প্রিন্ট ও অফলাইন শিট'}
            </Button>
            <Button 
              variant="secondary" 
              onClick={() => window.open(window.location.href, '_blank')}
              className="h-8 px-2 text-[10px] gap-1"
            >
              <ExternalLink size={14} /> NEW TAB
            </Button>
            <Button 
              variant="ghost" 
              onClick={() => setIsFiltersOpen(!isFiltersOpen)}
              className="h-8 px-2 text-[10px] gap-2"
            >
              {isFiltersOpen ? 'HIDE FILTERS' : 'SHOW FILTERS'}
              <motion.div animate={{ rotate: isFiltersOpen ? 180 : 0 }}>
                <ChevronDown size={14} />
              </motion.div>
            </Button>
            <Button variant="secondary" onClick={handlePrint} className="h-8 px-2">
              <Printer size={14} />
            </Button>
          </div>
        </div>

        <AnimatePresence>
          {isFiltersOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="p-3 space-y-3 border-t border-[#2A2B2F]">
                <div className="flex flex-col md:flex-row gap-3 items-end">
                  <div className="flex-1 relative w-full">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                    <input 
                      type="text" 
                      placeholder="Search (e.g. 'John vs Jane' or 'John')" 
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-md pl-9 pr-4 h-[28px] text-[10px] focus:outline-none focus:border-[#F27D26] transition-colors"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-col gap-1">
                      <label className="text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1">Status</label>
                      <select 
                        value={filter}
                        onChange={e => setFilter(e.target.value as any)}
                        className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-2 h-[28px] text-[10px] focus:outline-none focus:border-[#F27D26] min-w-[100px]"
                      >
                        <option value="all">All Status</option>
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1">Round</label>
                      <select 
                        value={roundFilter}
                        onChange={e => setRoundFilter(e.target.value)}
                        className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-2 h-[28px] text-[10px] focus:outline-none focus:border-[#F27D26] min-w-[80px]"
                      >
                        <option value="all">All Rounds</option>
                        {rounds.map(r => <option key={r} value={r.toString()}>Round {r}</option>)}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1">Player</label>
                      <input 
                        type="text" 
                        list="matches-players-list"
                        placeholder="Search/All Players"
                        value={playerQuery}
                        onChange={e => {
                          const val = e.target.value;
                          setPlayerQuery(val);
                          
                          // Check if the typed value exactly matches a player's name
                          const foundPlayer = players.find(p => p.name.toLowerCase() === val.toLowerCase());
                          if (foundPlayer) {
                            setPlayerFilter(foundPlayer.id?.toString() || 'all');
                          } else {
                            setPlayerFilter('all');
                            if (val === '') {
                              if (resultFilter === 'win' || resultFilter === 'loss') {
                                setResultFilter('all');
                              }
                            }
                          }
                        }}
                        className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-2 h-[28px] text-[10px] focus:outline-none focus:border-[#F27D26] min-w-[120px] max-w-[160px] text-white placeholder:text-[#8E9299]/50"
                      />
                      <datalist id="matches-players-list">
                        {players.sort((a, b) => a.name.localeCompare(b.name)).map(p => (
                          <option key={p.id} value={p.name} />
                        ))}
                      </datalist>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1">Result</label>
                      <select 
                        value={resultFilter}
                        onChange={e => setResultFilter(e.target.value as any)}
                        className="bg-[#0A0A0A] border border-[#2A2B2F] rounded-md px-2 h-[28px] text-[10px] focus:outline-none focus:border-[#F27D26] min-w-[80px]"
                      >
                        <option value="all">All Results</option>
                        <option value="win" disabled={playerFilter === 'all'}>Win</option>
                        <option value="loss" disabled={playerFilter === 'all'}>Loss</option>
                        <option value="draw">Draw</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[8px] uppercase tracking-widest text-[#8E9299] font-mono ml-1">View</label>
                      <div className="flex bg-[#0A0A0A] border border-[#2A2B2F] rounded-md p-0.5 h-[28px] items-center">
                        <button 
                          onClick={() => setViewMode('grid')}
                          className={cn("p-1 rounded flex items-center justify-center h-full aspect-square", viewMode === 'grid' ? "bg-[#2A2B2F] text-[#F27D26]" : "text-[#8E9299]")}
                          title="Grid View"
                        >
                          <LayoutGrid size={12} />
                        </button>
                        <button 
                          onClick={() => setViewMode('table')}
                          className={cn("p-1 rounded flex items-center justify-center h-full aspect-square", viewMode === 'table' ? "bg-[#2A2B2F] text-[#F27D26]" : "text-[#8E9299]")}
                          title="Table View"
                        >
                          <List size={12} />
                        </button>
                        <button 
                          onClick={() => setViewMode('sheet')}
                          className={cn("px-2 py-0.5 rounded flex items-center justify-center h-full gap-1 text-[10px] font-bold transition-all", viewMode === 'sheet' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white")}
                          title="Printable Compact Match Checklist Sheet"
                        >
                          <Printer size={12} />
                          <span className="hidden sm:inline">প্রিন্ট শিট</span>
                        </button>
                      </div>
                    </div>
                    {(search || filter !== 'all' || roundFilter !== 'all' || playerFilter !== 'all' || resultFilter !== 'all') && (
                      <div className="flex flex-col gap-1">
                        <label className="text-[8px] text-transparent select-none font-mono block">_</label>
                        <Button variant="ghost" onClick={clearFilters} className="h-[28px] px-2 text-[9px] uppercase tracking-wider font-bold">
                          CLEAR
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="px-5 py-2 flex items-center justify-between bg-[#0A0A0A]/50">
          <span className="text-[10px] text-[#8E9299] font-mono uppercase tracking-widest">
            Showing {filteredMatches.length} of {matches.length} matches
          </span>
          {(!isFiltersOpen && (search || filter !== 'all' || roundFilter !== 'all' || playerFilter !== 'all' || resultFilter !== 'all')) && (
            <div className="flex items-center gap-2">
              <span className="text-[9px] text-[#F27D26] font-bold uppercase tracking-widest">Active Filters</span>
              <Button variant="ghost" onClick={clearFilters} className="h-6 px-2 text-[9px]">RESET</Button>
            </div>
          )}
        </div>
      </div>

      {viewMode === 'sheet' ? (
        <MatchCompactSheet 
          matches={filteredMatches}
          players={players}
          tournamentName={tournamentName}
          bestOf={bestOf}
          onPrint={handlePrint}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMatches.map(match => (
            <MatchCard 
              key={match.id} 
              match={match} 
              p1Name={getTeamName(match.player1Id, match.player1PartnerId)} 
              p2Name={getTeamName(match.player2Id, match.player2PartnerId)} 
              user={user}
              syncToCloud={syncToCloud}
              showConfirm={showConfirm}
              isSwapped={playerFilter !== 'all' && (match.player2Id?.toString() === playerFilter || match.player2PartnerId?.toString() === playerFilter)}
              bestOf={bestOf}
            />
          ))}
        </div>
      ) : (
        <div className="bg-[#151619] rounded-lg border border-[#2A2B2F] overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0A0A0A] border-b border-[#2A2B2F]">
                  <th className="px-4 py-2 text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">Match Up</th>
                  <th className="px-4 py-2 text-[10px] font-mono uppercase tracking-widest text-[#8E9299] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2B2F]">
                {filteredMatches.map(match => (
                  <MatchRow 
                    key={match.id} 
                    match={match} 
                    p1Name={getTeamName(match.player1Id, match.player1PartnerId)} 
                    p2Name={getTeamName(match.player2Id, match.player2PartnerId)} 
                    user={user}
                    syncToCloud={syncToCloud}
                    showConfirm={showConfirm}
                    isSwapped={playerFilter !== 'all' && (match.player2Id?.toString() === playerFilter || match.player2PartnerId?.toString() === playerFilter)}
                    bestOf={bestOf}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {filteredMatches.length === 0 && (
        <div className="py-12 text-center text-[#8E9299]">
          No matches match your filters.
        </div>
      )}
    </div>
  );
}

const ValueScoreBox: React.FC<{
  playerName: string;
  value: string;
  isActive: boolean;
  onFocus: () => void;
  onChange: (val: string) => void;
}> = ({ playerName, value, isActive, onFocus, onChange }) => {
  return (
    <div 
      onClick={onFocus}
      className={cn(
        "p-2.5 sm:p-3 rounded-2xl border transition-all bg-[#151619] flex items-center justify-between select-none relative",
        isActive 
          ? "border-[#F27D26] ring-2 ring-[#F27D26]/20 bg-[#151619]" 
          : "border-[#2A2B2F] hover:border-[#F27D26]/30"
      )}
    >
      <div className="flex flex-col min-w-0 pr-2">
        <span className="text-[11px] sm:text-xs font-black text-white italic truncate uppercase">
          {playerName}
        </span>
      </div>

      <div className="flex items-center shrink-0">
        <input 
          type="number" 
          value={value} 
          onFocus={onFocus}
          onChange={e => onChange(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          className="w-14 h-10 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-center text-lg font-black text-[#F27D26] focus:border-[#F27D26] focus:outline-none transition-all shadow-inner font-mono"
          placeholder="0"
        />
      </div>
    </div>
  );
};

const MatchScoreModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  match: Match;
  p1Name: string;
  p2Name: string;
  bestOf: number;
  isSwapped?: boolean;
  onSave: (sets: { s1: number; s2: number }[], playedAt?: number) => Promise<void>;
}> = ({ isOpen, onClose, match, p1Name, p2Name, bestOf, isSwapped, onSave }) => {
  const getInitialSets = () => {
    const initial: { s1: string; s2: string }[] = [];
    if (match.sets && match.sets.length > 0) {
      match.sets.forEach(s => {
        initial.push({
          s1: (isSwapped ? s.s2 : s.s1).toString(),
          s2: (isSwapped ? s.s1 : s.s2).toString()
        });
      });
    }
    const targetLength = Math.max(bestOf || 3, initial.length);
    while (initial.length < targetLength) {
      initial.push({ s1: '', s2: '' });
    }
    return initial;
  };

  const getFormattedDateTime = (timestamp?: number) => {
    const date = timestamp ? new Date(timestamp) : new Date();
    const tzOffset = date.getTimezoneOffset() * 60000;
    const localISODate = new Date(date.getTime() - tzOffset).toISOString();
    return localISODate.slice(0, 16);
  };

  const [sets, setSets] = useState(getInitialSets());
  const [playedAtStr, setPlayedAtStr] = useState(getFormattedDateTime(match.playedAt));
  const [activeFocus, setActiveFocus] = useState<{ setIdx: number; player: 's1' | 's2' }>({ setIdx: 0, player: 's1' });

  useEffect(() => {
    if (isOpen) {
      setSets(getInitialSets());
      setPlayedAtStr(getFormattedDateTime(match.playedAt));
      setActiveFocus({ setIdx: 0, player: 's1' });
    }
  }, [isOpen, match.sets, match.playedAt, isSwapped, bestOf]);

  const updateSet = (index: number, field: 's1' | 's2', value: string) => {
    const newSets = [...sets];
    newSets[index] = { ...newSets[index], [field]: value };
    setSets(newSets);
  };

  const adjustScore = (index: number, field: 's1' | 's2', delta: number) => {
    const current = parseInt(sets[index]?.[field] || '0') || 0;
    const nextVal = Math.max(0, current + delta);
    updateSet(index, field, nextVal.toString());
  };

  const applyPreset = (index: number, s1Val: number, s2Val: number) => {
    const newSets = [...sets];
    newSets[index] = { s1: s1Val.toString(), s2: s2Val.toString() };
    setSets(newSets);
  };

  const clearSet = (index: number) => {
    const newSets = [...sets];
    newSets[index] = { s1: '', s2: '' };
    setSets(newSets);
  };

  const handleSave = async () => {
    const finalSets = sets
      .filter(s => s.s1 !== '' || s.s2 !== '')
      .map(s => ({
        s1: isSwapped ? (parseInt(s.s2) || 0) : (parseInt(s.s1) || 0),
        s2: isSwapped ? (parseInt(s.s1) || 0) : (parseInt(s.s2) || 0)
      }));
    
    const parsedPlayedAt = playedAtStr ? new Date(playedAtStr).getTime() : Date.now();
    await onSave(finalSets, parsedPlayedAt);
    onClose();
  };

  if (!isOpen) return null;

  const displayP1 = isSwapped ? p2Name : p1Name;
  const displayP2 = isSwapped ? p1Name : p2Name;

  // Calculate total sets won by each player
  let p1SetsWon = 0;
  let p2SetsWon = 0;
  sets.forEach(s => {
    const v1 = parseInt(s.s1) || 0;
    const v2 = parseInt(s.s2) || 0;
    if (v1 > 0 || v2 > 0) {
      if (v1 > v2) p1SetsWon++;
      else if (v2 > v1) p2SetsWon++;
    }
  });

  const activePlayerName = activeFocus.player === 's1' ? displayP1 : displayP2;
  const activeScoreValue = sets[activeFocus.setIdx]?.[activeFocus.player] ?? '';

  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0A0A0A]/90 backdrop-blur-sm no-print">
      <motion.div 
         initial={{ opacity: 0, y: 100 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: 100 }}
         className="bg-[#151619] w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#2A2B2F] shadow-2xl overflow-hidden flex flex-col h-auto max-h-[92vh] sm:max-h-[88vh]"
      >
        {/* Drag handle for mobile */}
        <div className="sm:hidden w-12 h-1 bg-[#2A2B2F] rounded-full mx-auto mt-2.5 mb-1 shrink-0" />
        
        {/* Modal Header */}
        <div className="p-3.5 sm:p-4 border-b border-[#2A2B2F] bg-[#1A1B1E] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-[#F27D26]/10 rounded-lg flex items-center justify-center text-[#F27D26] shrink-0">
                <Edit2 size={16} />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase italic tracking-tighter text-white leading-none">Record Score</h3>
                <p className="text-[9px] text-[#8E9299] font-mono uppercase tracking-widest mt-0.5">Best of {bestOf} Games</p>
              </div>
            </div>
            
            {/* Live Match Summary Badge */}
            <div className="flex items-center gap-1.5 bg-[#0A0A0A] border border-[#2A2B2F] px-2.5 py-1 rounded-full text-xs font-mono font-bold">
              <span className="text-[#F27D26]">{p1SetsWon}</span>
              <span className="text-[#8E9299]">-</span>
              <span className="text-[#F27D26]">{p2SetsWon}</span>
            </div>

            <button onClick={onClose} className="w-7 h-7 rounded-full hover:bg-[#2A2B2F] flex items-center justify-center text-[#8E9299] transition-colors">
              <X size={16} />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex-1 text-center min-w-0">
              <div className="w-7 h-7 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg flex items-center justify-center text-[#F27D26] font-black text-xs mx-auto mb-1 shadow-inner">
                {displayP1.charAt(0)}
              </div>
              <div className="text-[10px] font-black text-white uppercase italic truncate">{displayP1}</div>
            </div>
            <div className="text-[#2A2B2F] font-black text-xs italic shrink-0 px-2">VS</div>
            <div className="flex-1 text-center min-w-0">
              <div className="w-7 h-7 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg flex items-center justify-center text-[#F27D26] font-black text-xs mx-auto mb-1 shadow-inner">
                {displayP2.charAt(0)}
              </div>
              <div className="text-[10px] font-black text-white uppercase italic truncate">{displayP2}</div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {/* Clean Sticky Top 0-21 Number Scroller Strip (No Extra Text Labels) */}
          <div className="sticky top-0 z-30 bg-[#151619]/95 backdrop-blur-md border-b border-[#2A2B2F] px-3 sm:px-4 py-2 shadow-md">
            <div className="flex items-center gap-1 overflow-x-auto py-0.5 scrollbar-none snap-x touch-pan-x">
              {Array.from({ length: 22 }, (_, i) => i).map(num => {
                const isSelected = activeScoreValue === num.toString();
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => updateSet(activeFocus.setIdx, activeFocus.player, num.toString())}
                    className={cn(
                      "shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-lg font-mono font-bold text-xs transition-all flex items-center justify-center snap-center active:scale-95",
                      isSelected
                        ? "bg-[#F27D26] text-white shadow-md shadow-[#F27D26]/40 scale-105 ring-2 ring-[#F27D26]"
                        : "bg-[#0A0A0A] text-[#8E9299] hover:bg-[#2A2B2F] hover:text-white border border-[#2A2B2F]"
                    )}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3.5 sm:p-4 space-y-4">
            {/* Sets Input Cards */}
            <div className="space-y-3">
              {sets.map((set, idx) => {
                const s1Val = parseInt(set.s1) || 0;
                const s2Val = parseInt(set.s2) || 0;
                const p1Leading = s1Val > s2Val && s1Val > 0;
                const p2Leading = s2Val > s1Val && s2Val > 0;

                return (
                  <div 
                    key={idx} 
                    className={cn(
                      "relative bg-[#0A0A0A] p-3 rounded-2xl border transition-all space-y-2.5",
                      activeFocus.setIdx === idx ? "border-[#F27D26]/50 shadow-md shadow-[#F27D26]/5" : "border-[#2A2B2F]"
                    )}
                  >
                    {/* Floating Set Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black text-[#F27D26] uppercase font-mono tracking-widest bg-[#F27D26]/10 px-2 py-0.5 rounded-md border border-[#F27D26]/20">
                          SET {idx + 1}
                        </span>
                        {p1Leading && <span className="text-[9px] text-emerald-400 font-bold font-mono">({displayP1} leads)</span>}
                        {p2Leading && <span className="text-[9px] text-emerald-400 font-bold font-mono">({displayP2} leads)</span>}
                      </div>

                      {/* Quick Set Preset Chips */}
                      <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                        <button 
                          type="button" 
                          onClick={() => applyPreset(idx, 11, 9)} 
                          className="px-1.5 py-0.5 text-[8px] font-mono font-bold bg-[#151619] text-[#8E9299] hover:text-white hover:bg-[#2A2B2F] border border-[#2A2B2F] rounded"
                        >
                          11-9
                        </button>
                        <button 
                          type="button" 
                          onClick={() => applyPreset(idx, 21, 19)} 
                          className="px-1.5 py-0.5 text-[8px] font-mono font-bold bg-[#151619] text-[#8E9299] hover:text-white hover:bg-[#2A2B2F] border border-[#2A2B2F] rounded"
                        >
                          21-19
                        </button>
                        <button 
                          type="button" 
                          onClick={() => applyPreset(idx, 21, 15)} 
                          className="px-1.5 py-0.5 text-[8px] font-mono font-bold bg-[#151619] text-[#8E9299] hover:text-white hover:bg-[#2A2B2F] border border-[#2A2B2F] rounded"
                        >
                          21-15
                        </button>
                        <button 
                          type="button" 
                          onClick={() => clearSet(idx)} 
                          className="px-1.5 py-0.5 text-[8px] font-mono font-bold bg-[#151619] text-rose-400 hover:bg-rose-500/20 border border-rose-500/30 rounded"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    
                    {/* Clean Player Score Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                      
                      {/* Player 1 Box */}
                      <ValueScoreBox 
                        playerName={displayP1}
                        value={set.s1}
                        isActive={activeFocus.setIdx === idx && activeFocus.player === 's1'}
                        onFocus={() => setActiveFocus({ setIdx: idx, player: 's1' })}
                        onChange={(val) => updateSet(idx, 's1', val)}
                      />

                      {/* Player 2 Box */}
                      <ValueScoreBox 
                        playerName={displayP2}
                        value={set.s2}
                        isActive={activeFocus.setIdx === idx && activeFocus.player === 's2'}
                        onFocus={() => setActiveFocus({ setIdx: idx, player: 's2' })}
                        onChange={(val) => updateSet(idx, 's2', val)}
                      />

                    </div>
                  </div>
                );
              })}
            </div>

            {/* Date & Time Field */}
            <div className="bg-[#0A0A0A] p-2.5 sm:p-3 rounded-2xl border border-[#2A2B2F] space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299] flex items-center gap-1.5">
                  <Calendar size={11} className="text-[#F27D26]" /> Match Date & Time
                </label>
                <button 
                  type="button" 
                  onClick={() => setPlayedAtStr(getFormattedDateTime(Date.now()))}
                  className="text-[8px] font-mono font-bold text-[#F27D26] hover:underline"
                >
                  Set to Now
                </button>
              </div>
              <input 
                type="datetime-local" 
                value={playedAtStr} 
                onChange={e => setPlayedAtStr(e.target.value)} 
                className="w-full bg-[#151619] border border-[#2A2B2F] rounded-xl px-3 py-2 text-xs font-semibold text-white focus:border-[#F27D26] focus:outline-none transition-all shadow-inner"
              />
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="p-3.5 sm:p-4 border-t border-[#2A2B2F] bg-[#0A0A0A]/80 flex gap-2 shrink-0">
          <Button variant="secondary" onClick={onClose} className="flex-1 h-10 text-[9px] font-black tracking-widest">CANCEL</Button>
          <Button onClick={handleSave} className="flex-1 h-10 text-[9px] font-black tracking-widest bg-[#F27D26] hover:bg-[#F27D26]/90 text-white shadow-lg shadow-[#F27D26]/20">SAVE RESULT</Button>
        </div>
      </motion.div>
    </div>
  );
};




interface MatchRowProps {
  match: Match;
  p1Name: string;
  p2Name: string;
  user: User | null;
  syncToCloud: (isManual?: boolean) => void;
  showConfirm: any;
  isSwapped?: boolean;
  bestOf: number;
}

const MatchRow: React.FC<MatchRowProps> = ({ match, p1Name, p2Name, user, syncToCloud, showConfirm, isSwapped, bestOf }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLiveOpen, setIsLiveOpen] = useState(false);
  
  const handleSaveScore = async (finalSets: { s1: number; s2: number }[], playedAt?: number) => {
    await tournamentService.updateMatchScore(match.id!, finalSets, playedAt);
    syncToCloud();
  };

  const displayP1Name = isSwapped ? p2Name : p1Name;
  const displayP2Name = isSwapped ? p1Name : p2Name;
  const displayP1Id = isSwapped ? match.player2Id : match.player1Id;
  const displayP2Id = isSwapped ? match.player1Id : match.player2Id;
  const displayS1 = isSwapped ? match.score2 : match.score1;
  const displayS2 = isSwapped ? match.score1 : match.score2;

  return (
    <>
      <tr className={cn(
        "hover:bg-[#1A1B1E] transition-colors group",
        match.status === 'completed' ? "bg-green-500/[0.01]" : ""
      )}>
        <td className="px-4 py-2 min-w-0">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-4 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className={cn(
                  "text-xs transition-colors truncate block max-w-[140px] xs:max-w-[180px] sm:max-w-[240px] md:max-w-none",
                  match.winnerId === displayP1Id ? "text-[#F27D26] font-bold" : "text-[#E4E3E0]"
                )}>
                  {displayP1Name}
                </span>
                {match.status === 'completed' && (
                  <span className={cn(
                    "px-1 py-0.5 text-[7px] font-bold rounded uppercase tracking-tighter shrink-0",
                    match.winnerId === displayP1Id ? "bg-green-500/10 text-green-500" : 
                    match.winnerId === null ? "bg-blue-500/10 text-blue-500" : "bg-red-500/10 text-red-500"
                  )}>
                    {match.winnerId === displayP1Id ? 'WIN' : match.winnerId === null ? 'DRAW' : 'LOSS'}
                  </span>
                )}
              </div>
              {match.status === 'completed' && (
                <div className="flex flex-col items-end shrink-0">
                  <span className="text-sm font-bold text-[#F27D26] font-mono leading-none">{displayS1}</span>
                  {match.sets && match.sets.length > 0 && (
                    <div className="flex gap-1 mt-0.5">
                      {match.sets.map((s, i) => (
                        <span key={i} className="text-[7px] font-mono text-[#8E9299]">
                          {isSwapped ? s.s2 : s.s1}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            
            <div className="flex items-center justify-between gap-4 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className={cn(
                  "text-xs transition-colors truncate block max-w-[140px] xs:max-w-[180px] sm:max-w-[240px] md:max-w-none",
                  match.winnerId === displayP2Id ? "text-[#F27D26] font-bold" : "text-[#E4E3E0]"
                )}>
                  {displayP2Name}
                </span>
                {match.status === 'completed' && (
                  <span className={cn(
                    "px-1 py-0.5 text-[7px] font-bold rounded uppercase tracking-tighter shrink-0",
                    match.winnerId === displayP2Id ? "bg-green-500/10 text-green-500" : 
                    match.winnerId === null ? "bg-blue-500/10 text-blue-500" : "bg-red-500/10 text-red-500"
                  )}>
                    {match.winnerId === displayP2Id ? 'WIN' : match.winnerId === null ? 'DRAW' : 'LOSS'}
                  </span>
                )}
              </div>
              {match.status === 'completed' && (
                <div className="flex flex-col items-end shrink-0">
                  <span className="text-sm font-bold text-[#F27D26] font-mono leading-none">{displayS2}</span>
                  {match.sets && match.sets.length > 0 && (
                    <div className="flex gap-1 mt-0.5">
                      {match.sets.map((s, i) => (
                        <span key={i} className="text-[7px] font-mono text-[#8E9299]">
                          {isSwapped ? s.s1 : s.s2}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {match.status === 'completed' && match.playedAt && (
              <div className="mt-1 flex items-center gap-1.5 text-[#8E9299]">
                <Calendar size={10} className="shrink-0" />
                <span className="text-[8px] font-mono uppercase tracking-wider">
                  Played: {new Date(match.playedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
            )}
            {match.status !== 'completed' && (
              <div className="mt-1">
                <span className="text-[8px] text-[#8E9299] uppercase tracking-widest">Best of {bestOf}</span>
              </div>
            )}
          </div>
        </td>
        <td className="px-4 py-2 text-right">
          <div className="flex items-center justify-end gap-2">
            {match.status === 'pending' && displayP1Id && displayP2Id && (
              <button
                onClick={() => setIsLiveOpen(true)}
                className="px-2 py-0.5 rounded bg-[#F27D26]/15 border border-[#F27D26]/40 text-[9px] font-mono font-black text-[#F27D26] hover:bg-[#F27D26] hover:text-white uppercase tracking-widest transition-colors flex items-center gap-1"
                title="Open Live Court Scoreboard & Timer"
              >
                <Radio size={9} /> Live
              </button>
            )}
            <button 
              onClick={() => setIsModalOpen(true)}
              className="text-[9px] font-mono text-[#F27D26] hover:underline uppercase tracking-widest"
            >
              {match.status === 'completed' ? 'Edit Score' : 'Record Score'}
            </button>
            {match.status === 'pending' && displayP1Id && displayP2Id && (
              <div className="flex gap-2">
                <button 
                  onClick={() => showConfirm(
                    'Mark Forfeit',
                    `Mark ${displayP2Name} as winner? (Confirming ${displayP1Name} forfeited)`,
                    async () => {
                      await tournamentService.forfeitMatch(match.id!, displayP2Id!);
                      syncToCloud();
                    },
                    'danger'
                  )}
                  className="text-[9px] font-mono text-red-500/70 hover:text-red-500 hover:underline uppercase tracking-widest flex items-center gap-1"
                >
                  <UserX size={9} /> Forfeit {displayP1Name.split(' ')[0]}
                </button>
                <button 
                  onClick={() => showConfirm(
                    'Mark Forfeit',
                    `Mark ${displayP1Name} as winner? (Confirming ${displayP2Name} forfeited)`,
                    async () => {
                      await tournamentService.forfeitMatch(match.id!, displayP1Id!);
                      syncToCloud();
                    },
                    'danger'
                  )}
                  className="text-[9px] font-mono text-red-500/70 hover:text-red-500 hover:underline uppercase tracking-widest flex items-center gap-1"
                >
                  <UserX size={9} /> Forfeit {displayP2Name.split(' ')[0]}
                </button>
              </div>
            )}
          </div>
        </td>
      </tr>
      <MatchScoreModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        match={match}
        p1Name={p1Name}
        p2Name={p2Name}
        bestOf={bestOf}
        isSwapped={isSwapped}
        onSave={handleSaveScore}
      />
      <LiveScorerModal
        isOpen={isLiveOpen}
        onClose={() => setIsLiveOpen(false)}
        match={match}
        p1Name={p1Name}
        p2Name={p2Name}
        bestOf={bestOf}
        isSwappedInitial={Boolean(isSwapped)}
        onSave={handleSaveScore}
      />
    </>
  );
};

interface MatchCardProps {
  match: Match;
  p1Name: string;
  p2Name: string;
  user: User | null;
  syncToCloud: (isManual?: boolean) => void;
  showConfirm: any;
  isSwapped?: boolean;
  bestOf: number;
}

const MatchCard: React.FC<MatchCardProps> = ({ match, p1Name, p2Name, user, syncToCloud, showConfirm, isSwapped, bestOf }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLiveOpen, setIsLiveOpen] = useState(false);

  const handleSaveScore = async (finalSets: { s1: number; s2: number }[], playedAt?: number) => {
    await tournamentService.updateMatchScore(match.id!, finalSets, playedAt);
    syncToCloud();
  };

  const handleForfeit = async (winnerId: number) => {
    const winnerName = winnerId === match.player1Id ? p1Name : p2Name;
    showConfirm(
      'Mark Forfeit',
      `Are you sure you want to mark ${winnerName} as the winner by forfeit?`,
      async () => {
        await tournamentService.forfeitMatch(match.id!, winnerId);
        syncToCloud();
      },
      'danger'
    );
  };

  const displayP1Name = isSwapped ? p2Name : p1Name;
  const displayP2Name = isSwapped ? p1Name : p2Name;
  const displayP1Id = isSwapped ? match.player2Id : match.player1Id;
  const displayP2Id = isSwapped ? match.player1Id : match.player2Id;
  const displayS1 = isSwapped ? match.score2 : match.score1;
  const displayS2 = isSwapped ? match.score1 : match.score2;
  
  return (
    <>
      <Card className={cn(
        "p-5 transition-all relative border-transparent hover:border-[#F27D26]/30",
        match.status === 'completed' ? "bg-[#1A1B1E]" : "bg-[#151619]",
        match.isForfeit && "border-red-500/20 bg-red-500/[0.02]"
      )}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-1 h-4 bg-[#F27D26] rounded-full" />
            <span className="text-[10px] font-black font-mono text-[#8E9299] uppercase tracking-[0.2em]">Round {match.round} • Match {match.matchOrder + 1}</span>
          </div>
          {match.status === 'completed' ? (
            <div className="flex items-center gap-1.5 px-2 py-1 bg-green-500/10 rounded-lg">
              <CheckCircle2 size={12} className="text-green-500" />
              <span className="text-[10px] font-black text-green-500 uppercase tracking-widest">{match.isForfeit ? 'Forfeit' : 'Final'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2 py-1 bg-yellow-500/10 rounded-lg">
                <Clock size={12} className="text-yellow-500" />
                <span className="text-[10px] font-black text-yellow-500 uppercase tracking-widest">Scheduled</span>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between group/p1">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black border transition-colors",
                match.winnerId === displayP1Id ? "bg-[#F27D26] border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
              )}>
                {displayP1Name.charAt(0)}
              </div>
              <div className="flex flex-col min-w-0">
                <div className={cn(
                  "font-black truncate text-sm uppercase italic tracking-tight transition-colors",
                  match.winnerId === displayP1Id ? "text-[#F27D26]" : "text-white"
                )}>
                  {displayP1Name}
                </div>
                {match.status === 'pending' && displayP1Id && displayP2Id && (
                  <button 
                    onClick={() => handleForfeit(displayP2Id!)} 
                    className="text-[8px] font-black text-red-500/40 hover:text-red-500 uppercase tracking-widest flex items-center gap-1 mt-0.5 transition-colors"
                  >
                    <UserX size={8} /> Mark Forfeit
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end">
              <div className={cn(
                "text-3xl font-black font-mono tracking-tighter leading-none",
                match.winnerId === displayP1Id ? "text-[#F27D26]" : "text-[#2A2B2F]"
              )}>
                {displayS1}
              </div>
              {match.status === 'completed' && match.sets && match.sets.length > 0 && (
                <div className="flex gap-1 mt-1">
                  {match.sets.map((s, i) => (
                    <span key={i} className="text-[10px] font-mono text-[#8E9299]">
                      {isSwapped ? s.s2 : s.s1}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between group/p2">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black border transition-colors",
                match.winnerId === displayP2Id ? "bg-[#F27D26] border-[#F27D26] text-white" : "bg-[#0A0A0A] border-[#2A2B2F] text-[#8E9299]"
              )}>
                {displayP2Name.charAt(0)}
              </div>
              <div className="flex flex-col min-w-0">
                <div className={cn(
                  "font-black truncate text-sm uppercase italic tracking-tight transition-colors",
                  match.winnerId === displayP2Id ? "text-[#F27D26]" : "text-white"
                )}>
                  {displayP2Name}
                </div>
                {match.status === 'pending' && displayP1Id && displayP2Id && (
                  <button 
                    onClick={() => handleForfeit(displayP1Id!)} 
                    className="text-[8px] font-black text-red-500/40 hover:text-red-500 uppercase tracking-widest flex items-center gap-1 mt-0.5 transition-colors"
                  >
                    <UserX size={8} /> Mark Forfeit
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end">
              <div className={cn(
                "text-3xl font-black font-mono tracking-tighter leading-none",
                match.winnerId === displayP2Id ? "text-[#F27D26]" : "text-[#2A2B2F]"
              )}>
                {displayS2}
              </div>
              {match.status === 'completed' && match.sets && match.sets.length > 0 && (
                <div className="flex gap-1 mt-1">
                  {match.sets.map((s, i) => (
                    <span key={i} className="text-[10px] font-mono text-[#8E9299]">
                      {isSwapped ? s.s1 : s.s2}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="mt-6 flex items-center justify-between gap-2 border-t border-[#2A2B2F]/50 pt-4">
          <div className="flex items-center gap-2">
            {match.status === 'pending' && (
              <span className="text-[9px] font-black uppercase tracking-widest text-[#8E9299]">
                Best of {bestOf}
              </span>
            )}
            {match.status === 'completed' && match.playedAt && (
              <div className="flex items-center gap-1.5 text-[#8E9299]">
                <Calendar size={11} className="shrink-0 text-[#F27D26]" />
                <span className="text-[8px] font-mono uppercase tracking-wider">
                  {new Date(match.playedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            {match.status === 'pending' && displayP1Id && displayP2Id && (
              <button
                onClick={() => setIsLiveOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-[#F27D26]/15 border border-[#F27D26]/40 text-[9px] font-black uppercase tracking-widest text-[#F27D26] hover:bg-[#F27D26] hover:text-white transition-all flex items-center gap-1"
                title="Open Live Court Scoreboard & Timer"
              >
                <Radio size={10} /> Live Score
              </button>
            )}
            <button 
              onClick={() => setIsModalOpen(true)}
              className="text-[9px] font-black uppercase tracking-widest text-[#F27D26] hover:underline transition-all"
            >
              {match.status === 'completed' ? 'Edit Score' : 'Record Score'}
            </button>
          </div>
        </div>
      </Card>
      <MatchScoreModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        match={match}
        p1Name={p1Name}
        p2Name={p2Name}
        bestOf={bestOf}
        isSwapped={isSwapped}
        onSave={handleSaveScore}
      />
      <LiveScorerModal
        isOpen={isLiveOpen}
        onClose={() => setIsLiveOpen(false)}
        match={match}
        p1Name={p1Name}
        p2Name={p2Name}
        bestOf={bestOf}
        isSwappedInitial={Boolean(isSwapped)}
        onSave={handleSaveScore}
      />
    </>
  );
};

function StatisticsView({ tournamentId }: { tournamentId: number }) {
  const stats = useLiveQuery(() => tournamentService.getTournamentStats(tournamentId), [tournamentId]);
  const players = useLiveQuery(() => tournamentService.getPlayers(tournamentId), [tournamentId]);

  if (!stats || !players) return null;

  const getPlayerName = (id: number | null) => {
    if (id === null) return 'TBD';
    return players.find(p => p.id === id)?.name || 'Unknown';
  };

  const topPerformer = stats.playerStats[0];
  const mvp = [...stats.playerStats].sort((a, b) => b.dominance - a.dominance)[0];
  const clutch = [...stats.playerStats].sort((a, b) => b.clutchFactor - a.clutchFactor)[0];

  const handlePrint = () => {
    window.focus();
    window.print();
  };

  return (
    <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-700 print-area">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 no-print">
        <div>
          <div className="flex items-center gap-3 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.3em] mb-3">
            <div className="w-8 h-px bg-[#F27D26]" />
            Performance Insights
          </div>
          <h3 className="text-4xl font-black tracking-tighter uppercase italic text-white">Tournament <span className="text-[#F27D26]">Analytics</span></h3>
        </div>
        <div className="flex items-center gap-4 bg-[#151619] p-2 rounded-2xl border border-[#2A2B2F]">
          <div className="px-4 py-2 text-center">
            <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-widest mb-1">Total Matches</div>
            <div className="text-xl font-black text-white">{stats.totalMatches}</div>
          </div>
          <div className="w-px h-8 bg-[#2A2B2F]" />
          <div className="px-4 py-2 text-center">
            <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-widest mb-1">Total Points</div>
            <div className="text-xl font-black text-white">{stats.totalPoints}</div>
          </div>
          <div className="w-px h-8 bg-[#2A2B2F]" />
          <button 
            onClick={() => window.open(window.location.href, '_blank')}
            className="w-10 h-10 rounded-xl bg-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white transition-colors"
            title="Open in new tab for better printing"
          >
            <ExternalLink size={18} />
          </button>
          <button 
            onClick={handlePrint}
            className="w-10 h-10 rounded-xl bg-[#2A2B2F] flex items-center justify-center text-[#8E9299] hover:text-white transition-colors"
          >
            <Printer size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="p-6 bg-gradient-to-br from-[#151619] to-[#0A0A0A] border-[#2A2B2F] relative group overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <CheckCircle2 size={48} className="text-[#F27D26]" />
          </div>
          <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em] mb-4">Completion Rate</div>
          <div className="text-4xl font-black text-white mb-2">{Math.round((stats.completedMatches / stats.totalMatches) * 100 || 0)}%</div>
          <div className="w-full bg-[#2A2B2F] h-1.5 rounded-full overflow-hidden">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${(stats.completedMatches / stats.totalMatches) * 100 || 0}%` }}
              className="h-full bg-[#F27D26]"
            />
          </div>
          <div className="text-[10px] text-[#8E9299] mt-3 font-mono">{stats.completedMatches} of {stats.totalMatches} matches finalized</div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-[#151619] to-[#0A0A0A] border-[#2A2B2F] relative group overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Trophy size={48} className="text-yellow-500" />
          </div>
          <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em] mb-4">Top Performer</div>
          <div className="text-2xl font-black text-white truncate mb-1 uppercase italic">{topPerformer?.name || 'N/A'}</div>
          <div className="flex items-center gap-3 mt-4">
            <div className="px-2 py-1 bg-green-500/10 rounded text-green-500 text-[10px] font-black uppercase tracking-widest">{topPerformer?.wins || 0} Wins</div>
            <div className="px-2 py-1 bg-[#F27D26]/10 rounded text-[#F27D26] text-[10px] font-black uppercase tracking-widest">{topPerformer?.streak || 0} Streak 🔥</div>
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-[#151619] to-[#0A0A0A] border-[#2A2B2F] relative group overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Zap size={48} className="text-[#F27D26]" />
          </div>
          <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em] mb-4">Tournament MVP</div>
          <div className="text-2xl font-black text-white truncate mb-1 uppercase italic">{mvp?.name || 'N/A'}</div>
          <div className="flex items-center gap-2 mt-4">
            <span className="text-2xl font-black text-[#F27D26]">+{mvp?.dominance.toFixed(1) || 0}</span>
            <span className="text-[10px] text-[#8E9299] font-mono uppercase">Avg Diff</span>
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-[#151619] to-[#0A0A0A] border-[#2A2B2F] relative group overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
            <Target size={48} className="text-blue-500" />
          </div>
          <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em] mb-4">Clutch King</div>
          <div className="text-2xl font-black text-white truncate mb-1 uppercase italic">{clutch?.name || 'N/A'}</div>
          <div className="flex items-center gap-2 mt-4">
            <span className="text-2xl font-black text-blue-500">{Math.round(clutch?.clutchFactor || 0)}%</span>
            <span className="text-[10px] text-[#8E9299] font-mono uppercase">Clutch Factor</span>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {stats.bestMatch && (
          <Card className="p-8 border-l-4 border-l-[#F27D26] bg-gradient-to-r from-[#151619] to-[#0A0A0A]">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 bg-[#F27D26]/10 rounded-xl flex items-center justify-center text-[#F27D26]">
                <Trophy size={20} />
              </div>
              <div>
                <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em]">Highest Scoring Match</div>
                <div className="text-xs text-[#F27D26] font-bold uppercase">Epic Battle</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.bestMatch.player1Id)}</div>
                <div className="text-5xl font-black text-white">{stats.bestMatch.score1}</div>
              </div>
              <div className="flex flex-col items-center">
                <div className="text-[#2A2B2F] font-black text-xl italic mb-1">VS</div>
                <div className="w-px h-12 bg-gradient-to-b from-transparent via-[#2A2B2F] to-transparent" />
              </div>
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.bestMatch.player2Id)}</div>
                <div className="text-5xl font-black text-white">{stats.bestMatch.score2}</div>
              </div>
            </div>
            <div className="mt-8 pt-6 border-t border-[#2A2B2F]/50 text-center">
              <span className="px-4 py-1.5 bg-[#0A0A0A] rounded-full text-[10px] text-[#8E9299] font-black uppercase tracking-[0.2em] border border-[#2A2B2F]">
                Combined Points: <span className="text-white">{stats.bestMatch.score1 + stats.bestMatch.score2}</span>
              </span>
            </div>
          </Card>
        )}

        {stats.mostCompetitiveMatch && (
          <Card className="p-8 border-l-4 border-l-blue-500 bg-gradient-to-r from-[#151619] to-[#0A0A0A]">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center text-blue-500">
                <Zap size={20} />
              </div>
              <div>
                <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em]">Most Competitive Match</div>
                <div className="text-xs text-blue-500 font-bold uppercase">Close Call</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.mostCompetitiveMatch.player1Id)}</div>
                <div className="text-5xl font-black text-white">{stats.mostCompetitiveMatch.score1}</div>
              </div>
              <div className="flex flex-col items-center">
                <div className="text-[#2A2B2F] font-black text-xl italic mb-1">VS</div>
                <div className="w-px h-12 bg-gradient-to-b from-transparent via-[#2A2B2F] to-transparent" />
              </div>
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.mostCompetitiveMatch.player2Id)}</div>
                <div className="text-5xl font-black text-white">{stats.mostCompetitiveMatch.score2}</div>
              </div>
            </div>
            <div className="mt-8 pt-6 border-t border-[#2A2B2F]/50 text-center">
              <span className="px-4 py-1.5 bg-[#0A0A0A] rounded-full text-[10px] text-[#8E9299] font-black uppercase tracking-[0.2em] border border-[#2A2B2F]">
                Point Difference: <span className="text-white">{Math.abs(stats.mostCompetitiveMatch.score1 - stats.mostCompetitiveMatch.score2)}</span>
              </span>
            </div>
          </Card>
        )}

        {stats.easiestMatch && (
          <Card className="p-8 border-l-4 border-l-green-500 bg-gradient-to-r from-[#151619] to-[#0A0A0A]">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 bg-green-500/10 rounded-xl flex items-center justify-center text-green-500">
                <Star size={20} />
              </div>
              <div>
                <div className="text-[10px] font-black text-[#8E9299] uppercase tracking-[0.2em]">Most Dominant Match</div>
                <div className="text-xs text-green-500 font-bold uppercase">Total Control</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.easiestMatch.player1Id)}</div>
                <div className="text-5xl font-black text-white">{stats.easiestMatch.score1}</div>
              </div>
              <div className="flex flex-col items-center">
                <div className="text-[#2A2B2F] font-black text-xl italic mb-1">VS</div>
                <div className="w-px h-12 bg-gradient-to-b from-transparent via-[#2A2B2F] to-transparent" />
              </div>
              <div className="text-center flex-1">
                <div className="text-sm font-black text-white uppercase italic truncate mb-2">{getPlayerName(stats.easiestMatch.player2Id)}</div>
                <div className="text-5xl font-black text-white">{stats.easiestMatch.score2}</div>
              </div>
            </div>
            <div className="mt-8 pt-6 border-t border-[#2A2B2F]/50 text-center">
              <span className="px-4 py-1.5 bg-[#0A0A0A] rounded-full text-[10px] text-[#8E9299] font-black uppercase tracking-[0.2em] border border-[#2A2B2F]">
                Point Margin: <span className="text-white">{Math.abs(stats.easiestMatch.score1 - stats.easiestMatch.score2)}</span>
              </span>
            </div>
          </Card>
        )}
      </div>

      <Card className="p-6">
        <h3 className="font-bold text-lg mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 size={20} className="text-[#F27D26]" />
            Advanced Performance Insights
          </div>
          <span className="text-[10px] font-mono text-[#8E9299] uppercase">Sorted by Wins & SOS</span>
        </h3>
        <div className="space-y-8">
          {stats.playerStats.map(p => (
            <div key={p.id} className="space-y-3 p-4 bg-[#0A0A0A] rounded-lg border border-[#2A2B2F]">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-lg">{p.name}</div>
                  <div className="flex gap-3 text-[10px] font-mono text-[#8E9299] uppercase mt-1">
                    <span className="text-green-500">Wins: {p.wins}</span>
                    <span className="text-red-500">Losses: {p.losses}</span>
                    <span className="text-yellow-500">Draws: {p.draws}</span>
                    <span>Streak: {p.streak}🔥</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-[#F27D26]">{Math.round(p.winRate)}%</div>
                  <div className="text-[10px] font-mono text-[#8E9299] uppercase">Win Rate</div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
                <div className="space-y-1">
                  <div className="text-[9px] font-mono text-[#8E9299] uppercase">Strength of Schedule</div>
                  <div className="text-sm font-bold">{Math.round(p.sos)}%</div>
                  <div className="h-1 bg-[#2A2B2F] rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${p.sos}%` }} />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[9px] font-mono text-[#8E9299] uppercase">Clutch Factor</div>
                  <div className="text-sm font-bold">{Math.round(p.clutchFactor)}%</div>
                  <div className="h-1 bg-[#2A2B2F] rounded-full overflow-hidden">
                    <div className="h-full bg-purple-500" style={{ width: `${p.clutchFactor}%` }} />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[9px] font-mono text-[#8E9299] uppercase">Dominance</div>
                  <div className="text-sm font-bold">{p.dominance.toFixed(1)}</div>
                  <div className="text-[9px] text-[#8E9299]">Avg Points Diff</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[9px] font-mono text-[#8E9299] uppercase">Total Points</div>
                  <div className="text-sm font-bold">+{p.pointsDiff}</div>
                  <div className="text-[9px] text-[#8E9299]">{p.pointsFor}F / {p.pointsAgainst}A</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function PreRegisteredPlayersView({ user, syncToCloud, showConfirm, isSyncing }: { user: User | null; syncToCloud: (isManual?: boolean) => void; showConfirm: any; isSyncing: boolean }) {
  const [name, setName] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [isCustomPlayerId, setIsCustomPlayerId] = useState(false);
  const [sport, setSport] = useState('Table Tennis');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [className, setClassName] = useState('');
  const [dob, setDob] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  
  const [search, setSearch] = useState('');
  const [selectedFilterTags, setSelectedFilterTags] = useState<string[]>([]);
  const [filterMatchMode, setFilterMatchMode] = useState<'all' | 'any'>('any');
  const [selectedClassFilter, setSelectedClassFilter] = useState('all');
  const [selectedSportFilter, setSelectedSportFilter] = useState('all');

  // DOB & Age Limit Filter States
  const [dobFilterTab, setDobFilterTab] = useState<'date' | 'month' | 'year' | 'age'>('date');
  const [dobStartDate, setDobStartDate] = useState('');
  const [dobEndDate, setDobEndDate] = useState('');
  const [dobStartMonth, setDobStartMonth] = useState('');
  const [dobEndMonth, setDobEndMonth] = useState('');
  const [dobStartYear, setDobStartYear] = useState('');
  const [dobEndYear, setDobEndYear] = useState('');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [activeAgeCategory, setActiveAgeCategory] = useState('');
  const [isDobFilterOpen, setIsDobFilterOpen] = useState(false);
  
  // Copy to clipboard & export state
  const [isCopyMenuOpen, setIsCopyMenuOpen] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPlayerId, setEditPlayerId] = useState('');
  const [editName, setEditName] = useState('');
  const [editSport, setEditSport] = useState('Table Tennis');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editTagInput, setEditTagInput] = useState('');
  const [editClassName, setEditClassName] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editPhoto, setEditPhoto] = useState<string | undefined>(undefined);

  const [isBulkTextModalOpen, setIsBulkTextModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');

  const [cropState, setCropState] = useState<{
    isOpen: boolean;
    image: string;
    isEdit: boolean;
  }>({ isOpen: false, image: '', isEdit: false });

  const players = useLiveQuery(() => tournamentService.getPreRegisteredPlayers());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  const excelImportInputRef = useRef<HTMLInputElement>(null);

  // Auto-calculated next Player ID
  const nextGeneratedPlayerId = useMemo(() => {
    if (!players || players.length === 0) return 'PL-1001';
    const used = new Set<string>();
    let maxNum = 1000;
    for (const p of players) {
      const idVal = p.playerId || '';
      if (idVal) {
        used.add(idVal.toUpperCase().trim());
        const match = idVal.match(/(?:PL-|#|ID-)?(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNum && num < 1000000) {
            maxNum = num;
          }
        }
      }
    }
    let next = maxNum + 1;
    while (used.has(`PL-${next}`)) {
      next++;
    }
    return `PL-${next}`;
  }, [players]);

  // Keep playerId initialized with nextGeneratedPlayerId unless user types custom
  useEffect(() => {
    if (!isCustomPlayerId) {
      setPlayerId(nextGeneratedPlayerId);
    }
  }, [nextGeneratedPlayerId, isCustomPlayerId]);

  // Real-time uniqueness validator for Add Form
  const playerIdCheck = useMemo(() => {
    const trimmed = playerId.trim().toUpperCase();
    if (!trimmed) return { valid: false, reason: 'ID required' };
    const duplicate = players?.find(p => (p.playerId || '').trim().toUpperCase() === trimmed);
    if (duplicate) {
      return { valid: false, reason: `Taken by "${duplicate.name}"` };
    }
    return { valid: true, reason: 'Unique & Available' };
  }, [playerId, players]);

  // Real-time uniqueness validator for Edit Form
  const editPlayerIdCheck = useMemo(() => {
    const trimmed = editPlayerId.trim().toUpperCase();
    if (!trimmed) return { valid: false, reason: 'ID required' };
    const duplicate = players?.find(p => p.id !== editingId && (p.playerId || '').trim().toUpperCase() === trimmed);
    if (duplicate) {
      return { valid: false, reason: `Taken by "${duplicate.name}"` };
    }
    return { valid: true, reason: 'Unique & Available' };
  }, [editPlayerId, editingId, players]);

  const normalizeDateOfBirth = (val: any): string => {
    if (!val) return '';
    if (typeof val === 'number') {
      try {
        const date = new Date(Math.round((val - 25569) * 86400 * 1000));
        return date.toISOString().split('T')[0];
      } catch {
        return '';
      }
    }
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return str;
    }
    const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      const day = dmyMatch[1].padStart(2, '0');
      const month = dmyMatch[2].padStart(2, '0');
      const year = dmyMatch[3];
      return `${year}-${month}-${day}`;
    }
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      try {
        return parsed.toISOString().split('T')[0];
      } catch {
        return str;
      }
    }
    return str;
  };

  // Extract all unique tags & classes across players
  const allUniqueTags = useMemo(() => {
    const map = new Map<string, number>();
    players?.forEach(p => {
      const pTags = p.tags && p.tags.length > 0 ? p.tags : (p.group ? [p.group] : []);
      pTags.forEach(t => {
        const trimmed = t.trim();
        if (trimmed) {
          map.set(trimmed, (map.get(trimmed) || 0) + 1);
        }
      });
    });
    return Array.from(map.entries()).map(([tag, count]) => ({ tag, count }));
  }, [players]);

  const allClasses = useMemo(() => {
    const map = new Map<string, number>();
    players?.forEach(p => {
      if (p.class && p.class.trim()) {
        const trimmed = p.class.trim();
        map.set(trimmed, (map.get(trimmed) || 0) + 1);
      }
    });
    return Array.from(map.entries()).map(([cls, count]) => ({ cls, count }));
  }, [players]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean = false) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Image is too large. Please select an image under 5MB.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        setCropState({
          isOpen: true,
          image: base64,
          isEdit
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = (croppedImage: string) => {
    if (cropState.isEdit) setEditPhoto(croppedImage);
    else setPhoto(croppedImage);
    setCropState({ isOpen: false, image: '', isEdit: false });
  };

  const addTag = (tagToAdd: string, isEdit: boolean = false) => {
    const trimmed = tagToAdd.trim().replace(/^#+/, '');
    if (!trimmed) return;
    if (isEdit) {
      if (!editTags.includes(trimmed)) {
        setEditTags([...editTags, trimmed]);
      }
      setEditTagInput('');
    } else {
      if (!tags.includes(trimmed)) {
        setTags([...tags, trimmed]);
      }
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove: string, isEdit: boolean = false) => {
    if (isEdit) {
      setEditTags(editTags.filter(t => t !== tagToRemove));
    } else {
      setTags(tags.filter(t => t !== tagToRemove));
    }
  };

  const handleAdd = async () => {
    if (!name.trim()) return;
    try {
      // If there's uncommitted tagInput, include it
      let finalTags = [...tags];
      if (tagInput.trim()) {
        const extra = tagInput.split(',').map(t => t.trim().replace(/^#+/, '')).filter(Boolean);
        extra.forEach(t => {
          if (!finalTags.includes(t)) finalTags.push(t);
        });
      }

      await tournamentService.addPreRegisteredPlayer(
        name.trim(), 
        sport, 
        finalTags, 
        className.trim(), 
        photo, 
        dob.trim() || undefined,
        playerId.trim() || undefined
      );
      setName('');
      setTags([]);
      setTagInput('');
      setClassName('');
      setDob('');
      setPhoto(undefined);
      setIsCustomPlayerId(false);
      syncToCloud();
    } catch (error: any) {
      showConfirm('Error Adding Player', error.message, () => {}, 'primary');
    }
  };

  const handleDelete = async (id: number) => {
    showConfirm(
      'Remove Player',
      'Are you sure you want to remove this player from the club database?',
      async () => {
        await tournamentService.deletePreRegisteredPlayer(id);
        syncToCloud();
      },
      'danger'
    );
  };

  const handleStartEdit = (p: any) => {
    setEditingId(p.id);
    setEditPlayerId(p.playerId || `PL-${1000 + (p.id || 0)}`);
    setEditName(p.name);
    setEditSport(p.sport || 'Table Tennis');
    const pTags = p.tags && p.tags.length > 0 ? p.tags : (p.group ? [p.group] : []);
    setEditTags(pTags);
    setEditTagInput('');
    setEditClassName(p.class || '');
    setEditDob(p.dob || '');
    setEditPhoto(p.photo);
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editName.trim()) return;
    try {
      let finalTags = [...editTags];
      if (editTagInput.trim()) {
        const extra = editTagInput.split(',').map(t => t.trim().replace(/^#+/, '')).filter(Boolean);
        extra.forEach(t => {
          if (!finalTags.includes(t)) finalTags.push(t);
        });
      }

      await tournamentService.updatePreRegisteredPlayer(editingId, {
        playerId: editPlayerId.trim() || undefined,
        name: editName.trim(),
        sport: editSport,
        tags: finalTags,
        class: editClassName.trim(),
        dob: editDob.trim() || undefined,
        photo: editPhoto
      });
      setEditingId(null);
      syncToCloud(true);
    } catch (error: any) {
      showConfirm('Update Error', error.message, () => {}, 'primary');
    }
  };

  const handleDeleteAll = () => {
    if (!players || players.length === 0) return;
    showConfirm(
      'Clear Database',
      'Are you sure you want to delete ALL players from the club database? This action is permanent.',
      async () => {
        await tournamentService.deleteAllPreRegisteredPlayers();
        syncToCloud();
      },
      'danger'
    );
  };

  const handlePrint = () => {
    window.print();
  };

  // Copy to clipboard helper
  const copyToClipboard = async (text: string, label: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedFeedback(`Copied ${filteredPlayers?.length || 0} players (${label})!`);
      setTimeout(() => setCopiedFeedback(null), 3000);
      setIsCopyMenuOpen(false);
    } catch {
      alert('Unable to copy to clipboard.');
    }
  };

  // Copy filtered player list in various formats
  const handleCopyFilteredList = (formatType: 'tsv' | 'text' | 'names' | 'csv' | 'markdown' = 'tsv') => {
    if (!filteredPlayers || filteredPlayers.length === 0) {
      alert('No players found in current list to copy.');
      return;
    }

    if (formatType === 'tsv') {
      // Tab-separated: Perfect for direct paste into Excel or Google Sheets
      const headers = ['#', 'Player ID', 'Player Name', 'Sport', 'Class / Year', 'Date of Birth', 'Age', 'Tags'].join('\t');
      const rows = filteredPlayers.map((p, idx) => {
        const ageInfo = calculatePlayerAge(p.dob);
        const pTags = p.tags && p.tags.length > 0 ? p.tags.join(', ') : (p.group || '');
        return [
          idx + 1,
          p.playerId || `PL-${1000 + (p.id || 0)}`,
          p.name,
          p.sport || 'Table Tennis',
          p.class || '',
          p.dob || '',
          ageInfo ? `${ageInfo.age}` : '',
          pTags
        ].join('\t');
      });
      copyToClipboard([headers, ...rows].join('\n'), 'Excel/Sheets Table');
    } else if (formatType === 'text') {
      const filterInfo = activeFilterSummary.length > 0 ? `\n🔍 Filter: ${activeFilterSummary.join(' | ')}` : '';
      const header = `📋 Club Players (${filteredPlayers.length} Players)${filterInfo}\n` + '―'.repeat(45);
      const rows = filteredPlayers.map((p, idx) => {
        const ageInfo = calculatePlayerAge(p.dob);
        const pTags = p.tags && p.tags.length > 0 ? p.tags.map(t => `#${t}`).join(' ') : '';
        const details = [
          p.class ? `Class: ${p.class}` : '',
          ageInfo ? `Age: ${ageInfo.age}y` : (p.dob ? `DOB: ${p.dob}` : ''),
          pTags ? `Tags: ${pTags}` : ''
        ].filter(Boolean).join(' | ');
        return `${idx + 1}. [${p.playerId || `PL-${1000 + (p.id || 0)}`}] ${p.name} (${p.sport || 'Table Tennis'})${details ? ` — ${details}` : ''}`;
      });
      copyToClipboard([header, ...rows].join('\n'), 'Formatted List');
    } else if (formatType === 'names') {
      const rows = filteredPlayers.map(p => p.name);
      copyToClipboard(rows.join('\n'), 'Names List');
    } else if (formatType === 'csv') {
      const headers = '"#","Player ID","Player Name","Sport","Class","Date of Birth","Age","Tags"';
      const rows = filteredPlayers.map((p, idx) => {
        const ageInfo = calculatePlayerAge(p.dob);
        const pTags = p.tags && p.tags.length > 0 ? p.tags.join(', ') : (p.group || '');
        return `"${idx + 1}","${p.playerId || `PL-${1000 + (p.id || 0)}`}","${p.name.replace(/"/g, '""')}","${(p.sport || 'Table Tennis').replace(/"/g, '""')}","${(p.class || '').replace(/"/g, '""')}","${p.dob || ''}","${ageInfo ? ageInfo.age : ''}","${pTags.replace(/"/g, '""')}"`;
      });
      copyToClipboard([headers, ...rows].join('\n'), 'CSV');
    } else if (formatType === 'markdown') {
      const headers = '| # | Player ID | Player Name | Sport | Class | DOB | Age | Tags |\n|---|---|---|---|---|---|---|---|';
      const rows = filteredPlayers.map((p, idx) => {
        const ageInfo = calculatePlayerAge(p.dob);
        const pTags = p.tags && p.tags.length > 0 ? p.tags.join(', ') : (p.group || '-');
        return `| ${idx + 1} | ${p.playerId || `PL-${1000 + (p.id || 0)}`} | ${p.name} | ${p.sport || 'Table Tennis'} | ${p.class || '-'} | ${p.dob || '-'} | ${ageInfo ? `${ageInfo.age} yrs` : '-'} | ${pTags} |`;
      });
      copyToClipboard([headers, ...rows].join('\n'), 'Markdown Table');
    }
  };

  // Export to Excel (Respects filtered list if filtered)
  const handleExportExcel = (exportFilteredOnly: boolean = false) => {
    const listToExport = exportFilteredOnly ? filteredPlayers : (isAnyFilterActive ? filteredPlayers : players);
    if (!listToExport || listToExport.length === 0) {
      alert('No players to export.');
      return;
    }
    const data = listToExport.map(p => {
      const pTags = p.tags && p.tags.length > 0 ? p.tags.join(', ') : (p.group || '');
      const ageInfo = calculatePlayerAge(p.dob);
      return {
        'Player ID': p.playerId || `PL-${1000 + (p.id || 0)}`,
        'Player Name': p.name,
        'Sport': p.sport || 'Table Tennis',
        'Class': p.class || '',
        'Date of Birth': p.dob || '',
        'Current Age': ageInfo ? ageInfo.age : '',
        'Tags': pTags,
        'Photo': p.photo ? 'Yes' : 'No',
        'Last Updated': p.lastUpdated ? new Date(p.lastUpdated).toLocaleDateString() : ''
      };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    const sheetName = exportFilteredOnly || isAnyFilterActive ? 'Filtered Players' : 'Club Players';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const prefix = exportFilteredOnly || isAnyFilterActive ? 'Filtered_Club_Players' : 'Club_Players';
    XLSX.writeFile(wb, `${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Import from Excel or CSV
  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsName = wb.SheetNames[0];
        const ws = wb.Sheets[wsName];
        const rawData: any[] = XLSX.utils.sheet_to_json(ws);

        if (rawData.length === 0) {
          alert('The uploaded spreadsheet has no data rows.');
          return;
        }

        let importedCount = 0;
        let skippedCount = 0;

        for (const row of rawData) {
          // Normalize column names
          const rawId = (row['Player ID'] || row['PlayerId'] || row['ID'] || row['Player Code'] || row['Member ID'] || '').toString().trim();
          const playerName = (row['Player Name'] || row['Name'] || row['name'] || row['PLAYER NAME'] || '').toString().trim();
          if (!playerName) continue;

          const playerSport = (row['Sport'] || row['sport'] || 'Table Tennis').toString().trim();
          const playerClass = (row['Class'] || row['class'] || row['Grade'] || '').toString().trim();
          const rawTags = (row['Tags'] || row['tags'] || row['Group'] || row['group'] || '').toString();
          const rawDob = row['Date of Birth'] || row['DOB'] || row['dob'] || row['Birth Date'] || row['Birthdate'] || row['Birthday'] || '';
          const playerDob = normalizeDateOfBirth(rawDob);
          
          const parsedTags = rawTags.split(',').map((t: string) => t.trim().replace(/^#+/, '')).filter(Boolean);

          try {
            await tournamentService.addPreRegisteredPlayer(
              playerName, 
              playerSport, 
              parsedTags, 
              playerClass, 
              undefined, 
              playerDob,
              rawId || undefined
            );
            importedCount++;
          } catch {
            skippedCount++;
          }
        }

        syncToCloud();
        showConfirm(
          'Import Complete',
          `Successfully imported ${importedCount} player(s). ${skippedCount > 0 ? `${skippedCount} duplicate(s) skipped.` : ''}`,
          () => {},
          'primary'
        );
      } catch (err: any) {
        alert(`Error reading file: ${err.message}`);
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  // Bulk add via text paste
  const handleBulkTextImport = async () => {
    if (!bulkText.trim()) return;
    const lines = bulkText.split('\n').map(l => l.trim()).filter(Boolean);
    let addedCount = 0;
    let skippedCount = 0;

    for (const line of lines) {
      // Support formats:
      // "ID | Name | Class | DOB | Tag1, Tag2"
      // "Name | Class | DOB | Tag1, Tag2"
      // "Name | Class | Tag1, Tag2"
      // "Name | DOB"
      // "Name"
      const parts = line.includes('|') ? line.split('|').map(s => s.trim()) : [line];
      let pId = '';
      let pName = '';
      let pClass = '';
      let pDob = '';
      let pTags: string[] = [];

      if (parts.length >= 5) {
        pId = parts[0];
        pName = parts[1];
        pClass = parts[2];
        pDob = normalizeDateOfBirth(parts[3]);
        pTags = parts[4] ? parts[4].split(',').map(s => s.trim().replace(/^#+/, '')).filter(Boolean) : [];
      } else if (parts.length === 4) {
        // Could be "ID | Name | Class | DOB" or "Name | Class | DOB | Tags"
        if (/^(?:PL-|ID-|#)?[A-Z0-9_-]+$/i.test(parts[0]) && parts[0].length < 15 && !parts[0].includes(' ')) {
          pId = parts[0];
          pName = parts[1];
          pClass = parts[2];
          pDob = normalizeDateOfBirth(parts[3]);
        } else {
          pName = parts[0];
          pClass = parts[1];
          pDob = normalizeDateOfBirth(parts[2]);
          pTags = parts[3] ? parts[3].split(',').map(s => s.trim().replace(/^#+/, '')).filter(Boolean) : [];
        }
      } else if (parts.length === 3) {
        pName = parts[0];
        pClass = parts[1];
        if (/^\d{4}-\d{2}-\d{2}$/.test(parts[2]) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(parts[2])) {
          pDob = normalizeDateOfBirth(parts[2]);
        } else {
          pTags = parts[2].split(',').map(s => s.trim().replace(/^#+/, '')).filter(Boolean);
        }
      } else if (parts.length === 2) {
        pName = parts[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(parts[1]) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(parts[1])) {
          pDob = normalizeDateOfBirth(parts[1]);
        } else {
          pClass = parts[1];
        }
      } else {
        pName = parts[0];
      }

      if (!pName) continue;
      try {
        await tournamentService.addPreRegisteredPlayer(
          pName, 
          sport, 
          pTags, 
          pClass, 
          undefined, 
          pDob,
          pId || undefined
        );
        addedCount++;
      } catch {
        skippedCount++;
      }
    }

    setBulkText('');
    setIsBulkTextModalOpen(false);
    syncToCloud();
    showConfirm(
      'Bulk Entry Complete',
      `Added ${addedCount} new player(s). ${skippedCount > 0 ? `${skippedCount} existing skipped.` : ''}`,
      () => {},
      'primary'
    );
  };

  const clearDobFilters = () => {
    setDobStartDate('');
    setDobEndDate('');
    setDobStartMonth('');
    setDobEndMonth('');
    setDobStartYear('');
    setDobEndYear('');
    setAgeMin('');
    setAgeMax('');
    setActiveAgeCategory('');
  };

  const isDobFilterActive = Boolean(
    dobStartDate || dobEndDate || 
    dobStartMonth || dobEndMonth || 
    dobStartYear || dobEndYear || 
    ageMin || ageMax || activeAgeCategory
  );

  // Toggle filter tag
  const toggleFilterTag = (tag: string) => {
    if (selectedFilterTags.includes(tag)) {
      setSelectedFilterTags(selectedFilterTags.filter(t => t !== tag));
    } else {
      setSelectedFilterTags([...selectedFilterTags, tag]);
    }
  };

  // Filtered players calculation
  const filteredPlayers = useMemo(() => {
    return players?.filter(p => {
      const pTags = p.tags && p.tags.length > 0 ? p.tags : (p.group ? [p.group] : []);
      const pClass = (p.class || '').toLowerCase();
      const pName = p.name.toLowerCase();
      const pId = (p.playerId || '').toLowerCase();
      const term = search.toLowerCase();
      const pDob = p.dob || '';
      const ageInfo = calculatePlayerAge(p.dob);
      const ageStr = ageInfo ? `${ageInfo.age}` : '';

      // Search match (including Player ID)
      const matchesSearch = !term ||
        pName.includes(term) ||
        pId.includes(term) ||
        pClass.includes(term) ||
        pDob.includes(term) ||
        (ageInfo && (ageInfo.formatted.toLowerCase().includes(term) || ageStr === term || ageInfo.birthDateFormatted.toLowerCase().includes(term))) ||
        pTags.some(t => t.toLowerCase().includes(term)) ||
        (p.sport || '').toLowerCase().includes(term);

      // Class filter
      const matchesClass = selectedClassFilter === 'all' || p.class === selectedClassFilter;

      // Sport filter
      const matchesSport = selectedSportFilter === 'all' || p.sport === selectedSportFilter;

      // Tag filter
      let matchesTags = true;
      if (selectedFilterTags.length > 0) {
        if (filterMatchMode === 'all') {
          matchesTags = selectedFilterTags.every(st => pTags.includes(st));
        } else {
          matchesTags = selectedFilterTags.some(st => pTags.includes(st));
        }
      }

      // DOB & Age Range Filter
      let matchesDob = true;
      if (isDobFilterActive) {
        if (!p.dob || !p.dob.trim()) {
          matchesDob = false;
        } else {
          const pDateStr = p.dob; // "YYYY-MM-DD"
          const pYear = parseInt(pDateStr.split('-')[0], 10);
          const pMonthStr = pDateStr.substring(0, 7); // "YYYY-MM"
          const playerAge = ageInfo ? ageInfo.age : null;

          // 1. Exact Date range (YYYY-MM-DD)
          if (dobStartDate && pDateStr < dobStartDate) {
            matchesDob = false;
          }
          if (dobEndDate && pDateStr > dobEndDate) {
            matchesDob = false;
          }

          // 2. Month range (YYYY-MM)
          if (dobStartMonth && pMonthStr < dobStartMonth) {
            matchesDob = false;
          }
          if (dobEndMonth && pMonthStr > dobEndMonth) {
            matchesDob = false;
          }

          // 3. Year range (YYYY)
          if (dobStartYear && !isNaN(parseInt(dobStartYear, 10)) && pYear < parseInt(dobStartYear, 10)) {
            matchesDob = false;
          }
          if (dobEndYear && !isNaN(parseInt(dobEndYear, 10)) && pYear > parseInt(dobEndYear, 10)) {
            matchesDob = false;
          }

          // 4. Age range
          if (ageMin && (playerAge === null || playerAge < parseInt(ageMin, 10))) {
            matchesDob = false;
          }
          if (ageMax && (playerAge === null || playerAge > parseInt(ageMax, 10))) {
            matchesDob = false;
          }

          // 5. Age Category Presets
          if (activeAgeCategory) {
            if (playerAge === null) {
              matchesDob = false;
            } else {
              if (activeAgeCategory === 'u10' && playerAge > 10) matchesDob = false;
              if (activeAgeCategory === 'u12' && playerAge > 12) matchesDob = false;
              if (activeAgeCategory === 'u14' && playerAge > 14) matchesDob = false;
              if (activeAgeCategory === 'u16' && playerAge > 16) matchesDob = false;
              if (activeAgeCategory === 'u18' && playerAge > 18) matchesDob = false;
              if (activeAgeCategory === 'u21' && playerAge > 21) matchesDob = false;
              if (activeAgeCategory === 'senior' && playerAge < 18) matchesDob = false;
            }
          }
        }
      }

      return matchesSearch && matchesClass && matchesSport && matchesTags && matchesDob;
    });
  }, [
    players, 
    search, 
    selectedFilterTags, 
    filterMatchMode, 
    selectedClassFilter, 
    selectedSportFilter, 
    isDobFilterActive, 
    dobStartDate, 
    dobEndDate, 
    dobStartMonth, 
    dobEndMonth, 
    dobStartYear, 
    dobEndYear, 
    ageMin, 
    ageMax, 
    activeAgeCategory
  ]);

  // Check if any filter is active
  const isAnyFilterActive = Boolean(
    search.trim() ||
    selectedClassFilter !== 'all' ||
    selectedSportFilter !== 'all' ||
    selectedFilterTags.length > 0 ||
    isDobFilterActive
  );

  // Applied filter summary descriptions
  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    if (selectedClassFilter !== 'all') parts.push(`Class: ${selectedClassFilter}`);
    if (selectedSportFilter !== 'all') parts.push(`Sport: ${selectedSportFilter}`);
    if (selectedFilterTags.length > 0) parts.push(`Tags (${filterMatchMode.toUpperCase()}): #${selectedFilterTags.join(', #')}`);
    if (isDobFilterActive) {
      if (dobStartDate || dobEndDate) parts.push(`DOB: ${dobStartDate || '...'} to ${dobEndDate || '...'}`);
      else if (dobStartMonth || dobEndMonth) parts.push(`Month: ${dobStartMonth || '...'} to ${dobEndMonth || '...'}`);
      else if (dobStartYear || dobEndYear) parts.push(`Year: ${dobStartYear || '...'} to ${dobEndYear || '...'}`);
      else if (activeAgeCategory) parts.push(`Category: ${activeAgeCategory.toUpperCase()}`);
      else if (ageMin || ageMax) parts.push(`Age: ${ageMin || '0'} - ${ageMax || '∞'} yrs`);
    }
    return parts;
  }, [
    search, 
    selectedClassFilter, 
    selectedSportFilter, 
    selectedFilterTags, 
    filterMatchMode, 
    isDobFilterActive, 
    dobStartDate, 
    dobEndDate, 
    dobStartMonth, 
    dobEndMonth, 
    dobStartYear, 
    dobEndYear, 
    activeAgeCategory, 
    ageMin, 
    ageMax
  ]);

  return (
    <div className="space-y-6 print-area">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold">Club Player Database</h2>
            <span className="text-xs bg-[#F27D26]/10 text-[#F27D26] font-bold px-2 py-0.5 rounded-full">
              {players?.length || 0} Players
            </span>
            {isAnyFilterActive && (
              <span className="text-xs bg-emerald-500/10 text-emerald-400 font-bold px-2 py-0.5 rounded-full border border-emerald-500/20">
                {filteredPlayers?.length || 0} Filtered
              </span>
            )}
          </div>
          <p className="text-xs text-[#8E9299]">Manage players with Date of Birth (DOB), calculated age, classes, and multi-criteria tags</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input 
            ref={excelImportInputRef}
            type="file" 
            accept=".xlsx, .xls, .csv" 
            className="hidden" 
            onChange={handleExcelImport}
          />
          <Button 
            variant="secondary" 
            onClick={() => excelImportInputRef.current?.click()}
            className="gap-1.5 h-9 text-[10px] uppercase font-bold tracking-wider"
            title="Import players from Excel (.xlsx) or CSV"
          >
            <Upload size={14} /> IMPORT EXCEL
          </Button>
          <Button 
            variant="secondary" 
            onClick={() => handleExportExcel(false)}
            className="gap-1.5 h-9 text-[10px] uppercase font-bold tracking-wider"
            title="Export player list to Excel"
          >
            <FileSpreadsheet size={14} /> EXPORT
          </Button>
          <Button 
            variant="secondary" 
            onClick={() => setIsBulkTextModalOpen(true)}
            className="gap-1.5 h-9 text-[10px] uppercase font-bold tracking-wider"
            title="Quick paste multiple players"
          >
            <List size={14} /> BULK PASTE
          </Button>
          {user && (
            <button 
              onClick={() => syncToCloud(true)}
              className="h-9 px-3 rounded-lg bg-[#F27D26]/5 text-[#F27D26] hover:bg-[#F27D26]/10 border border-[#F27D26]/20 flex items-center gap-1.5 transition-all font-bold text-[10px] uppercase tracking-wider"
              title="Upload player database to cloud"
            >
              <Cloud size={14} /> UPLOAD
            </button>
          )}
          <Button 
            variant="secondary" 
            onClick={handlePrint} 
            className={cn("gap-1.5 h-9 text-[10px] uppercase font-bold tracking-wider", isAnyFilterActive && "border-[#F27D26]/40 text-[#F27D26]")}
            title={isAnyFilterActive ? `Print ${filteredPlayers?.length || 0} filtered players` : "Print all players"}
          >
            <Printer size={14} /> {isAnyFilterActive ? `PRINT (${filteredPlayers?.length || 0})` : 'PRINT'}
          </Button>
        </div>
      </div>

      {/* Add Player Card */}
      <Card className="p-5 no-print border-[#2A2B2F] bg-[#121316]">
        <div className="text-xs font-bold uppercase tracking-wider text-[#8E9299] mb-3 flex items-center gap-2">
          <UserPlus size={15} className="text-[#F27D26]" /> Add New Club Player
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
          {/* Player ID (Auto / Custom) */}
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-mono uppercase text-[#8E9299]">
                Player ID *
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsCustomPlayerId(false);
                  setPlayerId(nextGeneratedPlayerId);
                }}
                className="text-[9px] font-bold text-[#F27D26] hover:underline flex items-center gap-0.5"
                title="Reset to Auto-Generated ID"
              >
                <RefreshCw size={9} /> Auto
              </button>
            </div>
            <div className="relative">
              <input
                type="text"
                value={playerId}
                onChange={e => {
                  setIsCustomPlayerId(true);
                  setPlayerId(e.target.value);
                }}
                placeholder="e.g. PL-1001"
                className={cn(
                  "w-full bg-[#0A0A0A] border rounded-lg py-2 pl-2.5 pr-14 text-xs font-mono text-white focus:outline-none transition-colors",
                  playerIdCheck.valid 
                    ? "border-[#2A2B2F] focus:border-[#F27D26]" 
                    : "border-red-500/80 focus:border-red-500 text-red-300"
                )}
              />
              <span className={cn(
                "absolute right-1.5 top-1/2 -translate-y-1/2 text-[8px] font-bold px-1.5 py-0.5 rounded tracking-wider uppercase pointer-events-none",
                playerIdCheck.valid 
                  ? (isCustomPlayerId ? "bg-amber-500/15 text-amber-400 border border-amber-500/30" : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30")
                  : "bg-red-500/20 text-red-400 border border-red-500/30"
              )}>
                {playerIdCheck.valid ? (isCustomPlayerId ? 'Custom' : 'Auto') : 'Taken'}
              </span>
            </div>
            {!playerIdCheck.valid && (
              <span className="text-[9px] text-red-400 mt-1 block">
                {playerIdCheck.reason}
              </span>
            )}
          </div>

          {/* Player Name */}
          <div className="md:col-span-3">
            <Input 
              label="Player Name *" 
              value={name} 
              onChange={e => setName(e.target.value)} 
              placeholder="e.g. John Smith" 
              onKeyDown={e => {
                if (e.key === 'Enter') handleAdd();
              }}
            />
          </div>

          {/* Default Sport */}
          <div className="md:col-span-2">
            <Select 
              label="Default Sport" 
              value={sport} 
              onChange={e => setSport(e.target.value)} 
              options={[
                { label: 'Table Tennis', value: 'Table Tennis' },
                { label: 'Badminton', value: 'Badminton' },
                { label: 'Tennis', value: 'Tennis' },
                { label: 'Chess', value: 'Chess' },
                { label: 'Carrom', value: 'Carrom' },
                { label: 'Other', value: 'Other' }
              ]} 
            />
          </div>

          {/* Class (e.g. Seven / 2026) */}
          <div className="md:col-span-2">
            <Input 
              label="Class / Year" 
              value={className} 
              onChange={e => setClassName(e.target.value)} 
              placeholder="e.g. Seven / 2026" 
            />
          </div>

          {/* Date of Birth (DOB) */}
          <div className="md:col-span-3">
            <Input 
              type="date"
              label="Date of Birth" 
              value={dob} 
              onChange={e => setDob(e.target.value)} 
            />
            {dob && calculatePlayerAge(dob) && (
              <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1 mt-1 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                <Cake size={11} /> Age: {calculatePlayerAge(dob)?.formatted}
              </span>
            )}
          </div>

          {/* Multiple Tags Input */}
          <div className="md:col-span-12">
            <label className="block text-[11px] font-mono uppercase text-[#8E9299] mb-1.5">
              Tags (Multiple Criteria)
            </label>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Tag size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E9299]" />
                  <input
                    type="text"
                    value={tagInput}
                    onChange={e => setTagInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTag(tagInput);
                      }
                    }}
                    placeholder="Add tag (e.g. Red House, U-14)..."
                    className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 pl-8 pr-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                  />
                </div>
                {tagInput.trim() && (
                  <button 
                    type="button"
                    onClick={() => addTag(tagInput)}
                    className="px-2 py-1.5 bg-[#F27D26] text-white rounded-lg text-xs font-bold hover:bg-[#d96a1a] transition-all"
                  >
                    Add
                  </button>
                )}
              </div>

              {/* Added Tags Chips */}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {tags.map(t => (
                    <span 
                      key={t}
                      className="inline-flex items-center gap-1 text-[10px] bg-[#F27D26]/15 text-[#F27D26] border border-[#F27D26]/30 px-2 py-0.5 rounded-md font-bold"
                    >
                      #{t}
                      <button 
                        type="button" 
                        onClick={() => removeTag(t)}
                        className="hover:text-white transition-colors"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Suggested quick tags */}
              {allUniqueTags.length > 0 && tags.length < 5 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[9px] text-[#8E9299]">Suggestions:</span>
                  {allUniqueTags.slice(0, 6).map(({ tag }) => (
                    !tags.includes(tag) ? (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => addTag(tag)}
                        className="text-[9px] bg-white/5 hover:bg-[#F27D26]/10 text-white/70 hover:text-[#F27D26] border border-[#2A2B2F] hover:border-[#F27D26]/40 px-1.5 py-0.5 rounded transition-colors"
                      >
                        +{tag}
                      </button>
                    ) : null
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Photo & Add Button */}
          <div className="md:col-span-12 flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#2A2B2F]/60 items-center justify-between">
            <div className="flex items-center gap-2">
              <input 
                ref={fileInputRef}
                type="file" 
                accept="image/*" 
                className="hidden" 
                onClick={(e) => (e.currentTarget.value = '')}
                onChange={(e) => handlePhotoUpload(e)} 
              />
              <Button 
                variant={photo ? "secondary" : "ghost"} 
                className="border border-dashed border-[#2A2B2F] h-9 relative group/photo-btn text-xs px-3"
                onClick={() => fileInputRef.current?.click()}
              >
                {photo ? (
                  <div className="flex items-center gap-1.5">
                    <img src={photo} className="w-5 h-5 rounded-full object-cover" />
                    <span className="text-[10px] font-bold">PHOTO ATTACHED</span>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        setPhoto(undefined);
                      }}
                      className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover/photo-btn:opacity-100 transition-opacity hover:bg-red-600 shadow z-10"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[#8E9299]">
                    <Camera size={14} />
                    <span className="text-[10px]">ADD PHOTO</span>
                  </div>
                )}
              </Button>
            </div>

            <Button onClick={handleAdd} disabled={!name.trim()} className="w-full sm:w-auto h-9 text-xs px-6">
              <UserPlus size={15} />
              SAVE PLAYER
            </Button>
          </div>
        </div>
      </Card>

      {/* Image Crop Modal */}
      {cropState.isOpen && (
        <ImageCropModal
          image={cropState.image}
          onCrop={handleCropComplete}
          onCancel={() => setCropState({ isOpen: false, image: '', isEdit: false })}
        />
      )}

      {/* Bulk Text Import Modal */}
      {isBulkTextModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-6 bg-[#151619] border-[#2A2B2F] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <List size={18} className="text-[#F27D26]" />
                <h3 className="text-lg font-bold">Bulk Paste Players</h3>
              </div>
              <button onClick={() => setIsBulkTextModalOpen(false)} className="text-[#8E9299] hover:text-white">
                <X size={18} />
              </button>
            </div>
            
            <p className="text-xs text-[#8E9299]">
              Paste one player per line. Formats supported: <code className="text-[#F27D26] bg-[#0A0A0A] px-1 py-0.5 rounded">Name | Class | DOB (YYYY-MM-DD) | Tags</code> or <code className="text-[#F27D26] bg-[#0A0A0A] px-1 py-0.5 rounded">Name | Class | Tags</code> or simply one name per line.
            </p>

            <textarea 
              rows={8}
              value={bulkText}
              onChange={e => setBulkText(e.target.value)}
              placeholder={`Rahim Uddin | Seven / 2026 | 2012-05-14 | Red House, U-14\nKarim Hossain | Seven / 2026 | 2012-08-20 | Green House, U-14\nTanvir Ahmed | Eight / 2026 | 2011-03-10 | Blue House\nSadman Sakib | Seven / 2026 | 2012-11-05`}
              className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg p-3 text-xs text-white font-mono focus:outline-none focus:border-[#F27D26]"
            />

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setIsBulkTextModalOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleBulkTextImport} disabled={!bulkText.trim()}>
                Import {bulkText.split('\n').filter(l => l.trim()).length} Players
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-[#151619] p-4 rounded-xl border border-[#2A2B2F] space-y-3 no-print">
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          {/* Search Box */}
          <div className="flex-1 w-full relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
            <input 
              type="text" 
              placeholder="Search by player name, class, tag, age, DOB (e.g. Seven / 2026, Red House, 14)..." 
              className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-2 pl-9 pr-4 text-xs focus:outline-none focus:border-[#F27D26] transition-colors"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button 
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E9299] hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Class Filter */}
          {allClasses.length > 0 && (
            <div className="w-full md:w-44">
              <select 
                className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-2 px-3 text-xs focus:outline-none focus:border-[#F27D26] transition-colors"
                value={selectedClassFilter}
                onChange={e => setSelectedClassFilter(e.target.value)}
              >
                <option value="all">All Classes</option>
                {allClasses.map(({ cls, count }) => (
                  <option key={cls} value={cls}>{cls} ({count})</option>
                ))}
              </select>
            </div>
          )}

          {/* Sport Filter */}
          <div className="w-full md:w-36">
            <select 
              className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-2 px-3 text-xs focus:outline-none focus:border-[#F27D26]"
              value={selectedSportFilter}
              onChange={e => setSelectedSportFilter(e.target.value)}
            >
              <option value="all">All Sports</option>
              <option value="Table Tennis">Table Tennis</option>
              <option value="Badminton">Badminton</option>
              <option value="Tennis">Tennis</option>
              <option value="Chess">Chess</option>
              <option value="Carrom">Carrom</option>
              <option value="Other">Other</option>
            </select>
          </div>

          {/* Clear All Database */}
          {players && players.length > 0 && (
            <Button variant="ghost" className="text-red-500 hover:bg-red-500/10 text-xs shrink-0 py-1.5 h-auto" onClick={handleDeleteAll}>
              <Trash2 size={15} />
              CLEAR ALL
            </Button>
          )}
        </div>

        {/* Tag Filter Chips Row */}
        {allUniqueTags.length > 0 && (
          <div className="pt-2 border-t border-[#2A2B2F]/60 flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 text-[10px] font-bold text-[#8E9299] uppercase mr-1">
              <Tags size={13} className="text-[#F27D26]" /> Filter by Tag:
            </div>

            <button
              onClick={() => setSelectedFilterTags([])}
              className={cn(
                "text-[10px] px-2.5 py-1 rounded-md font-bold transition-all",
                selectedFilterTags.length === 0 
                  ? "bg-[#F27D26] text-white shadow-sm" 
                  : "bg-[#0A0A0A] border border-[#2A2B2F] text-[#8E9299] hover:text-white"
              )}
            >
              ALL ({players?.length || 0})
            </button>

            {allUniqueTags.map(({ tag, count }) => {
              const isSelected = selectedFilterTags.includes(tag);
              return (
                <button
                  key={tag}
                  onClick={() => toggleFilterTag(tag)}
                  className={cn(
                    "inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-bold transition-all",
                    isSelected 
                      ? "bg-[#F27D26] text-white shadow-sm ring-1 ring-[#F27D26]" 
                      : "bg-[#0A0A0A] border border-[#2A2B2F] text-white/80 hover:border-[#F27D26]/50 hover:text-[#F27D26]"
                  )}
                >
                  <span>#{tag}</span>
                  <span className={cn(
                    "text-[9px] px-1 rounded-full",
                    isSelected ? "bg-white/20 text-white" : "bg-white/5 text-[#8E9299]"
                  )}>
                    {count}
                  </span>
                </button>
              );
            })}

            {selectedFilterTags.length > 1 && (
              <div className="flex items-center gap-1 ml-auto bg-[#0A0A0A] p-0.5 rounded-lg border border-[#2A2B2F]">
                <button
                  onClick={() => setFilterMatchMode('any')}
                  className={cn(
                    "text-[9px] px-2 py-0.5 rounded font-bold transition-colors",
                    filterMatchMode === 'any' ? "bg-[#F27D26]/20 text-[#F27D26]" : "text-[#8E9299]"
                  )}
                  title="Match players with ANY of selected tags"
                >
                  ANY
                </button>
                <button
                  onClick={() => setFilterMatchMode('all')}
                  className={cn(
                    "text-[9px] px-2 py-0.5 rounded font-bold transition-colors",
                    filterMatchMode === 'all' ? "bg-[#F27D26]/20 text-[#F27D26]" : "text-[#8E9299]"
                  )}
                  title="Match players with ALL of selected tags"
                >
                  ALL
                </button>
              </div>
            )}

            {(selectedFilterTags.length > 0 || selectedClassFilter !== 'all' || selectedSportFilter !== 'all' || search || isDobFilterActive) && (
              <button
                onClick={() => {
                  setSelectedFilterTags([]);
                  setSelectedClassFilter('all');
                  setSelectedSportFilter('all');
                  setSearch('');
                  clearDobFilters();
                }}
                className="text-[10px] text-red-400 hover:text-red-300 underline ml-2"
              >
                Reset All Filters
              </button>
            )}
          </div>
        )}

        {/* DOB & Age Range Filter Section */}
        <div className="pt-2 border-t border-[#2A2B2F]/60 space-y-2">
          {/* Header & Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button 
              type="button"
              onClick={() => setIsDobFilterOpen(!isDobFilterOpen)}
              className="flex items-center gap-1.5 text-[11px] font-bold text-white hover:text-[#F27D26] transition-colors"
            >
              <Cake size={13} className="text-[#F27D26]" />
              <span>DOB & Age Limit Filter (জন্মতারিখ ও বয়স সীমা ফিল্টার)</span>
              <ChevronDown size={13} className={cn("text-[#8E9299] transition-transform", isDobFilterOpen ? "rotate-180" : "")} />
            </button>

            {/* Active Status & Clear Pill */}
            <div className="flex items-center gap-2">
              {isDobFilterActive ? (
                <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                  <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 size={11} />
                    {dobStartDate || dobEndDate 
                      ? `Date: ${dobStartDate || '...'} to ${dobEndDate || '...'}`
                      : dobStartMonth || dobEndMonth
                      ? `Month: ${dobStartMonth || '...'} to ${dobEndMonth || '...'}`
                      : dobStartYear || dobEndYear
                      ? `Year: ${dobStartYear || '...'} to ${dobEndYear || '...'}`
                      : activeAgeCategory
                      ? `Category: ${activeAgeCategory.toUpperCase()}`
                      : `Age: ${ageMin || '0'} - ${ageMax || '∞'} yrs`}
                    {' '}({filteredPlayers?.length || 0} eligible)
                  </span>
                  <button 
                    type="button"
                    onClick={clearDobFilters}
                    className="text-red-400 hover:text-red-300 transition-colors ml-1 p-0.5"
                    title="Clear DOB filter"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <span className="text-[9px] text-[#8E9299]">Filter by exact date, month, year or age bracket</span>
              )}
            </div>
          </div>

          {/* Collapsible Filter Body */}
          {isDobFilterOpen && (
            <div className="bg-[#0D0E11] p-3 rounded-lg border border-[#2A2B2F] space-y-3 mt-1">
              {/* Filter Mode Tabs */}
              <div className="flex flex-wrap gap-1 bg-[#151619] p-1 rounded-lg border border-[#2A2B2F]/80">
                <button
                  type="button"
                  onClick={() => setDobFilterTab('date')}
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-1 rounded transition-colors flex items-center gap-1",
                    dobFilterTab === 'date' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  <Calendar size={11} /> Date Range (দিন-মাস-বছর)
                </button>
                <button
                  type="button"
                  onClick={() => setDobFilterTab('month')}
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-1 rounded transition-colors flex items-center gap-1",
                    dobFilterTab === 'month' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  <Clock size={11} /> Month Range (মাস-বছর)
                </button>
                <button
                  type="button"
                  onClick={() => setDobFilterTab('year')}
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-1 rounded transition-colors flex items-center gap-1",
                    dobFilterTab === 'year' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  <Hash size={11} /> Year Range (সাল থেকে সাল)
                </button>
                <button
                  type="button"
                  onClick={() => setDobFilterTab('age')}
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-1 rounded transition-colors flex items-center gap-1",
                    dobFilterTab === 'age' ? "bg-[#F27D26] text-white" : "text-[#8E9299] hover:text-white"
                  )}
                >
                  <Cake size={11} /> Age / Category (U-10..U-18)
                </button>
              </div>

              {/* Tab 1: Exact Date Range (YYYY-MM-DD) */}
              {dobFilterTab === 'date' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        From Date (শুরুর জন্মতারিখ)
                      </label>
                      <input 
                        type="date"
                        value={dobStartDate}
                        onChange={e => {
                          setDobStartDate(e.target.value);
                          // Clear other modes to avoid conflict
                          setDobStartMonth('');
                          setDobEndMonth('');
                          setDobStartYear('');
                          setDobEndYear('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        To Date (শেষের জন্মতারিখ)
                      </label>
                      <input 
                        type="date"
                        value={dobEndDate}
                        onChange={e => {
                          setDobEndDate(e.target.value);
                          setDobStartMonth('');
                          setDobEndMonth('');
                          setDobStartYear('');
                          setDobEndYear('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(dobStartDate || dobEndDate) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDobStartDate('');
                            setDobEndDate('');
                          }}
                          className="h-8 px-2.5 bg-white/5 hover:bg-white/10 text-white/80 border border-[#2A2B2F] rounded-lg text-[10px] font-bold transition-colors"
                        >
                          Clear Dates
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[9px] text-[#8E9299]">
                    💡 Filters players born between the two exact dates inclusive (e.g. Born on or after <code className="text-[#F27D26]">2012-01-01</code> and on or before <code className="text-[#F27D26]">2014-12-31</code>).
                  </p>
                </div>
              )}

              {/* Tab 2: Month Range (YYYY-MM) */}
              {dobFilterTab === 'month' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        From Month (শুরুর মাস ও বছর)
                      </label>
                      <input 
                        type="month"
                        value={dobStartMonth}
                        onChange={e => {
                          setDobStartMonth(e.target.value);
                          setDobStartDate('');
                          setDobEndDate('');
                          setDobStartYear('');
                          setDobEndYear('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        To Month (শেষের মাস ও বছর)
                      </label>
                      <input 
                        type="month"
                        value={dobEndMonth}
                        onChange={e => {
                          setDobEndMonth(e.target.value);
                          setDobStartDate('');
                          setDobEndDate('');
                          setDobStartYear('');
                          setDobEndYear('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(dobStartMonth || dobEndMonth) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDobStartMonth('');
                            setDobEndMonth('');
                          }}
                          className="h-8 px-2.5 bg-white/5 hover:bg-white/10 text-white/80 border border-[#2A2B2F] rounded-lg text-[10px] font-bold transition-colors"
                        >
                          Clear Months
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[9px] text-[#8E9299]">
                    💡 Filters players whose birth month falls in this span (e.g. from <code className="text-[#F27D26]">2012-01</code> to <code className="text-[#F27D26]">2014-12</code>).
                  </p>
                </div>
              )}

              {/* Tab 3: Year Range (YYYY to YYYY) */}
              {dobFilterTab === 'year' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        From Year (শুরুর জন্ম সাল)
                      </label>
                      <input 
                        type="number"
                        min="1950"
                        max="2035"
                        placeholder="e.g. 2010"
                        value={dobStartYear}
                        onChange={e => {
                          setDobStartYear(e.target.value);
                          setDobStartDate('');
                          setDobEndDate('');
                          setDobStartMonth('');
                          setDobEndMonth('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                        To Year (শেষের জন্ম সাল)
                      </label>
                      <input 
                        type="number"
                        min="1950"
                        max="2035"
                        placeholder="e.g. 2014"
                        value={dobEndYear}
                        onChange={e => {
                          setDobEndYear(e.target.value);
                          setDobStartDate('');
                          setDobEndDate('');
                          setDobStartMonth('');
                          setDobEndMonth('');
                          setActiveAgeCategory('');
                        }}
                        className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(dobStartYear || dobEndYear) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDobStartYear('');
                            setDobEndYear('');
                          }}
                          className="h-8 px-2.5 bg-white/5 hover:bg-white/10 text-white/80 border border-[#2A2B2F] rounded-lg text-[10px] font-bold transition-colors"
                        >
                          Clear Years
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Year suggestions */}
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    <span className="text-[9px] text-[#8E9299]">Quick Single Year:</span>
                    {['2008', '2009', '2010', '2011', '2012', '2013', '2014', '2015', '2016'].map(yr => {
                      const isSelected = dobStartYear === yr && dobEndYear === yr;
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setDobStartYear('');
                              setDobEndYear('');
                            } else {
                              setDobStartYear(yr);
                              setDobEndYear(yr);
                              setDobStartDate('');
                              setDobEndDate('');
                              setDobStartMonth('');
                              setDobEndMonth('');
                              setActiveAgeCategory('');
                            }
                          }}
                          className={cn(
                            "text-[9px] px-2 py-0.5 rounded border transition-colors font-bold",
                            isSelected 
                              ? "bg-[#F27D26] text-white border-[#F27D26]" 
                              : "bg-[#0A0A0A] text-[#8E9299] border-[#2A2B2F] hover:text-white hover:border-[#F27D26]/40"
                          )}
                        >
                          {yr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 4: Age Limit & Competition Categories */}
              {dobFilterTab === 'age' && (
                <div className="space-y-2.5">
                  {/* Category Pills */}
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1.5">
                      Tournament Age Groups (ক্যাটাগরি ভিত্তিক বয়স সীমা)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'u10', label: 'Under 10 (U-10)', desc: 'Age ≤ 10' },
                        { id: 'u12', label: 'Under 12 (U-12)', desc: 'Age ≤ 12' },
                        { id: 'u14', label: 'Under 14 (U-14)', desc: 'Age ≤ 14' },
                        { id: 'u16', label: 'Under 16 (U-16)', desc: 'Age ≤ 16' },
                        { id: 'u18', label: 'Under 18 (U-18)', desc: 'Age ≤ 18' },
                        { id: 'u21', label: 'Under 21 (U-21)', desc: 'Age ≤ 21' },
                        { id: 'senior', label: 'Senior (18+)', desc: 'Age ≥ 18' },
                      ].map(cat => {
                        const isSelected = activeAgeCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setActiveAgeCategory('');
                              } else {
                                setActiveAgeCategory(cat.id);
                                setAgeMin('');
                                setAgeMax('');
                                setDobStartDate('');
                                setDobEndDate('');
                                setDobStartMonth('');
                                setDobEndMonth('');
                                setDobStartYear('');
                                setDobEndYear('');
                              }
                            }}
                            className={cn(
                              "inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-md border transition-all",
                              isSelected
                                ? "bg-[#F27D26] text-white border-[#F27D26] shadow-sm"
                                : "bg-[#0A0A0A] text-white/80 border-[#2A2B2F] hover:border-[#F27D26]/50 hover:text-[#F27D26]"
                            )}
                          >
                            <span>{cat.label}</span>
                            <span className={cn(
                              "text-[8px] px-1 rounded",
                              isSelected ? "bg-white/20 text-white" : "bg-white/5 text-[#8E9299]"
                            )}>
                              {cat.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Min - Max Age inputs */}
                  <div className="pt-2 border-t border-[#2A2B2F]/60">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 items-end">
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                          Min Age (সর্বনিম্ন বয়স)
                        </label>
                        <input 
                          type="number"
                          min="1"
                          max="100"
                          placeholder="e.g. 12"
                          value={ageMin}
                          onChange={e => {
                            setAgeMin(e.target.value);
                            setActiveAgeCategory('');
                            setDobStartDate('');
                            setDobEndDate('');
                            setDobStartMonth('');
                            setDobEndMonth('');
                            setDobStartYear('');
                            setDobEndYear('');
                          }}
                          className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">
                          Max Age (সর্বোচ্চ বয়স)
                        </label>
                        <input 
                          type="number"
                          min="1"
                          max="100"
                          placeholder="e.g. 14"
                          value={ageMax}
                          onChange={e => {
                            setAgeMax(e.target.value);
                            setActiveAgeCategory('');
                            setDobStartDate('');
                            setDobEndDate('');
                            setDobStartMonth('');
                            setDobEndMonth('');
                            setDobStartYear('');
                            setDobEndYear('');
                          }}
                          className="w-full bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(ageMin || ageMax || activeAgeCategory) && (
                          <button
                            type="button"
                            onClick={() => {
                              setAgeMin('');
                              setAgeMax('');
                              setActiveAgeCategory('');
                            }}
                            className="h-8 px-2.5 bg-white/5 hover:bg-white/10 text-white/80 border border-[#2A2B2F] rounded-lg text-[10px] font-bold transition-colors"
                          >
                            Clear Age
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Dynamic Filter Results & Action Bar */}
      <div className="bg-[#121316] border border-[#2A2B2F] rounded-xl p-3 sm:p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 no-print shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#1C1D22] border border-[#2A2B2F] px-3 py-1 rounded-lg">
            <Users size={14} className="text-[#F27D26]" />
            <span className="text-xs font-bold text-white">
              {filteredPlayers?.length || 0}
            </span>
            <span className="text-xs text-[#8E9299]">
              {isAnyFilterActive ? `of ${players?.length || 0} players` : 'players total'}
            </span>
          </div>

          {isAnyFilterActive && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold text-[#F27D26] bg-[#F27D26]/10 border border-[#F27D26]/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                <SlidersHorizontal size={11} /> Filter Applied
              </span>
              {search.trim() && (
                <span className="text-[10px] bg-white/5 border border-[#2A2B2F] text-white px-2 py-0.5 rounded-md flex items-center gap-1">
                  Search: <strong className="text-[#F27D26]">"{search}"</strong>
                </span>
              )}
              {selectedClassFilter !== 'all' && (
                <span className="text-[10px] bg-white/5 border border-[#2A2B2F] text-white px-2 py-0.5 rounded-md flex items-center gap-1">
                  Class: <strong className="text-[#F27D26]">{selectedClassFilter}</strong>
                </span>
              )}
              {selectedSportFilter !== 'all' && (
                <span className="text-[10px] bg-white/5 border border-[#2A2B2F] text-white px-2 py-0.5 rounded-md flex items-center gap-1">
                  Sport: <strong className="text-[#F27D26]">{selectedSportFilter}</strong>
                </span>
              )}
              {selectedFilterTags.length > 0 && (
                <span className="text-[10px] bg-white/5 border border-[#2A2B2F] text-white px-2 py-0.5 rounded-md flex items-center gap-1">
                  Tags: <strong className="text-[#F27D26]">#{selectedFilterTags.join(', #')}</strong>
                </span>
              )}
              {isDobFilterActive && (
                <span className="text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Cake size={11} />
                  {activeAgeCategory ? activeAgeCategory.toUpperCase() : (dobStartDate || dobEndDate ? 'DOB Range' : 'Age Range')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Action Buttons: Copy, Print, Export */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start lg:justify-end">
          {/* Quick Copy Button with Dropdown */}
          <div className="relative inline-flex rounded-lg shadow-sm">
            <button
              onClick={() => handleCopyFilteredList('tsv')}
              className="h-8 px-3 bg-[#F27D26] hover:bg-[#F27D26]/90 text-white rounded-l-lg font-bold text-[11px] flex items-center gap-1.5 transition-all shadow"
              title="Copy table formatted for direct paste into Excel / Google Sheets"
            >
              <Copy size={13} />
              <span>Copy List ({filteredPlayers?.length || 0})</span>
            </button>
            <button
              onClick={() => setIsCopyMenuOpen(!isCopyMenuOpen)}
              className="h-8 px-2 bg-[#d66a1b] hover:bg-[#c25e14] text-white rounded-r-lg border-l border-white/20 flex items-center justify-center transition-colors"
              title="More copy formats (Formatted text, Names, CSV, Markdown)"
            >
              <ChevronDown size={13} className={cn("transition-transform", isCopyMenuOpen ? "rotate-180" : "")} />
            </button>

            {/* Dropdown Menu */}
            {isCopyMenuOpen && (
              <div 
                className="absolute right-0 top-full mt-1.5 w-64 bg-[#1A1B1E] border border-[#2A2B2F] rounded-xl shadow-2xl z-50 p-1.5 text-left animate-in fade-in slide-in-from-top-1"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-2.5 py-1.5 text-[10px] uppercase font-bold text-[#8E9299] border-b border-[#2A2B2F] mb-1 flex items-center justify-between">
                  <span>Copy Formats ({filteredPlayers?.length || 0} players)</span>
                  <button onClick={() => setIsCopyMenuOpen(false)} className="text-[#8E9299] hover:text-white">
                    <X size={12} />
                  </button>
                </div>
                <button
                  onClick={() => handleCopyFilteredList('tsv')}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors group"
                >
                  <FileSpreadsheet size={15} className="text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-bold flex items-center gap-1">Excel / Sheets TSV <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-normal">Recommended</span></div>
                    <div className="text-[10px] text-[#8E9299]">Direct paste into spreadsheets</div>
                  </div>
                </button>
                <button
                  onClick={() => handleCopyFilteredList('text')}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors group"
                >
                  <FileText size={15} className="text-blue-400 shrink-0" />
                  <div>
                    <div className="font-bold">Formatted Text List</div>
                    <div className="text-[10px] text-[#8E9299]">Numbered with IDs, Class, DOB & Tags</div>
                  </div>
                </button>
                <button
                  onClick={() => handleCopyFilteredList('names')}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors group"
                >
                  <Users size={15} className="text-purple-400 shrink-0" />
                  <div>
                    <div className="font-bold">Player Names Only</div>
                    <div className="text-[10px] text-[#8E9299]">Clean line-by-line names list</div>
                  </div>
                </button>
                <button
                  onClick={() => handleCopyFilteredList('csv')}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors group"
                >
                  <Sparkles size={15} className="text-amber-400 shrink-0" />
                  <div>
                    <div className="font-bold">Comma-Separated (CSV)</div>
                    <div className="text-[10px] text-[#8E9299]">Standard CSV file format</div>
                  </div>
                </button>
                <button
                  onClick={() => handleCopyFilteredList('markdown')}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors group"
                >
                  <Hash size={15} className="text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-bold">Markdown Table</div>
                    <div className="text-[10px] text-[#8E9299]">Formatted Markdown with columns</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Print Filtered List Button */}
          <button
            onClick={handlePrint}
            className="h-8 px-3 bg-[#1C1D22] hover:bg-[#2A2B2F] text-white border border-[#2A2B2F] hover:border-[#F27D26]/50 rounded-lg font-bold text-[11px] flex items-center gap-1.5 transition-all shadow-sm"
            title="Print the current filtered player directory"
          >
            <Printer size={13} className="text-[#F27D26]" />
            <span>Print List ({filteredPlayers?.length || 0})</span>
          </button>

          {/* Export Filtered List Button */}
          <button
            onClick={() => handleExportExcel(true)}
            className="h-8 px-3 bg-[#1C1D22] hover:bg-[#2A2B2F] text-white border border-[#2A2B2F] hover:border-emerald-500/50 rounded-lg font-bold text-[11px] flex items-center gap-1.5 transition-all shadow-sm"
            title="Download Excel spreadsheet of this filtered list"
          >
            <FileSpreadsheet size={13} className="text-emerald-400" />
            <span className="hidden sm:inline">Export Excel</span>
          </button>

          {/* Reset Filters button */}
          {isAnyFilterActive && (
            <button
              onClick={() => {
                setSearch('');
                setSelectedClassFilter('all');
                setSelectedSportFilter('all');
                setSelectedFilterTags([]);
                clearDobFilters();
              }}
              className="h-8 px-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-lg text-[10px] font-bold transition-colors flex items-center gap-1"
              title="Reset all active filters"
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Copy Toast Alert */}
      {copiedFeedback && (
        <div className="bg-emerald-600 text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-lg flex items-center justify-between no-print animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <Check size={16} />
            <span>{copiedFeedback}</span>
          </div>
          <button 
            onClick={() => setCopiedFeedback(null)}
            className="text-white/80 hover:text-white p-0.5 rounded transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 no-print">
        {filteredPlayers?.map(p => {
          const playerTags = p.tags && p.tags.length > 0 ? p.tags : (p.group ? [p.group] : []);
          const ageInfo = calculatePlayerAge(p.dob);

          return (
            <Card key={p.id} className="p-4 flex flex-col group hover:border-[#F27D26]/60 transition-all bg-[#151619]">
              {editingId === p.id ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="relative group/photo">
                      <div className="w-14 h-14 rounded-full bg-[#0A0A0A] border-2 border-[#2A2B2F] overflow-hidden flex items-center justify-center shrink-0">
                        {editPhoto ? (
                          <img src={editPhoto} className="w-full h-full object-cover" />
                        ) : (
                          <Users size={28} className="text-[#2A2B2F]" />
                        )}
                      </div>
                      <button 
                        onClick={() => editFileInputRef.current?.click()}
                        className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover/photo:opacity-100 transition-opacity"
                      >
                        <Camera size={14} className="text-white" />
                      </button>
                      {editPhoto && (
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditPhoto(undefined);
                          }}
                          className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover/photo:opacity-100 transition-opacity z-10 hover:bg-red-600 shadow"
                        >
                          <X size={12} />
                        </button>
                      )}
                      <input 
                        ref={editFileInputRef}
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onClick={(e) => (e.currentTarget.value = '')}
                        onChange={(e) => handlePhotoUpload(e, true)} 
                      />
                    </div>
                    <div className="flex-1">
                      <Input label="Name" value={editName} onChange={e => setEditName(e.target.value)} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-mono uppercase text-[#8E9299]">Player ID *</label>
                      </div>
                      <input 
                        type="text"
                        value={editPlayerId} 
                        onChange={e => setEditPlayerId(e.target.value)} 
                        placeholder="e.g. PL-1001"
                        className={cn(
                          "w-full bg-[#0A0A0A] border rounded py-1 px-2 text-xs font-mono text-white focus:outline-none",
                          editPlayerIdCheck.valid 
                            ? "border-[#2A2B2F] focus:border-[#F27D26]" 
                            : "border-red-500 text-red-300"
                        )}
                      />
                      {!editPlayerIdCheck.valid && (
                        <span className="text-[9px] text-red-400 mt-0.5 block">{editPlayerIdCheck.reason}</span>
                      )}
                    </div>
                    <Select 
                      label="Sport" 
                      value={editSport} 
                      onChange={e => setEditSport(e.target.value)} 
                      options={[
                        { label: 'Table Tennis', value: 'Table Tennis' },
                        { label: 'Badminton', value: 'Badminton' },
                        { label: 'Tennis', value: 'Tennis' },
                        { label: 'Chess', value: 'Chess' },
                        { label: 'Carrom', value: 'Carrom' },
                        { label: 'Other', value: 'Other' }
                      ]} 
                    />
                    <Input label="Class" value={editClassName} onChange={e => setEditClassName(e.target.value)} placeholder="e.g. Seven / 2026" />
                    <div>
                      <Input type="date" label="Date of Birth" value={editDob} onChange={e => setEditDob(e.target.value)} />
                      {editDob && calculatePlayerAge(editDob) && (
                        <span className="text-[9px] text-emerald-400 font-bold flex items-center gap-1 mt-0.5">
                          <Cake size={10} /> Age: {calculatePlayerAge(editDob)?.formatted}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Edit Tags Input */}
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-[#8E9299] mb-1">Tags</label>
                    <div className="flex items-center gap-1 mb-1.5">
                      <input
                        type="text"
                        value={editTagInput}
                        onChange={e => setEditTagInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            addTag(editTagInput, true);
                          }
                        }}
                        placeholder="Add tag & press Enter..."
                        className="flex-1 bg-[#0A0A0A] border border-[#2A2B2F] rounded py-1 px-2 text-xs text-white focus:outline-none focus:border-[#F27D26]"
                      />
                      {editTagInput.trim() && (
                        <button
                          type="button"
                          onClick={() => addTag(editTagInput, true)}
                          className="px-2 py-1 bg-[#F27D26] text-white rounded text-xs font-bold"
                        >
                          Add
                        </button>
                      )}
                    </div>
                    {editTags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {editTags.map(t => (
                          <span key={t} className="inline-flex items-center gap-1 text-[9px] bg-[#F27D26]/15 text-[#F27D26] border border-[#F27D26]/30 px-1.5 py-0.5 rounded font-bold">
                            #{t}
                            <button type="button" onClick={() => removeTag(t, true)}><X size={10} /></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Button variant="ghost" className="flex-1 py-1 text-xs" onClick={() => setEditingId(null)}>Cancel</Button>
                    <Button className="flex-1 py-1 text-xs" onClick={handleSaveEdit} disabled={!editName.trim() || !editPlayerIdCheck.valid}>Save Changes</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-12 h-12 rounded-full bg-[#0A0A0A] border border-[#2A2B2F] overflow-hidden flex items-center justify-center shrink-0 mt-0.5">
                      {p.photo ? (
                        <img src={p.photo} className="w-full h-full object-cover" />
                      ) : (
                        <Users size={22} className="text-[#2A2B2F]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      {/* Name, Sync & Age Badge */}
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="font-bold flex items-center gap-1.5 text-sm text-white min-w-0">
                          <span className="truncate">{p.name}</span>
                          {user && (
                            <span className={cn(p.synced ? "text-green-500" : "text-yellow-500")} title={p.synced ? "Synced to Cloud" : "Local only - Sync pending"}>
                              {p.synced ? <Cloud size={11} /> : <CloudOff size={11} />}
                            </span>
                          )}
                        </div>
                        {ageInfo && (
                          <span 
                            className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold shrink-0" 
                            title={`Date of Birth: ${ageInfo.birthDateFormatted} (${p.dob})`}
                          >
                            <Cake size={11} className="text-emerald-400" />
                            {ageInfo.formatted}
                          </span>
                        )}
                      </div>

                      {/* Player ID, Class, Sport, DOB */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="text-[9px] font-mono font-bold text-[#F27D26] bg-[#F27D26]/10 px-1.5 py-0.5 rounded border border-[#F27D26]/20" title="Unique Player ID">
                          ID: {p.playerId || `PL-${1000 + (p.id || 0)}`}
                        </span>
                        <span className="text-[9px] font-mono text-[#8E9299] uppercase tracking-wider bg-[#0A0A0A] px-1.5 py-0.5 rounded border border-[#2A2B2F]">
                          {p.sport || 'Table Tennis'}
                        </span>
                        {p.class && (
                          <span className="text-[9px] bg-white/10 text-white font-medium px-1.5 py-0.5 rounded border border-white/10">
                            Class: {p.class}
                          </span>
                        )}
                        {p.dob && (
                          <span className="text-[9px] text-[#8E9299] flex items-center gap-1 bg-[#0A0A0A] px-1.5 py-0.5 rounded border border-[#2A2B2F]" title={`Date of Birth: ${ageInfo?.birthDateFormatted || p.dob}`}>
                            <Calendar size={10} className="text-[#8E9299]" />
                            {ageInfo?.birthDateFormatted || p.dob}
                          </span>
                        )}
                      </div>

                      {/* Tag Badges */}
                      {playerTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {playerTags.map((t, idx) => (
                            <button
                              key={idx}
                              onClick={() => toggleFilterTag(t)}
                              className="text-[9px] bg-[#F27D26]/10 hover:bg-[#F27D26]/20 text-[#F27D26] border border-[#F27D26]/20 px-1.5 py-0.5 rounded font-bold tracking-tight transition-colors"
                              title={`Filter by tag #${t}`}
                            >
                              #{t}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-1 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <button onClick={() => handleStartEdit(p)} className="p-1.5 text-[#8E9299] hover:text-[#F27D26] hover:bg-[#F27D26]/10 rounded-lg transition-all" title="Edit player">
                      <Edit2 size={15} />
                    </button>
                    <button onClick={() => handleDelete(p.id!)} className="p-1.5 text-[#8E9299] hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all" title="Delete player">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}

        {filteredPlayers?.length === 0 && (
          <div className="col-span-full py-16 text-center border-2 border-dashed border-[#2A2B2F] rounded-2xl bg-[#0A0A0A]">
            <Users size={40} className="mx-auto text-[#2A2B2F] mb-3" />
            <p className="text-sm font-semibold text-white">No players found</p>
            <p className="text-xs text-[#8E9299] mt-1">
              {search || selectedFilterTags.length > 0 || selectedClassFilter !== 'all' || selectedSportFilter !== 'all' 
                ? 'Try adjusting your search criteria or tag filters.' 
                : 'Add players using the form above or import from Excel.'}
            </p>
            {(selectedFilterTags.length > 0 || selectedClassFilter !== 'all' || selectedSportFilter !== 'all' || search) && (
              <Button 
                variant="secondary" 
                className="mt-3 text-xs" 
                onClick={() => {
                  setSelectedFilterTags([]);
                  setSelectedClassFilter('all');
                  setSelectedSportFilter('all');
                  setSearch('');
                }}
              >
                Clear Filters
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Printable Sheet (Shown only during printing) */}
      <div className="hidden print:block text-black p-4 font-sans">
        <div className="text-center mb-4 pb-3 border-b-2 border-black">
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Club Player Directory</h1>
          <div className="text-xs text-gray-700 mt-1.5 flex justify-between items-center px-1 font-medium">
            <span>
              <strong>Total Players Listed:</strong> {filteredPlayers?.length || 0}
              {isAnyFilterActive ? ` (Filtered from ${players?.length || 0} total)` : ''}
            </span>
            <span>
              <strong>Generated:</strong> {new Date().toLocaleDateString()} {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>

          {/* Filter Notice on Print Sheet */}
          {isAnyFilterActive && activeFilterSummary.length > 0 && (
            <div className="mt-2.5 text-left bg-gray-100 p-2 rounded border border-gray-400 text-[11px]">
              <span className="font-bold text-black uppercase mr-1">🔍 Applied Filters:</span>
              <span className="text-gray-900 font-semibold">{activeFilterSummary.join('  •  ')}</span>
            </div>
          )}
        </div>

        <table className="w-full text-xs text-left border-collapse border border-black">
          <thead>
            <tr className="border-b-2 border-black bg-gray-200 text-black">
              <th className="py-2 px-2 w-10 text-center font-bold border-r border-gray-400">#</th>
              <th className="py-2 px-2 font-bold font-mono border-r border-gray-400">Player ID</th>
              <th className="py-2 px-3 font-bold border-r border-gray-400">Player Name</th>
              <th className="py-2 px-2 font-bold border-r border-gray-400">Sport</th>
              <th className="py-2 px-2 font-bold border-r border-gray-400">Class / Year</th>
              <th className="py-2 px-2 font-bold border-r border-gray-400">Date of Birth</th>
              <th className="py-2 px-2 font-bold text-center border-r border-gray-400">Age</th>
              <th className="py-2 px-3 font-bold">Tags</th>
            </tr>
          </thead>
          <tbody>
            {filteredPlayers?.map((p, idx) => {
              const ageInfo = calculatePlayerAge(p.dob);
              const pTags = p.tags && p.tags.length > 0 ? p.tags.join(', ') : (p.group || '-');
              return (
                <tr key={p.id} className={cn("border-b border-gray-300", idx % 2 === 1 ? "bg-gray-50" : "bg-white")}>
                  <td className="py-1.5 px-2 text-center font-mono font-bold border-r border-gray-300">{idx + 1}</td>
                  <td className="py-1.5 px-2 font-mono font-bold border-r border-gray-300">{p.playerId || `PL-${1000 + (p.id || 0)}`}</td>
                  <td className="py-1.5 px-3 font-bold border-r border-gray-300">{p.name}</td>
                  <td className="py-1.5 px-2 border-r border-gray-300">{p.sport || 'Table Tennis'}</td>
                  <td className="py-1.5 px-2 border-r border-gray-300">{p.class || '-'}</td>
                  <td className="py-1.5 px-2 border-r border-gray-300">{ageInfo?.birthDateFormatted || p.dob || '-'}</td>
                  <td className="py-1.5 px-2 text-center font-bold border-r border-gray-300">{ageInfo ? `${ageInfo.age} yrs` : '-'}</td>
                  <td className="py-1.5 px-3">{pTags}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Print Footer */}
        <div className="mt-8 pt-4 border-t border-gray-400 flex justify-between items-end text-[10px] text-gray-600">
          <div>Tournament & Club Management System &bull; Official Roster Report</div>
          <div className="border-t border-gray-700 w-48 text-center pt-1 font-semibold text-gray-900">
            Authorized Signature / Seal
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerTournamentDetail({ 
  playerId, 
  tournament, 
  players, 
  matches, 
  user, 
  syncToCloud, 
  showConfirm, 
  onClose 
}: { 
  playerId: number; 
  tournament: Tournament; 
  players: Player[]; 
  matches: Match[]; 
  user: User | null; 
  syncToCloud: (isManual?: boolean) => void; 
  showConfirm: any; 
  onClose: () => void; 
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const player = players.find(p => p.id === playerId);
  if (!player) return null;

  const playerMatches = matches.filter(m => m.player1Id === playerId || m.player2Id === playerId);
  
  // Calculate stats for this player in this tournament
  const completedMatches = playerMatches.filter(m => m.status === 'completed');
  const wins = completedMatches.filter(m => m.winnerId === playerId).length;
  const losses = completedMatches.filter(m => m.winnerId !== null && m.winnerId !== playerId).length;
  const draws = completedMatches.filter(m => m.winnerId === null).length;
  const pointsFor = completedMatches.reduce((acc, m) => acc + (m.player1Id === playerId ? m.score1 : m.score2), 0);
  const pointsAgainst = completedMatches.reduce((acc, m) => acc + (m.player1Id === playerId ? m.score2 : m.score1), 0);

  const filteredMatches = playerMatches.filter(m => {
    const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
    if (!matchesStatus) return false;

    if (resultFilter === 'all') return true;
    if (m.status !== 'completed') return false;

    if (resultFilter === 'win') return m.winnerId === playerId;
    if (resultFilter === 'loss') return m.winnerId !== null && m.winnerId !== playerId;
    if (resultFilter === 'draw') return m.winnerId === null;
    return true;
  });

  // Best matches (highest score for this player or highest total score)
  const bestMatches = [...completedMatches].sort((a, b) => {
    const scoreA = a.player1Id === playerId ? a.score1 : a.score2;
    const scoreB = b.player1Id === playerId ? b.score1 : b.score2;
    return scoreB - scoreA;
  }).slice(0, 3);

  const handlePrint = () => {
    window.print();
  };

  return (
    <motion.div 
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      className="space-y-6 print-area"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-4">
          <button onClick={onClose} className="p-2 hover:bg-[#2A2B2F] rounded-full transition-colors">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h2 className="text-2xl font-bold">{player.name}</h2>
            <p className="text-[#8E9299] text-sm">{tournament.name} • Tournament Insights</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => window.open(window.location.href, '_blank')}
            className="h-10 px-4 rounded-lg bg-[#2A2B2F] text-white hover:bg-[#3A3B3F] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 border border-[#3A3B3F] transition-all"
          >
            <ExternalLink size={14} /> NEW TAB
          </button>
          <Button variant="secondary" onClick={handlePrint} className="gap-2">
            <Printer size={16} /> PRINT PROFILE
          </Button>
        </div>
      </div>

      <div className="hidden print:block mb-6">
        <h2 className="text-2xl font-bold">{player.name}</h2>
        <p className="text-sm text-gray-600">{tournament.name} • Tournament Insights</p>
      </div>

      <div className="flex flex-wrap gap-2 no-print">
          <div className="flex bg-[#151619] border border-[#2A2B2F] rounded-md p-1">
            {(['all', 'pending', 'completed'] as const).map(status => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  "px-3 py-1 text-[10px] font-bold uppercase tracking-widest rounded transition-all",
                  statusFilter === status 
                    ? "bg-[#F27D26] text-white" 
                    : "text-[#8E9299] hover:text-white"
                )}
              >
                {status}
              </button>
            ))}
          </div>

          {statusFilter !== 'pending' && (
            <div className="flex bg-[#151619] border border-[#2A2B2F] rounded-md p-1">
              {(['all', 'win', 'loss', 'draw'] as const).map(result => (
                <button
                  key={result}
                  onClick={() => setResultFilter(result)}
                  className={cn(
                    "px-3 py-1 text-[10px] font-bold uppercase tracking-widest rounded transition-all",
                    resultFilter === result 
                      ? "bg-[#F27D26] text-white" 
                      : "text-[#8E9299] hover:text-white"
                  )}
                >
                  {result}
                </button>
              ))}
            </div>
          )}
        </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 bg-[#1A1B1E] border-[#2A2B2F]">
          <div className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest mb-1">Win Rate</div>
          <div className="text-2xl font-bold text-[#F27D26]">
            {completedMatches.length > 0 ? Math.round((wins / completedMatches.length) * 100) : 0}%
          </div>
        </Card>
        <Card className="p-4 bg-[#1A1B1E] border-[#2A2B2F]">
          <div className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest mb-1">Record (W-L-D)</div>
          <div className="text-2xl font-bold">{wins}-{losses}-{draws}</div>
        </Card>
        <Card className="p-4 bg-[#1A1B1E] border-[#2A2B2F]">
          <div className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest mb-1">Points Diff</div>
          <div className="text-2xl font-bold">{pointsFor - pointsAgainst > 0 ? `+${pointsFor - pointsAgainst}` : pointsFor - pointsAgainst}</div>
        </Card>
        <Card className="p-4 bg-[#1A1B1E] border-[#2A2B2F]">
          <div className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest mb-1">Total Matches</div>
          <div className="text-2xl font-bold">{playerMatches.length}</div>
        </Card>
      </div>

      {bestMatches.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Star size={18} className="text-yellow-500" />
            Best Performances
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {bestMatches.map(m => (
              <div key={m.id} className="bg-[#1A1B1E] border border-[#2A2B2F] rounded-lg p-3 flex flex-col justify-between">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[10px] font-mono text-[#8E9299] uppercase tracking-widest">Round {m.round}</span>
                  <span className={cn(
                    "text-[10px] font-bold px-1.5 py-0.5 rounded",
                    m.winnerId === playerId ? "bg-green-500/10 text-green-500" : 
                    m.winnerId === null ? "bg-yellow-500/10 text-yellow-500" : "bg-red-500/10 text-red-500"
                  )}>
                    {m.winnerId === playerId ? 'WIN' : m.winnerId === null ? 'DRAW' : 'LOSS'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 text-center">
                    <div className="text-xs font-bold truncate">{players.find(p => p.id === m.player1Id)?.name}</div>
                    <div className="text-xl font-bold">{m.score1}</div>
                  </div>
                  <div className="text-[#8E9299] font-mono text-xs">VS</div>
                  <div className="flex-1 text-center">
                    <div className="text-xs font-bold truncate">{players.find(p => p.id === m.player2Id)?.name}</div>
                    <div className="text-xl font-bold">{m.score2}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <Trophy size={18} className="text-[#F27D26]" />
          Player Matches
        </h3>
        {filteredMatches.length === 0 ? (
          <div className="py-12 text-center text-[#8E9299] border border-dashed border-[#2A2B2F] rounded-lg">
            No {statusFilter !== 'all' ? statusFilter : ''} matches found for this player.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMatches.map(m => (
              <MatchCard 
                key={m.id} 
                match={m} 
                p1Name={players.find(p => p.id === m.player1Id)?.name || 'TBD'} 
                p2Name={players.find(p => p.id === m.player2Id)?.name || 'TBD'} 
                user={user} 
                syncToCloud={syncToCloud} 
                showConfirm={showConfirm}
                isSwapped={m.player2Id === playerId}
                bestOf={tournament.bestOf}
              />
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

function PlayerInsightsView({ user, syncToCloud, showConfirm, isSyncing }: { user: User | null; syncToCloud: (isManual?: boolean) => void; showConfirm: any; isSyncing: boolean }) {
  const tournaments = useLiveQuery(() => tournamentService.getTournaments());
  const allMatches = useLiveQuery(() => db.matches.toArray());
  const allPlayers = useLiveQuery(() => db.players.toArray());
  const clubPlayers = useLiveQuery(() => db.preRegisteredPlayers.toArray());

  const [search, setSearch] = useState('');
  const [sportFilter, setSportFilter] = useState('all');

  const playerStats = (clubPlayers || []).map(cp => {
    // Find all instances of this player in tournaments
    const tournamentInstances = (allPlayers || []).filter(p => p.name.toLowerCase() === cp.name.toLowerCase());
    const playerIds = tournamentInstances.map(p => p.id);
    
    const playerMatches = (allMatches || []).filter(m => 
      m.status === 'completed' && 
      (playerIds.includes(m.player1Id) || playerIds.includes(m.player2Id))
    );

    const wins = playerMatches.filter(m => playerIds.includes(m.winnerId)).length;
    const losses = playerMatches.filter(m => m.winnerId !== null && !playerIds.includes(m.winnerId)).length;
    const pointsFor = playerMatches.reduce((acc, m) => acc + (playerIds.includes(m.player1Id) ? m.score1 : m.score2), 0);
    const pointsAgainst = playerMatches.reduce((acc, m) => acc + (playerIds.includes(m.player1Id) ? m.score2 : m.score1), 0);

    // Calculate win rate per tournament
    const tournamentStats = tournamentInstances.map(ti => {
      const tMatches = playerMatches.filter(m => m.tournamentId === ti.tournamentId);
      const tWins = tMatches.filter(m => m.winnerId === ti.id).length;
      const tName = tournaments?.find(t => t.id === ti.tournamentId)?.name || 'Unknown';
      return { tournamentId: ti.tournamentId, name: tName, wins: tWins, total: tMatches.length };
    });

    return {
      ...cp,
      totalTournaments: tournamentInstances.length,
      totalMatches: playerMatches.length,
      wins,
      losses,
      winRate: playerMatches.length > 0 ? (wins / playerMatches.length) * 100 : 0,
      pointsFor,
      pointsAgainst,
      pointsDiff: pointsFor - pointsAgainst,
      tournamentStats
    };
  });

  const filteredStats = playerStats.filter(ps => {
    const matchesSearch = ps.name.toLowerCase().includes(search.toLowerCase()) || 
                         (ps.group || '').toLowerCase().includes(search.toLowerCase());
    const matchesSport = sportFilter === 'all' || ps.sport === sportFilter;
    return matchesSearch && matchesSport;
  }).sort((a, b) => b.winRate - a.winRate || b.totalTournaments - a.totalTournaments);

  const sports = Array.from(new Set((clubPlayers || []).map(p => p.sport).filter(Boolean)));

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 print-area">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-2xl font-bold">Player Insights</h2>
          <p className="text-[#8E9299] text-sm">Aggregated performance data across all tournaments</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={() => window.open(window.location.href, '_blank')}
            className="h-10 px-4 rounded-lg bg-[#2A2B2F] text-white hover:bg-[#3A3B3F] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 border border-[#3A3B3F] transition-all"
          >
            <ExternalLink size={14} /> NEW TAB
          </button>
          <Button variant="secondary" onClick={handlePrint} className="gap-2">
            <Printer size={16} /> PRINT INSIGHTS
          </Button>
        </div>
      </div>
      <div className="flex flex-col md:flex-row gap-4 no-print">
          <div className="relative flex-1 md:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E9299]" />
            <input 
              type="text" 
              placeholder="Search players or groups..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-[#151619] border border-[#2A2B2F] rounded-md pl-10 pr-4 py-2 text-sm focus:outline-none focus:border-[#F27D26]"
            />
          </div>
          <select 
            value={sportFilter}
            onChange={e => setSportFilter(e.target.value)}
            className="bg-[#151619] border border-[#2A2B2F] rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#F27D26]"
          >
            <option value="all">All Sports</option>
            {sports.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {filteredStats.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-[#2A2B2F] rounded-xl">
            <Users size={48} className="mx-auto text-[#2A2B2F] mb-4" />
            <p className="text-[#8E9299]">No player data found. Players must be in the Club Database to see insights.</p>
          </div>
        ) : (
          filteredStats.map(player => (
            <Card key={player.id} className="p-6">
              <div className="flex flex-col lg:flex-row gap-8">
                {/* Basic Info */}
                <div className="lg:w-1/4 space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-[#F27D26]/10 rounded-full flex items-center justify-center text-[#F27D26] font-bold text-xl">
                      {player.name[0].toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-bold text-lg">{player.name}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] bg-[#2A2B2F] text-[#8E9299] px-2 py-0.5 rounded uppercase font-mono tracking-wider">
                          {player.sport || 'General'}
                        </span>
                        {player.group && (
                          <span className="text-[10px] bg-[#F27D26]/10 text-[#F27D26] px-2 py-0.5 rounded uppercase font-mono tracking-wider">
                            {player.group}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#2A2B2F]">
                    <div>
                      <p className="text-[10px] text-[#8E9299] uppercase tracking-widest font-mono">Tournaments</p>
                      <p className="text-xl font-bold">{player.totalTournaments}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#8E9299] uppercase tracking-widest font-mono">Win Rate</p>
                      <p className="text-xl font-bold text-[#F27D26]">{player.winRate.toFixed(1)}%</p>
                    </div>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-6">
                  <div className="bg-[#0A0A0A] p-4 rounded-lg border border-[#2A2B2F]">
                    <p className="text-[9px] text-[#8E9299] uppercase tracking-widest font-mono mb-1">Matches</p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold">{player.totalMatches}</span>
                      <span className="text-[10px] text-[#8E9299]">Total played</span>
                    </div>
                  </div>
                  <div className="bg-[#0A0A0A] p-4 rounded-lg border border-[#2A2B2F]">
                    <p className="text-[9px] text-[#8E9299] uppercase tracking-widest font-mono mb-1">Record</p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-green-500">{player.wins}</span>
                      <span className="text-[#8E9299] text-sm">/</span>
                      <span className="text-2xl font-bold text-red-500">{player.losses}</span>
                    </div>
                  </div>
                  <div className="bg-[#0A0A0A] p-4 rounded-lg border border-[#2A2B2F]">
                    <p className="text-[9px] text-[#8E9299] uppercase tracking-widest font-mono mb-1">Points Diff</p>
                    <div className="flex items-baseline gap-2">
                      <span className={cn("text-2xl font-bold", player.pointsDiff >= 0 ? "text-green-500" : "text-red-500")}>
                        {player.pointsDiff > 0 ? '+' : ''}{player.pointsDiff}
                      </span>
                      <span className="text-[10px] text-[#8E9299]">Overall</span>
                    </div>
                  </div>
                  <div className="bg-[#0A0A0A] p-4 rounded-lg border border-[#2A2B2F]">
                    <p className="text-[9px] text-[#8E9299] uppercase tracking-widest font-mono mb-1">Avg Dominance</p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold">
                        {(player.totalMatches > 0 ? player.pointsDiff / player.totalMatches : 0).toFixed(1)}
                      </span>
                      <span className="text-[10px] text-[#8E9299]">Pts/Match</span>
                    </div>
                  </div>
                </div>

                {/* Tournament History */}
                <div className="lg:w-1/3">
                  <p className="text-[10px] text-[#8E9299] uppercase tracking-widest font-mono mb-3">Tournament History</p>
                  <div className="space-y-2 max-h-[150px] overflow-y-auto custom-scrollbar pr-2">
                    {player.tournamentStats.length > 0 ? (
                      player.tournamentStats.map((ts, idx) => (
                        <div key={idx} className="flex items-center justify-between p-2 bg-[#0A0A0A] rounded border border-[#2A2B2F] text-[11px]">
                          <span className="font-medium truncate mr-4">{ts.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[#8E9299]">{ts.wins}W - {ts.total - ts.wins}L</span>
                            <div className="w-12 h-1 bg-[#2A2B2F] rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-[#F27D26]" 
                                style={{ width: `${ts.total > 0 ? (ts.wins / ts.total) * 100 : 0}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-[#8E9299] italic">No tournament history yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

export function SavedStandingsView({ showConfirm }: { showConfirm: any }) {
  const savedStandings = useLiveQuery(() => db.savedStandings.orderBy('completedAt').reverse().toArray());
  const [search, setSearch] = useState('');
  const [sportFilter, setSportFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // List of active/available tournaments in the system for quick import
  const currentTournaments = useLiveQuery(() => db.tournaments.orderBy('createdAt').reverse().toArray()) || [];
  const [selectedImportTournamentId, setSelectedImportTournamentId] = useState<number | ''>('');

  // Modal State for Manual Create or Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formSport, setFormSport] = useState('Table Tennis');
  const [formType, setFormType] = useState<'single_elimination' | 'round_robin' | 'american_doubles'>('round_robin');
  const [formNotes, setFormNotes] = useState('');
  const [formPlayers, setFormPlayers] = useState<any[]>([]);

  // Add a new player row to form
  const handleAddPlayerRow = () => {
    setFormPlayers(prev => [
      ...prev,
      {
        name: '',
        rank: prev.length + 1,
        score: 0,
        winRate: 0,
        maxStreak: 0,
        pointsDiff: 0,
        group: ''
      }
    ]);
  };

  const handleRemovePlayerRow = (index: number) => {
    const updated = formPlayers.filter((_, idx) => idx !== index).map((p, idx) => ({
      ...p,
      rank: idx + 1
    }));
    setFormPlayers(updated);
  };

  const handlePlayerFieldChange = (index: number, field: string, value: any) => {
    setFormPlayers(prev => prev.map((p, idx) => {
      if (idx === index) {
        return { ...p, [field]: value };
      }
      return p;
    }));
  };

  const handleOpenAdd = () => {
    setIsEditing(false);
    setEditId(null);
    setFormName('');
    setFormSport('Table Tennis');
    setFormType('round_robin');
    setFormNotes('');
    setFormPlayers([
      { name: '', rank: 1, score: 0, winRate: 0, maxStreak: 0, pointsDiff: 0, group: '' }
    ]);
    setSelectedImportTournamentId('');
    setModalOpen(true);
  };

  const handleOpenEdit = (record: SavedStanding) => {
    setIsEditing(true);
    setEditId(record.id!);
    setFormName(record.tournamentName);
    setFormSport(record.sport);
    setFormType(record.type);
    setFormNotes(record.notes || '');
    setFormPlayers(record.standings.map(p => ({ ...p })));
    setModalOpen(true);
  };

  const handleImportFromTournament = async (tId: number) => {
    if (!tId) return;
    try {
      const tournament = await db.tournaments.get(tId);
      if (!tournament) return;
      
      const playersList = await db.players.where('tournamentId').equals(tId).toArray();
      const matchesList = await db.matches.where('tournamentId').equals(tId).toArray();
      
      const preRegs = await db.preRegisteredPlayers.toArray();
      const preRegMap: Record<string, string> = {};
      preRegs.forEach(pr => {
        preRegMap[pr.name.toLowerCase()] = pr.group || '';
      });

      const calculated = playersList.map(p => {
        const playerMatches = matchesList
          .filter(m => m.status === 'completed' && (m.player1Id === p.id || m.player2Id === p.id))
          .sort((a, b) => (a.lastUpdated || 0) - (b.lastUpdated || 0));
        
        const wins = playerMatches.filter(m => m.winnerId === p.id).length;
        const normalLosses = playerMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && !m.isForfeit).length;
        const draws = playerMatches.filter(m => m.status === 'completed' && m.winnerId === null).length;
        const pointsFor = playerMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score1 : m.score2), 0);
        const pointsAgainst = playerMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score2 : m.score1), 0);
        
        let rallyPointsFor = 0;
        let rallyPointsAgainst = 0;
        playerMatches.forEach(m => {
          if (m.sets && m.sets.length > 0) {
            m.sets.forEach(s => {
              if (m.player1Id === p.id) {
                rallyPointsFor += s.s1;
                rallyPointsAgainst += s.s2;
              } else if (m.player2Id === p.id) {
                rallyPointsFor += s.s2;
                rallyPointsAgainst += s.s1;
              }
            });
          } else {
            if (m.player1Id === p.id) {
              rallyPointsFor += m.score1 * 11;
              rallyPointsAgainst += m.score2 * 11;
            } else if (m.player2Id === p.id) {
              rallyPointsFor += m.score2 * 11;
              rallyPointsAgainst += m.score1 * 11;
            }
          }
        });

        let currentStreak = 0;
        let maxStreak = 0;
        playerMatches.forEach(m => {
          if (m.winnerId === p.id) {
            currentStreak++;
            maxStreak = Math.max(maxStreak, currentStreak);
          } else {
            currentStreak = 0;
          }
        });

        const score = (wins * 2) + (normalLosses * 1) + (draws * 1);

        return {
          id: p.id,
          name: p.name,
          wins,
          score,
          winRate: playerMatches.length > 0 ? Math.round((wins / playerMatches.length) * 100) : 0,
          maxStreak,
          pointsDiff: pointsFor - pointsAgainst,
          pointsFor,
          rallyPointsFor,
          rallyPointsAgainst,
          rallyPointsDiff: rallyPointsFor - rallyPointsAgainst,
          forfeitLosses: playerMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && m.isForfeit).length,
          group: preRegMap[p.name.toLowerCase()] || ''
        };
      });

      // Sort with full multi-tier tie breakers
      calculated.sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.score !== a.score) return b.score - a.score;
        if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
        
        // Count how many are tied on wins, score, pointsDiff
        const tiedCount = calculated.filter(p => p.wins === a.wins && p.score === a.score && p.pointsDiff === a.pointsDiff).length;
        
        if (tiedCount === 2) {
          // 1. Head-to-Head tie breaker (only for exactly 2-way ties)
          const directMatches = matchesList.filter(m => 
            m.status === 'completed' && 
            ((m.player1Id === a.id && m.player2Id === b.id) || 
             (m.player1Id === b.id && m.player2Id === a.id))
          );
          let aH2HWins = 0;
          let bH2HWins = 0;
          directMatches.forEach(m => {
            if (m.winnerId === a.id) aH2HWins++;
            else if (m.winnerId === b.id) bH2HWins++;
          });
          if (bH2HWins !== aH2HWins) return bH2HWins - aH2HWins;
        }

        // 2. Rally Points Difference (Ultimate tie breaker)
        if (b.rallyPointsDiff !== a.rallyPointsDiff) return b.rallyPointsDiff - a.rallyPointsDiff;

        // 3. Rally Points For
        if (b.rallyPointsFor !== a.rallyPointsFor) return b.rallyPointsFor - a.rallyPointsFor;

        // 4. Sets For
        if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;

        // 5. Fewer Forfeits
        if (a.forfeitLosses !== b.forfeitLosses) return a.forfeitLosses - b.forfeitLosses;

        // 6. Alphabetical fallback
        return a.name.localeCompare(b.name);
      });

      const withRank = calculated.map((item, idx) => ({
        ...item,
        rank: idx + 1
      }));

      setFormName(tournament.name);
      setFormSport(tournament.sport);
      setFormType(tournament.type);
      setFormNotes(`কারেন্ট ইভেন্ট "${tournament.name}" থেকে সরাসরি standings লোড করা হয়েছে। তারিখ: ${new Date().toLocaleDateString()}`);
      setFormPlayers(withRank);
      
      alert(`"${tournament.name}" এর standings সফলভাবে লোড করা হয়েছে!`);
    } catch (err) {
      console.error("Error importing standings:", err);
      alert("স্ট্যান্ডিংস লোড করতে গিয়ে সমস্যা হয়েছে।");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert("Please enter a tournament name.");
      return;
    }

    if (formPlayers.some(p => !p.name.trim())) {
      alert("Please ensure all players have a name.");
      return;
    }

    const finalStandings = [...formPlayers].sort((a, b) => a.rank - b.rank);

    try {
      if (isEditing && editId) {
        await db.savedStandings.update(editId, {
          tournamentName: formName,
          sport: formSport,
          type: formType,
          notes: formNotes,
          standings: finalStandings,
          lastUpdated: Date.now()
        });
        alert("standing সফলভাবে এডিট করা হয়েছে!");
      } else {
        await db.savedStandings.add({
          tournamentName: formName,
          sport: formSport,
          type: formType,
          completedAt: Date.now(),
          notes: formNotes,
          standings: finalStandings,
          lastUpdated: Date.now()
        });
        alert("standing সফলভাবে যোগ করা হয়েছে!");
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("সংরক্ষণ করতে ব্যর্থ হয়েছে।");
    }
  };

  const handleDelete = (id: number, name: string) => {
    showConfirm(
      'একটি রেকর্ড মুছে ফেলুন',
      `আপনি কি নিশ্চিতভাবেই "${name}" এর স্ট্যান্ডিংস মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।`,
      async () => {
        try {
          await db.savedStandings.delete(id);
        } catch (err) {
          console.error(err);
          alert("মুছে ফেলতে ত্রুটি হয়েছে।");
        }
      },
      'danger'
    );
  };

  // Export JSON backup
  const handleExportBackup = () => {
    if (!savedStandings || savedStandings.length === 0) {
      alert("কোন standings ব্যাকআপ নেওয়ার জন্য নেই।");
      return;
    }
    const blob = new Blob([JSON.stringify(savedStandings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Tournament_Hero_Standings_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    alert("আপনার হিস্ট্রি ব্যাকআপ ফাইলটি ডাউনলোড করা হয়েছে!");
  };

  // Import JSON backup
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const list = JSON.parse(event.target?.result as string);
        if (!Array.isArray(list)) {
          alert("ভুল ফাইল ফরম্যাট। এটি অবশ্যই একটি JSON অ্যারে হতে হবে।");
          return;
        }

        let addedCount = 0;
        for (const item of list) {
          if (item.tournamentName && Array.isArray(item.standings)) {
            delete item.id;
            await db.savedStandings.add({
              ...item,
              completedAt: item.completedAt || Date.now(),
              lastUpdated: Date.now()
            });
            addedCount++;
          }
        }
        alert(`${addedCount} টি রেকর্ড সফলভাবে ইম্পোর্ট করা হয়েছে!`);
      } catch (err) {
        console.error(err);
        alert("ইম্পোর্ট করতে ব্যর্থ হয়েছে। ফাইলটি অনুগ্রহ করে চেক করুন।");
      }
    };
    reader.readAsText(file);
  };

  const filtered = (savedStandings || []).filter(item => {
    const matchesSearch = item.tournamentName.toLowerCase().includes(search.toLowerCase()) || 
                          (item.notes && item.notes.toLowerCase().includes(search.toLowerCase()));
    const matchesSport = sportFilter === 'all' || item.sport === sportFilter;
    return matchesSearch && matchesSport;
  });

  const getSportBadgeColor = (sport: string) => {
    switch (sport) {
      case 'Table Tennis': return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 'Badminton': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'Carrom': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'Chess': return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      default: return 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black uppercase italic tracking-tighter text-white">Saved Standings History</h1>
          <p className="text-[#8E9299] text-xs font-mono uppercase tracking-widest mt-1">persistent archives of your finalized club events</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleExportBackup}
            type="button"
            className="flex items-center gap-2 px-3 h-10 rounded-lg text-xs font-black uppercase tracking-widest border border-dashed border-[#2A2B2F] text-[#8E9299] hover:text-white hover:border-zinc-700 transition-all bg-[#151619]/40"
            title="Download Backup JSON file of all saved standings"
          >
            <Download size={14} /> Export Backup
          </button>
          
          <label className="flex items-center gap-2 px-3 h-10 rounded-lg text-xs font-black uppercase tracking-widest border border-dashed border-[#2A2B2F] text-[#8E9299] hover:text-white hover:border-zinc-700 transition-all bg-[#151619]/40 cursor-pointer">
            <Plus size={14} /> Import Backup
            <input 
              type="file" 
              accept=".json" 
              onChange={handleImportBackup} 
              className="hidden" 
            />
          </label>

          <button
            onClick={handleOpenAdd}
            type="button"
            className="flex items-center gap-2 px-4 h-10 rounded-lg bg-[#F27D26] hover:bg-[#FF8D36] text-white text-xs font-black uppercase tracking-widest shadow-lg shadow-[#F27D26]/15 transition-all"
          >
            <Plus size={14} /> ADD PAST STANDING
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 bg-[#151619]/80 px-4 py-3 rounded-2xl border border-[#2A2B2F]/60 items-center">
        <div className="relative flex-1 w-full">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search saved tournaments..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 bg-[#0A0A0A] border border-[#2A2B2F]/60 rounded-xl text-sm focus:outline-none focus:border-[#F27D26] text-white font-medium placeholder-zinc-500"
          />
        </div>
        
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <Filter size={14} className="text-zinc-500" />
          <select
            value={sportFilter}
            onChange={e => setSportFilter(e.target.value)}
            className="h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F]/60 rounded-xl text-sm text-zinc-300 focus:outline-none focus:border-[#F27D26] font-medium w-full sm:w-44"
          >
            <option value="all">All Sports</option>
            <option value="Table Tennis">Table Tennis</option>
            <option value="Badminton">Badminton</option>
            <option value="Carrom">Carrom</option>
            <option value="Chess">Chess</option>
          </select>
        </div>
      </div>

      {/* Standings List */}
      {filtered.length === 0 ? (
        <div className="py-24 text-center border-2 border-dashed border-[#2A2B2F] rounded-3xl bg-[#151619]/30">
          <div className="w-16 h-16 bg-[#2A2B2F]/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <History size={30} className="text-[#8E9299]/70" />
          </div>
          <h3 className="text-lg font-bold text-white mb-1">No Saved Standings found</h3>
          <p className="text-zinc-500 text-xs max-w-sm mx-auto">
            You can save the rankings of a tournament upon completion using the "SAVE TO HISTORY" button on its podium stage, or enter historical data manually.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(item => {
            const isExpanded = expandedId === item.id;
            return (
              <Card key={item.id} className="border-transparent hover:border-[#F27D26]/20 bg-gradient-to-br from-[#151619] to-[#0D0D0E]/90 overflow-hidden transition-all">
                <div className="p-5 md:p-6 cursor-pointer" onClick={() => setExpandedId(isExpanded ? null : item.id!)}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${getSportBadgeColor(item.sport)}`}>
                          {item.sport}
                        </span>
                        <span className="text-[9px] text-[#8E9299] font-mono uppercase tracking-widest">
                          Completed: {format(item.completedAt, 'MMM dd, yyyy')}
                        </span>
                      </div>
                      
                      <h3 className="font-black text-lg md:text-xl text-white uppercase italic tracking-tighter">
                        {item.tournamentName}
                      </h3>
                      
                      {item.notes && (
                        <p className="text-xs text-zinc-400 line-clamp-2 max-w-2xl font-medium">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    {/* Controls & Quick Info */}
                    <div className="flex items-center gap-3 self-end md:self-center" onClick={e => e.stopPropagation()}>
                      <div className="text-right mr-2 hidden lg:block">
                        <p className="text-[8px] text-zinc-500 uppercase tracking-widest font-mono">Participants</p>
                        <p className="text-sm font-black text-white">{item.standings.length} Players</p>
                      </div>

                      <button
                        onClick={() => handleOpenEdit(item)}
                        className="p-2 bg-[#2A2B2F]/60 border border-[#2A2B2F] text-zinc-300 hover:text-white rounded-lg hover:bg-zinc-700/50 transition-all"
                        title="Edit Standings"
                        type="button"
                      >
                        <Edit2 size={14} />
                      </button>

                      <button
                        onClick={() => handleDelete(item.id!, item.tournamentName)}
                        className="p-2 bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 rounded-lg transition-all"
                        title="Delete Record"
                        type="button"
                      >
                        <Trash2 size={14} />
                      </button>

                      <div className="p-2 text-zinc-500">
                        <ChevronDown size={18} className={cn("transition-transform duration-300", isExpanded && "rotate-180")} />
                      </div>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="border-t border-[#2A2B2F]/50 bg-[#0A0A0B]/80 px-5 py-6 md:p-6 overflow-x-auto"
                  >
                    <table className="w-full text-left border-collapse min-w-[600px]">
                      <thead>
                        <tr className="border-b border-[#2A2B2F] text-[9.5px] uppercase tracking-widest font-mono text-zinc-500">
                          <th className="pb-3 pl-3 w-16">Rank</th>
                          <th className="pb-3">Player Name</th>
                          <th className="pb-3 text-center">Score</th>
                          <th className="pb-3 text-center">Diff</th>
                          <th className="pb-3 text-center">Win Rate</th>
                          <th className="pb-3 text-center">Max STK</th>
                          <th className="pb-3 text-right pr-3">Group</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2A2B2F]/40 text-xs text-zinc-200">
                        {item.standings.map((p, pIdx) => {
                          return (
                            <tr key={pIdx} className="hover:bg-[#151619]/40 group-rows transition-all">
                              <td className="py-3.5 pl-3 font-mono font-bold">
                                {p.rank === 1 ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 bg-yellow-400/15 border border-yellow-500/20 text-yellow-500 rounded-full text-xs font-black">🥇</span>
                                ) : p.rank === 2 ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 bg-slate-300/15 border border-slate-400/20 text-slate-300 rounded-full text-xs font-black">🥈</span>
                                ) : p.rank === 3 ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 bg-amber-600/15 border border-amber-500/20 text-amber-500 rounded-full text-xs font-black">🥉</span>
                                ) : (
                                  <span className="pl-2 font-mono font-black text-zinc-500">#{p.rank}</span>
                                )}
                              </td>
                              <td className="py-3.5 font-black uppercase text-zinc-100 italic tracking-tight text-sm">
                                {p.name}
                              </td>
                              <td className="py-3.5 text-center font-black font-mono text-[#F27D26] text-sm">
                                {p.score}
                              </td>
                              <td className="py-3.5 text-center font-black font-mono text-xs">
                                <span className={cn(
                                  p.pointsDiff > 0 ? "text-green-400" : p.pointsDiff < 0 ? "text-red-400" : "text-zinc-500"
                                )}>
                                  {p.pointsDiff > 0 ? `+${p.pointsDiff}` : p.pointsDiff}
                                </span>
                              </td>
                              <td className="py-3.5 text-center font-bold text-zinc-300">
                                {p.winRate}%
                              </td>
                              <td className="py-3.5 text-center font-bold text-zinc-300">
                                {p.maxStreak} Match
                              </td>
                              <td className="py-3.5 text-right font-mono text-[10px] text-zinc-400 tracking-wider uppercase pr-3 font-medium">
                                {p.group || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </motion.div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Manual Entry or Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-[#151619] border border-[#2A2B2F] rounded-3xl w-full max-w-3xl flex flex-col max-h-[85vh] overflow-hidden shadow-2xl"
          >
            <div className="p-6 border-b border-[#2A2B2F] flex items-center justify-between bg-zinc-950/20">
              <div>
                <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
                  {isEditing ? 'Edit Standings' : 'Add Standings Manually'}
                </h2>
                <p className="text-[10px] uppercase font-mono text-[#8E9299] tracking-widest mt-0.5">
                  Input rankings & performance metrics below
                </p>
              </div>
              <button 
                onClick={() => setModalOpen(false)}
                type="button"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white bg-[#2A2B2F]/40 border border-[#2A2B2F] transition-all"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
              {!isEditing && currentTournaments.length > 0 && (
                <div className="p-4 bg-zinc-950/40 rounded-2xl border border-dashed border-[#2A2B2F] space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                    <h3 className="text-[10px] font-black uppercase tracking-wider text-green-400">কারেন্ট ইভেন্ট থেকে স্ট্যান্ডিংস লোড করুন (Direct Import)</h3>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedImportTournamentId}
                      onChange={e => setSelectedImportTournamentId(e.target.value ? parseInt(e.target.value) : '')}
                      className="flex-1 h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-[#F27D26] font-bold"
                    >
                      <option value="">কারেন্ট ইভেন্ট নির্বাচন করুন...</option>
                      {currentTournaments.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.sport}) — {t.status === 'completed' ? 'Completed' : t.status === 'active' ? 'Active' : 'Draft'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedImportTournamentId) {
                          handleImportFromTournament(Number(selectedImportTournamentId));
                        } else {
                          alert("অনুগ্রহ করে একটি কারেন্ট ইভেন্ট নির্বাচন করুন।");
                        }
                      }}
                      className="h-10 px-4 rounded-xl bg-[#F27D26]/10 hover:bg-[#F27D26]/20 text-[#F27D26] border border-[#F27D26]/20 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Download size={13} /> IMPORT STANDINGS
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Tournament Title</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    placeholder="e.g. Smash Table Tennis Tournament 2026"
                    className="w-full h-11 px-4 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-sm text-white focus:outline-none focus:border-[#F27D26] placeholder-zinc-600 font-bold"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Sport Category</label>
                  <select
                    value={formSport}
                    onChange={e => setFormSport(e.target.value)}
                    className="w-full h-11 px-4 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-sm text-white focus:outline-none focus:border-[#F27D26] font-bold"
                  >
                    <option value="Table Tennis">Table Tennis</option>
                    <option value="Badminton">Badminton</option>
                    <option value="Carrom">Carrom</option>
                    <option value="Chess">Chess</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Format Type</label>
                <select
                  value={formType}
                  onChange={e => setFormType(e.target.value as any)}
                  className="w-full h-11 px-4 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-sm text-white focus:outline-none focus:border-[#F27D26] font-bold"
                >
                  <option value="round_robin">Round Robin (লিগ)</option>
                  <option value="single_elimination">Single Elimination (নকআউট)</option>
                  <option value="american_doubles">American Doubles (আমেরিকান ডাবলস)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Heroic Summary / Notes</label>
                <textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder="Record summary of the event... (e.g. Outstanding comeback from standard qualifiers. Epic rallies highlight. Double elimination final.)"
                  className="w-full h-20 p-4 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-sm text-white focus:outline-none focus:border-[#F27D26] placeholder-zinc-700 resize-none font-medium"
                />
              </div>

              {/* Player Standings List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1 border-b border-[#2A2B2F]">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-white">Player Rankings List</h3>
                  <button
                    type="button"
                    onClick={handleAddPlayerRow}
                    className="flex items-center gap-1.5 px-3 py-1 text-[9.5px] font-black uppercase tracking-wider rounded border border-[#F27D26]/20 text-[#F27D26] hover:bg-[#F27D26]/5 transition-all bg-[#F27D26]/10"
                  >
                    <Plus size={10} /> Add Player Row
                  </button>
                </div>

                <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                  {formPlayers.length === 0 ? (
                    <div className="py-8 text-center bg-[#0A0A0A] rounded-xl border border-dashed border-[#2A2B2F] text-[#8E9299] text-xs font-semibold">
                      Rankings list empty. Click "Add Player Row" to begin.
                    </div>
                  ) : (
                    formPlayers.map((p, idx) => (
                      <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 bg-zinc-950/40 rounded-xl border border-[#2A2B2F] items-center">
                        <div className="md:col-span-1 flex items-center gap-2">
                          <label className="text-[8px] md:hidden font-mono uppercase text-zinc-500">Rank</label>
                          <input
                            type="number"
                            value={p.rank}
                            onChange={e => handlePlayerFieldChange(idx, 'rank', parseInt(e.target.value) || (idx + 1))}
                            className="w-full h-9 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-center text-xs text-white focus:outline-none focus:border-[#F27D26] font-bold"
                            title="Rank Position"
                          />
                        </div>

                        <div className="md:col-span-3 flex flex-col gap-1">
                          <input
                            type="text"
                            value={p.name}
                            onChange={e => handlePlayerFieldChange(idx, 'name', e.target.value)}
                            placeholder="Player Name"
                            className="w-full h-9 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-xs text-white focus:outline-none focus:border-[#F27D26] font-bold"
                            required
                          />
                        </div>

                        <div className="md:col-span-2 flex flex-col gap-1">
                          <input
                            type="text"
                            value={p.group || ''}
                            onChange={e => handlePlayerFieldChange(idx, 'group', e.target.value)}
                            placeholder="Group / Class"
                            className="w-full h-9 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-xs text-white focus:outline-none focus:border-[#F27D26]"
                          />
                        </div>

                        <div className="md:col-span-1.5 flex items-center gap-2">
                          <span className="text-[8px] md:hidden font-mono text-zinc-500 uppercase">SCORE</span>
                          <input
                            type="number"
                            value={p.score}
                            onChange={e => handlePlayerFieldChange(idx, 'score', parseInt(e.target.value) || 0)}
                            className="w-full h-9 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-center text-xs text-white focus:outline-none"
                            placeholder="Score"
                            title="Total Score Points"
                          />
                        </div>

                        <div className="md:col-span-1.5 flex items-center gap-2">
                          <span className="text-[8px] md:hidden font-mono text-zinc-500 uppercase">DIFF</span>
                          <input
                            type="number"
                            value={p.pointsDiff}
                            onChange={e => handlePlayerFieldChange(idx, 'pointsDiff', parseInt(e.target.value) || 0)}
                            className="w-full h-9 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-center text-xs text-white focus:outline-none"
                            placeholder="Diff"
                            title="Points Difference"
                          />
                        </div>

                        <div className="md:col-span-1.5 flex items-center gap-2">
                          <span className="text-[8px] md:hidden font-mono text-zinc-500 uppercase">WR %</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={p.winRate}
                            onChange={e => handlePlayerFieldChange(idx, 'winRate', parseInt(e.target.value) || 0)}
                            className="w-full h-9 bg-[#0A0A0A] border border-[#2A2B2F] rounded-lg text-center text-xs text-white focus:outline-none font-bold"
                            placeholder="Win %"
                            title="Win Rate percent"
                          />
                        </div>

                        <div className="md:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemovePlayerRow(idx)}
                            className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-transparent hover:border-red-500/35 rounded-lg transition-all"
                            title="Remove row"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex gap-4 pt-4 border-t border-[#2A2B2F]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 px-4 py-3 bg-[#2A2B2F] hover:bg-[#3A3B3F] text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-3 bg-[#F27D26] hover:bg-[#FF8D36] text-white rounded-xl font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#F27D26]/12 transition-all"
                >
                  Save Standings Record
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}

export function PhysicalScorecardPrintView() {
  const currentTournaments = useLiveQuery(() => db.tournaments.orderBy('createdAt').reverse().toArray()) || [];
  const registeredPlayers = useLiveQuery(() => db.preRegisteredPlayers.toArray()) || [];

  const [importMode, setImportMode] = useState<'blank' | 'import'>('blank');
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | ''>('');
  const [selectedMatchId, setSelectedMatchId] = useState<number | 'all' | ''>('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [playersMap, setPlayersMap] = useState<Record<number, string>>({});

  // Scorecard state fields
  const [tournamentName, setTournamentName] = useState('');
  const [sport, setSport] = useState('Table Tennis');
  const [templateType, setTemplateType] = useState<'racket' | 'chess' | 'carrom' | 'general'>('racket');
  const [bestOf, setBestOf] = useState<number>(3);
  const [round, setRound] = useState('');
  const [matchCode, setMatchCode] = useState('');
  const [venue, setVenue] = useState('');
  const [date, setDate] = useState('');
  const [referee, setReferee] = useState('');
  const [player1, setPlayer1] = useState('');
  const [player2, setPlayer2] = useState('');
  const [printCopies, setPrintCopies] = useState<'single' | 'double' | 'pocket'>('single');
  const [pocketCardsPerPage, setPocketCardsPerPage] = useState<number>(12);

  // Sync template type when sport changes
  useEffect(() => {
    if (sport === 'Table Tennis' || sport === 'Badminton' || sport === 'Tennis') {
      setTemplateType('racket');
    } else if (sport === 'Chess') {
      setTemplateType('chess');
    } else if (sport === 'Carrom') {
      setTemplateType('carrom');
    } else {
      setTemplateType('general');
    }
  }, [sport]);

  // Load tournament matches and details
  useEffect(() => {
    if (!selectedTournamentId) {
      setMatches([]);
      setPlayersMap({});
      return;
    }
    const loadDetails = async () => {
      try {
        const tournamentObj = await db.tournaments.get(Number(selectedTournamentId));
        if (tournamentObj) {
          setTournamentName(tournamentObj.name);
          setSport(tournamentObj.sport);
          setBestOf(tournamentObj.bestOf || 3);
        }
        const pList = await db.players.where('tournamentId').equals(Number(selectedTournamentId)).toArray();
        const mList = await db.matches.where('tournamentId').equals(Number(selectedTournamentId)).toArray();
        const pMap: Record<number, string> = {};
        pList.forEach(p => {
          if (p.id) pMap[p.id] = p.name;
        });
        setPlayersMap(pMap);
        setMatches(mList || []);
        setSelectedMatchId('');
        setPlayer1('');
        setPlayer2('');
      } catch (err) {
        console.error("Error loading tournament details:", err);
      }
    };
    loadDetails();
  }, [selectedTournamentId]);

  const handleMatchSelect = (mIdStr: string) => {
    if (mIdStr === 'all') {
      setSelectedMatchId('all');
      setPlayer1('ম্যাচ খেলোয়াড় A');
      setPlayer2('ম্যাচ খেলোয়াড় B');
      setRound('ব্যাচ রাউন্ড');
      setMatchCode('ব্যাচ মডিউল');
      return;
    }
    const mId = mIdStr ? Number(mIdStr) : '';
    setSelectedMatchId(mId);
    if (!mId) {
      setPlayer1('');
      setPlayer2('');
      return;
    }
    const match = matches.find(m => m.id === mId);
    if (match) {
      setPlayer1(match.player1Id ? (playersMap[match.player1Id] || 'TBD') : 'TBD');
      setPlayer2(match.player2Id ? (playersMap[match.player2Id] || 'TBD') : 'TBD');
      setRound(`Round ${match.round}`);
      setMatchCode(`M-Order ${match.matchOrder}`);
    }
  };

  const triggerPrint = () => {
    try {
      window.focus();
      window.print();
    } catch (e) {
      console.error(e);
      alert("প্রিন্ট করতে প্লে-গ্রাউন্ড বা ব্রাউজার বাধা দিচ্ছে। অনুগ্রহ করে উপরের 'Open in new tab' বাটনে ক্লিক করে পুরো পেজটি নতুন ট্যাবে খুলুন এবং সেখান থেকে স্বাচ্ছন্দ্যে এপিট-ওপিট প্রিন্ট কম্যান্ড দিন।");
    }
  };

  const getCardData = (i: number) => {
    if (selectedMatchId === 'all' && matches.length > 0) {
      const match = matches[i];
      if (match) {
        return {
          player1: match.player1Id ? (playersMap[match.player1Id] || '') : '',
          player2: match.player2Id ? (playersMap[match.player2Id] || '') : '',
          round: `Round ${match.round}`,
          matchCode: `M-Order ${match.matchOrder}`,
          exists: true,
        };
      } else {
        return {
          player1: '',
          player2: '',
          round: '',
          matchCode: '',
          exists: false,
        };
      }
    }
    return {
      player1: selectedMatchId === 'all' ? '' : player1,
      player2: selectedMatchId === 'all' ? '' : player2,
      round: selectedMatchId === 'all' ? '' : round,
      matchCode: selectedMatchId === 'all' ? '' : matchCode,
      exists: true,
    };
  };

  const renderSinglePocketCard = (i: number, isForPreview: boolean) => {
    const cardData = getCardData(i);
    return (
      <div 
        key={`pocket-card-${i}`} 
        className="bg-white text-black p-2 border border-solid border-neutral-900 rounded flex flex-col justify-between h-full relative box-border overflow-hidden"
        style={{ minHeight: isForPreview ? '175px' : 'auto' }}
      >
        {/* Top Header Row of the Pocket card */}
        <div className="flex justify-between items-center border-b border-solid border-neutral-900 pb-0.5 mb-1 shrink-0">
          <span className="text-[9px] font-black tracking-wider uppercase text-black">{sport || 'SPORT'}</span>
          <span className="text-[7.5px] font-bold text-neutral-800">
            ID: {cardData.matchCode ? cardData.matchCode : '___________'}
          </span>
        </div>

        {/* Match Details Row (Date & Round) */}
        <div className="flex justify-between items-center text-[7.5px] font-bold text-neutral-800 mb-1 gap-2 shrink-0">
          <span className="truncate flex-1 text-left">Date: {date ? date : '___________'}</span>
          <span className="truncate shrink-0 text-right">Rnd: {cardData.round ? cardData.round : '___________'}</span>
        </div>

        {/* Players / Competitors Entry Lines WITH Winner checkboxes */}
        <div className="space-y-1 mb-1.5 shrink-0">
          <div className="flex justify-between items-center text-[9px] font-black text-neutral-950 leading-none">
            <span className="truncate flex-1 flex items-center gap-1">
              <span>P1:</span>
              {cardData.player1 ? (
                <span className="font-bold border-b border-solid border-neutral-300 inline-block px-1 truncate grow leading-tight">{cardData.player1}</span>
              ) : (
                <span className="border-b border-solid border-neutral-400 inline-block grow h-[10px]">&nbsp;</span>
              )}
            </span>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[6px] font-bold text-neutral-400">WIN:</span>
              <div className="w-3.5 h-3.5 border border-solid border-neutral-900 rounded-full shrink-0" />
            </div>
          </div>
          
          <div className="flex justify-between items-center text-[9px] font-black text-neutral-955 leading-none">
            <span className="truncate flex-1 flex items-center gap-1">
              <span>P2:</span>
              {cardData.player2 ? (
                <span className="font-bold border-b border-solid border-neutral-300 inline-block px-1 truncate grow leading-tight">{cardData.player2}</span>
              ) : (
                <span className="border-b border-solid border-neutral-400 inline-block grow h-[10px]">&nbsp;</span>
              )}
            </span>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[6px] font-bold text-neutral-400">WIN:</span>
              <div className="w-3.5 h-3.5 border border-solid border-neutral-900 rounded-full shrink-0" />
            </div>
          </div>
        </div>

        {/* Scoring Table */}
        <div className="border border-solid border-neutral-900 rounded overflow-hidden mb-1 shrink-0">
          <table className="w-full text-center text-[8.5px] border-collapse">
            <thead className="bg-[#f2f2f2] border-b border-solid border-neutral-900 font-extrabold text-[7px] text-neutral-955">
              <tr className="divide-x divide-solid divide-neutral-900">
                <th className="py-0.5 text-left pl-1">SET #</th>
                {Array.from({ length: bestOf }).map((_, idx) => (
                  <th key={idx} className={bestOf > 5 ? "w-5" : "w-7"}>
                    {idx + 1}
                  </th>
                ))}
                <th className="w-7 font-black">TOT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-solid divide-neutral-900 text-neutral-955">
              <tr className="divide-x divide-solid divide-neutral-900">
                <td className="font-extrabold text-[7px] text-left pl-1 bg-[#f9f9f9] select-none">P1</td>
                {Array.from({ length: bestOf }).map((_, idx) => (
                  <td key={idx} className="h-4"></td>
                ))}
                <td className="bg-[#f9f9f9] h-4"></td>
              </tr>
              <tr className="divide-x divide-solid divide-neutral-900">
                <td className="font-extrabold text-[7px] text-left pl-1 bg-[#f9f9f9] select-none">P2</td>
                {Array.from({ length: bestOf }).map((_, idx) => (
                  <td key={idx} className="h-4"></td>
                ))}
                <td className="bg-[#f9f9f9] h-4"></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Signatures Row */}
        <div className="text-[5.5px] font-extrabold text-neutral-700 border-t border-solid border-neutral-400 pt-0.5 flex justify-between tracking-tight leading-none uppercase shrink-0">
          <span>P1 Sign: ______</span>
          <span>P2 Sign: ______</span>
          <span className="text-black font-black">Ump: ______</span>
        </div>

        {/* Card Number & Brand Footer row */}
        <div className="text-[5px] text-neutral-400 font-mono flex justify-between items-center leading-none mt-0.5 pt-0.5 border-t border-dashed border-neutral-200 shrink-0">
          <span>CARD #{i + 1}</span>
          <span className="uppercase text-[4.5px] font-bold tracking-tighter">POCKET TOURNAMENT HERO CARD</span>
        </div>
      </div>
    );
  };

  const renderPocketScorecards = (isForPreview: boolean) => {
    const page1Cards = Array.from({ length: pocketCardsPerPage }, (_, idx) => idx);
    const page2Cards = Array.from({ length: pocketCardsPerPage }, (_, idx) => idx + pocketCardsPerPage);

    // Dynamic grid layout dimensions solver
    const getGridDimensions = (num: number) => {
      if (num <= 1) return { cols: 1, rows: 1 };
      if (num <= 2) return { cols: 1, rows: 2 };
      if (num <= 3) return { cols: 1, rows: 3 };
      if (num <= 4) return { cols: 2, rows: 2 };
      if (num <= 6) return { cols: 2, rows: 3 };
      if (num <= 8) return { cols: 2, rows: 4 };
      if (num <= 9) return { cols: 3, rows: 3 };
      if (num <= 12) return { cols: 3, rows: 4 };
      if (num <= 15) return { cols: 3, rows: 5 };
      if (num <= 16) return { cols: 4, rows: 4 };
      if (num <= 20) return { cols: 4, rows: 5 };
      if (num <= 24) return { cols: 4, rows: 6 };
      
      const cols = Math.ceil(Math.sqrt(num));
      const rows = Math.ceil(num / cols);
      return { cols, rows };
    };

    const { cols, rows } = getGridDimensions(pocketCardsPerPage);

    const renderPocketCardWithCutLines = (i: number, isForPreview: boolean) => {
      const localIdx = i % pocketCardsPerPage;
      const col = localIdx % cols;
      const row = Math.floor(localIdx / cols);

      const hasRightBorder = col < cols - 1;
      const hasBottomBorder = row < rows - 1;

      return (
        <div 
          key={`pocket-wrapper-${i}`} 
          className={cn(
            "relative p-1.5 bg-white flex flex-col justify-between h-full overflow-visible",
            hasRightBorder ? "border-r border-dashed border-neutral-300" : "",
            hasBottomBorder ? "border-b border-dashed border-neutral-300" : ""
          )}
        >
          {/* Centered Scissors Icon on Horizontal cut lines */}
          {hasBottomBorder && (
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 bg-white px-1 py-0.5 z-20 text-[8px] text-neutral-400 font-bold select-none pointer-events-none flex items-center gap-0.5">
              <span>✂</span>
            </div>
          )}

          {/* Centered Scissors Icon on Vertical cut lines */}
          {hasRightBorder && (
            <div className="absolute top-1/2 right-0 -translate-y-1/2 translate-x-1/2 bg-white px-0.5 py-1 z-20 text-[8px] text-neutral-400 font-bold select-none pointer-events-none flex flex-col items-center gap-0.5">
              <span>✂</span>
            </div>
          )}

          {renderSinglePocketCard(i, isForPreview)}
        </div>
      );
    };

    return (
      <div className={cn("w-full mx-auto", isForPreview ? "" : "bg-white text-black")}>
        {/* Page Header for Screen View */}
        {isForPreview && (
          <div className="no-print text-center text-xs font-black text-zinc-400 mb-2">
            PAGE 1 / প্রথম পিঠ (কার্ড ১ - {pocketCardsPerPage})
          </div>
        )}

        {/* PAGE 1: FRONTS */}
        <div 
          className="bg-white text-black p-2 border border-solid border-neutral-900 rounded-lg overflow-hidden" 
          style={{ 
            pageBreakAfter: 'always', 
            height: isForPreview ? 'auto' : '258mm', 
            width: isForPreview ? '100%' : '188mm',
            maxHeight: isForPreview ? 'auto' : '258mm',
            boxSizing: 'border-box',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            gap: 0
          }}
        >
          {page1Cards.map((i) => renderPocketCardWithCutLines(i, isForPreview))}
        </div>

        {/* Divider line shown only in screen preview */}
        {isForPreview && (
          <div className="border-t-4 border-dashed border-[#F27D26] relative my-12 text-center select-none no-print">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#1A1B1E] text-[#F27D26] text-[10px] font-bold px-4 py-1 rounded-full border border-[#F27D26]/20 uppercase tracking-widest">
              PAGE 2 / পেছনের পিঠ (কার্ড {pocketCardsPerPage + 1} - {pocketCardsPerPage * 2})
            </span>
          </div>
        )}

        {/* PAGE 2: BACKS */}
        <div 
          className="bg-white text-black p-2 border border-solid border-neutral-900 rounded-lg overflow-hidden" 
          style={{ 
            height: isForPreview ? 'auto' : '258mm', 
            width: isForPreview ? '100%' : '188mm',
            maxHeight: isForPreview ? 'auto' : '258mm',
            boxSizing: 'border-box',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            gap: 0
          }}
        >
          {page2Cards.map((i) => renderPocketCardWithCutLines(i, isForPreview))}
        </div>
      </div>
    );
  };

  // Render a single scorecard content block
  const renderScorecardGrid = (copyLabel: string) => {
    return (
      <div className="bg-white text-black p-6 sm:p-8 rounded-2xl border border-zinc-200 shadow-xl max-w-[800px] mx-auto font-sans relative flex flex-col min-h-[950px] overflow-hidden">
        {/* Card watermark/Header branding info */}
        <div className="flex justify-between items-start border-b-4 border-solid border-neutral-900 pb-4 mb-4">
          <div>
            <span className="text-[10px] font-black tracking-widest uppercase text-[#F27D26] bg-[#F27D26]/10 px-2 py-0.5 rounded font-mono">
              TOURNAMENT HERO
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900 mt-1">
              OFFICIAL MATCH SCORECARD
            </h1>
            <p className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider mt-0.5">
              Tournament Scorecard Template &bull; {copyLabel}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[9px] font-mono bg-neutral-100 border border-neutral-200 text-neutral-600 px-2 py-1 rounded">
              VERIFIED TEMPLATE
            </div>
            <p className="text-[10px] font-bold text-neutral-800 mt-1 uppercase font-mono tracking-wider">{sport}</p>
          </div>
        </div>

        {/* Metadata Details Grid Table */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-y-2 gap-x-4 p-3 bg-neutral-50 rounded-xl border border-neutral-200 mb-6 text-xs text-neutral-800">
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Tournament Name</span>
            <span className="font-bold truncate text-neutral-900">{tournamentName || '_________________________'}</span>
          </div>
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Sport Discipline</span>
            <span className="font-bold text-neutral-900">{sport}</span>
          </div>
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Date of Play</span>
            <span className="font-bold text-neutral-900">{date || '_________________________'}</span>
          </div>
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Stage / Round</span>
            <span className="font-bold text-neutral-900">{round || '_________________________'}</span>
          </div>
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Match Code / ID</span>
            <span className="font-bold text-neutral-900">{matchCode || '_________________________'}</span>
          </div>
          <div>
            <span className="block text-[8px] font-black uppercase tracking-wider text-neutral-400">Venue / Court No</span>
            <span className="font-bold text-neutral-900">{venue || '_________________________'}</span>
          </div>
        </div>

        {/* Competitor Heading Display Section */}
        <div className="border border-neutral-900 rounded-xl overflow-hidden mb-6">
          <div className="grid grid-cols-11 items-center bg-neutral-900 text-white p-2.5 text-center font-bold text-xs uppercase tracking-wider">
            <span className="col-span-4 text-left pl-2">PLAYER 1 / TEAM A</span>
            <span className="col-span-3 text-[#F27D26]">VS</span>
            <span className="col-span-4 text-right pr-2">PLAYER 2 / TEAM B</span>
          </div>
          <div className="grid grid-cols-11 items-center p-4 text-center divide-x divide-zinc-200">
            <div className="col-span-4 pl-2 text-left">
              <span className="text-base font-black truncate text-neutral-900 block">{player1 || '_________________'}</span>
              <span className="text-[9px] text-neutral-500 font-mono italic block mt-0.5">Player A</span>
            </div>
            <div className="col-span-3 flex flex-col items-center justify-center gap-1.5 px-2">
              <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-xs font-bold font-serif text-neutral-500 border border-neutral-200">
                Toss
              </div>
              <span className="text-[8px] text-zinc-400 uppercase font-bold tracking-tight">Coins Winner Select</span>
            </div>
            <div className="col-span-4 pr-2 text-right">
              <span className="text-base font-black truncate text-neutral-900 block">{player2 || '_________________'}</span>
              <span className="text-[9px] text-neutral-500 font-mono italic block mt-0.5">Player B</span>
            </div>
          </div>
          <div className="grid grid-cols-2 bg-neutral-50 border-t border-neutral-200 divide-x divide-neutral-200 text-[10px] text-neutral-800 font-medium p-2">
            <div className="px-3 flex items-center gap-3">
              <span className="font-bold text-[8px] text-neutral-400 uppercase">Toss Match Advantage:</span>
              <span className="flex items-center gap-1.5"><Square size={10} className="stroke-2 text-neutral-400" /> Serves</span>
              <span className="flex items-center gap-1.5"><Square size={10} className="stroke-2 text-neutral-400" /> Ends / Side</span>
            </div>
            <div className="px-3 flex items-center justify-end gap-3">
              <span className="font-bold text-[8px] text-neutral-400 uppercase">Toss Match Advantage:</span>
              <span className="flex items-center gap-1.5"><Square size={10} className="stroke-2 text-neutral-400" /> Serves</span>
              <span className="flex items-center gap-1.5"><Square size={10} className="stroke-2 text-neutral-400" /> Ends / Side</span>
            </div>
          </div>
        </div>

        {/* Dynamic Sport Template Content */}
        <div className="flex-1">
          {templateType === 'racket' && (
            <div className="space-y-4">
              <div className="relative">
                <span className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1.5 block">SET SCORING SHEET (BEST OF {bestOf})</span>
                <table className="w-full text-center border-collapse text-xs border border-neutral-900 text-neutral-900">
                  <thead className="bg-neutral-100 border-b border-neutral-900">
                    <tr className="divide-x divide-neutral-900 text-[10px] uppercase font-black tracking-wider text-neutral-800">
                      <th className="py-2.5 w-[14%]">SET #</th>
                      <th className="py-2.5 w-[35%]">PLAYER A POINTS SYSTEM</th>
                      <th className="py-2.5 w-[35%]">PLAYER B POINTS SYSTEM</th>
                      <th className="py-2.5 w-[16%]">FINAL SCORE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-900">
                    {Array.from({ length: Math.max(bestOf, 5) }).map((_, idx) => (
                      <tr key={idx} className="divide-x divide-neutral-900 h-14">
                        <td className="font-bold text-neutral-900 text-center text-sm font-mono p-1">
                          SET {idx + 1}
                          <span className="block text-[8px] text-neutral-400 font-sans mt-0.5">
                            {idx + 1 > bestOf ? 'If Deciding' : 'Required'}
                          </span>
                        </td>
                        <td className="p-2 relative">
                          <div className="grid grid-cols-11 gap-1 text-center max-w-[200px] mx-auto">
                            {Array.from({ length: 11 }).map((_, i) => (
                              <div key={i} className="h-6 w-full border border-dashed border-neutral-300 rounded flex items-center justify-center text-[8px] text-zinc-300 select-none">
                                {i + 1}
                              </div>
                            ))}
                          </div>
                          <div className="flex items-center gap-3 mt-1 justify-center text-[9px] text-neutral-500 font-mono uppercase">
                            <span>Timeout Token:</span>
                            <span className="flex items-center gap-1"><Square size={8} /> Taken</span>
                          </div>
                        </td>
                        <td className="p-2 relative">
                          <div className="grid grid-cols-11 gap-1 text-center max-w-[200px] mx-auto">
                            {Array.from({ length: 11 }).map((_, i) => (
                              <div key={i} className="h-6 w-full border border-dashed border-neutral-300 rounded flex items-center justify-center text-[8px] text-zinc-300 select-none">
                                {i + 1}
                              </div>
                            ))}
                          </div>
                          <div className="flex items-center gap-3 mt-1 justify-center text-[9px] text-neutral-500 font-mono uppercase">
                            <span>Timeout Token:</span>
                            <span className="flex items-center gap-1"><Square size={8} /> Taken</span>
                          </div>
                        </td>
                        <td className="p-2 font-mono text-center">
                          <div className="flex items-center justify-center gap-1 text-neutral-300 font-bold">
                            <span className="text-sm font-black border-b border-solid border-neutral-400 pb-0.5 px-2"> &nbsp;&nbsp;&nbsp;&nbsp; </span>
                            <span>-</span>
                            <span className="text-sm font-black border-b border-solid border-neutral-400 pb-0.5 px-2"> &nbsp;&nbsp;&nbsp;&nbsp; </span>
                          </div>
                          <span className="text-[7.5px] uppercase font-sans text-[#F27D26] block mt-1 font-bold">Write Score Here</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {templateType === 'chess' && (
            <div className="space-y-3">
              <span className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1.5 block">CHESS MOVES HISTORY (UP TO 50 MOVES)</span>
              
              <div className="grid grid-cols-2 gap-4 border border-neutral-900 rounded-xl overflow-hidden text-[10px]">
                {/* Column 1: Moves 1 - 25 */}
                <table className="w-full text-center border-collapse divide-y divide-neutral-900 px-1">
                  <thead className="bg-neutral-50">
                    <tr className="divide-x divide-neutral-900 font-bold uppercase text-[8px] text-neutral-500 border-b border-neutral-900">
                      <th className="py-1 w-[15%]">NO.</th>
                      <th className="py-1 w-[42.5%] text-left pl-2">WHITE MOVE</th>
                      <th className="py-1 w-[42.5%] text-left pl-2">BLACK MOVE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {Array.from({ length: 25 }).map((_, idx) => (
                      <tr key={idx} className="divide-x divide-neutral-200 h-6">
                        <td className="font-mono bg-neutral-50 text-neutral-500 font-bold">{idx + 1}</td>
                        <td className="text-left pl-2 text-zinc-300 select-none">_________________</td>
                        <td className="text-left pl-2 text-zinc-300 select-none">_________________</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Column 2: Moves 26 - 50 */}
                <table className="w-full text-center border-collapse divide-y divide-neutral-900 px-1">
                  <thead className="bg-neutral-50 border-b border-neutral-900">
                    <tr className="divide-x divide-neutral-900 font-bold uppercase text-[8px] text-neutral-500">
                      <th className="py-1 w-[15%]">NO.</th>
                      <th className="py-1 w-[42.5%] text-left pl-2">WHITE MOVE</th>
                      <th className="py-1 w-[42.5%] text-left pl-2">BLACK MOVE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {Array.from({ length: 25 }).map((_, idx) => (
                      <tr key={idx} className="divide-x divide-neutral-200 h-6">
                        <td className="font-mono bg-neutral-50 text-neutral-500 font-bold">{idx + 26}</td>
                        <td className="text-left pl-2 text-zinc-300 select-none">_________________</td>
                        <td className="text-left pl-2 text-zinc-300 select-none">_________________</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Chess Result checkboxes */}
              <div className="p-3 bg-neutral-50 border border-neutral-200 mt-4 rounded-xl flex items-center justify-around text-xs font-semibold text-neutral-800">
                <span className="font-black text-[9px] uppercase tracking-wider text-neutral-400">Match Verdict:</span>
                <span className="flex items-center gap-2 cursor-pointer select-none">
                  <Square size={13} className="text-neutral-400" /> White Wins (1-0)
                </span>
                <span className="flex items-center gap-2 cursor-pointer select-none">
                  <Square size={13} className="text-neutral-400" /> Black Wins (0-1)
                </span>
                <span className="flex items-center gap-2 cursor-pointer select-none">
                  <Square size={13} className="text-neutral-400" /> Draw (1/2-1/2)
                </span>
                <span className="flex items-center gap-2 cursor-pointer select-none">
                  <Square size={13} className="text-neutral-400" /> Forfeited
                </span>
              </div>
            </div>
          )}

          {templateType === 'carrom' && (
            <div className="space-y-4">
              <span className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1.5 block">CARROM GAME BOARD SHEETS (MAX 8 BOARDS)</span>
              
              <table className="w-full text-center border-collapse text-xs border border-neutral-900">
                <thead className="bg-neutral-100 text-neutral-800 font-bold uppercase text-[9px]">
                  <tr className="divide-x divide-neutral-900 border-b border-neutral-900 h-9">
                    <th className="w-[12%]">BOARD #</th>
                    <th className="w-[28%]">QUEEN COMPLETED BY (Name / A / B)</th>
                    <th className="w-[15%]">BOARD PTS P1</th>
                    <th className="w-[15%]">BOARD PTS P2</th>
                    <th className="w-[15%]">CUMULATIVE P1</th>
                    <th className="w-[15%]">CUMULATIVE P2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <tr key={idx} className="divide-x divide-neutral-900 h-10">
                      <td className="font-mono bg-neutral-50 text-neutral-700 font-bold">BOARD {idx + 1}</td>
                      <td className="text-zinc-300 select-none">___________________________</td>
                      <td className="text-zinc-300 select-none">_______</td>
                      <td className="text-zinc-300 select-none">_______</td>
                      <td className="text-zinc-300 select-none">_______</td>
                      <td className="text-zinc-300 select-none">_______</td>
                    </tr>
                  ))}
                  <tr className="divide-x divide-neutral-900 bg-neutral-50 h-10 font-black uppercase text-[10px]">
                    <td>TOTAL</td>
                    <td>-</td>
                    <td className="text-zinc-300 select-none">_______</td>
                    <td className="text-zinc-300 select-none">_______</td>
                    <td className="text-zinc-400">FINAL:</td>
                    <td className="text-zinc-400">FINAL:</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {templateType === 'general' && (
            <div className="space-y-4">
              <span className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1.5 block">GENERIC MATCH SETS tracking sheets</span>
              
              <table className="w-full text-center border-collapse text-xs border border-neutral-900">
                <thead className="bg-neutral-100 text-neutral-800 font-bold uppercase text-[9px] h-9">
                  <tr className="divide-x divide-neutral-900 border-b border-neutral-900">
                    <th className="w-[15%]">SET / GAME #</th>
                    <th className="w-[30%]">PLAYER A RECORD</th>
                    <th className="w-[30%]">PLAYER B RECORD</th>
                    <th className="w-[25%]">NOTES / WINNER</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="divide-x divide-neutral-900 h-12">
                      <td className="font-mono bg-neutral-50 text-neutral-700 font-bold">GAME {idx + 1}</td>
                      <td className="text-zinc-300 select-none">_____________________</td>
                      <td className="text-zinc-300 select-none">_____________________</td>
                      <td className="text-zinc-300 select-none">_________________</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* General sport remarks section */}
              <div className="space-y-1 mt-4">
                <span className="text-[8px] font-bold text-neutral-400 uppercase">Field Notes & Highlights:</span>
                <div className="p-3 border border-neutral-200 bg-neutral-50 rounded-lg min-h-[80px]">
                  <p className="text-[10px] text-neutral-400 font-serif italic">Use this space for match violations, penalties, injuries, or comments...</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Referee Rules and Signature block */}
        <div className="border-t border-dashed border-neutral-300 pt-6 mt-6 space-y-5">
          {/* Signatures */}
          <div className="grid grid-cols-3 gap-4 text-center text-[10px] text-neutral-700 font-medium">
            <div className="flex flex-col items-center">
              <div className="w-full border-b border-neutral-300 mb-2 h-8 flex items-end justify-center">
                {player1 && <span className="text-[10px] font-mono italic text-zinc-400 mb-0.5">{player1} (Manual sign)</span>}
              </div>
              <span className="block font-bold text-neutral-900">PLAYER 1 SIGNATURE</span>
              <span className="block text-[8px] text-neutral-400">Team A Captain / Player</span>
            </div>
            <div className="flex flex-col items-center">
              <div className="w-full border-b border-neutral-300 mb-2 h-8 flex items-end justify-center">
                {player2 && <span className="text-[10px] font-mono italic text-zinc-400 mb-0.5">{player2} (Manual sign)</span>}
              </div>
              <span className="block font-bold text-neutral-900">PLAYER 2 SIGNATURE</span>
              <span className="block text-[8px] text-neutral-400">Team B Captain / Player</span>
            </div>
            <div className="flex flex-col items-center">
              <div className="w-full border-b border-neutral-300 mb-2 h-8 flex items-end justify-center">
                {referee && <span className="text-[10px] font-mono italic text-neutral-600 mb-0.5">{referee}</span>}
              </div>
              <span className="block font-bold text-neutral-800 uppercase">REFEREE / UMPIRE SIGN</span>
              <span className="block text-[8px] text-neutral-400">Main Match Official</span>
            </div>
          </div>

          {/* Guidelines info text footer */}
          <div className="bg-neutral-50 p-2.5 rounded-lg border border-neutral-200 text-[9px] text-neutral-500 leading-normal flex gap-2 items-start">
            <span className="text-[#F27D26] font-bold shrink-0">RULES:</span>
            <p>
              Toss choice holds decision-making on service selection or field ends. Any player timeouts must be logged. Return the completed and signed scorecard to the central registration desk immediately upon tournament match conclusion. System update will be managed by tournament admins.
            </p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-8">
      
      {/* Configuration Controller Form: HIDDEN in Print Mode */}
      <div className="no-print bg-[#131417]/80 backdrop-blur-md rounded-2xl border border-[#2A2B2F] overflow-hidden">
        <div className="p-6 border-b border-[#2A2B2F] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-[#F27D26]/10 rounded-lg text-[#F27D26]">
                <Printer size={18} />
              </div>
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider">ফিজিক্যাল ম্যাচ স্কোরকার্ড প্রিন্ট স্টেশন (Physical Match Card Generator)</h3>
                <p className="text-[10px] text-zinc-400 mt-0.5 font-medium">মাঠে আম্পায়ারদের ম্যাচ পরিচালনা এবং ম্যানুয়ালি স্কোর লিখার জন্য প্রিন্ট-ফ্রেন্ডলি টেমপ্লেট ডাউনলোড বা প্রিন্ট করুন।</p>
              </div>
            </div>
          </div>

          {/* Form Quick Action Buttons to print immediately */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-600/12 transition-all cursor-pointer no-underline"
            >
              <ExternalLink size={15} /> Open in New Tab / নতুন ট্যাবে
            </a>
            
            <button
              onClick={triggerPrint}
              className="h-11 px-5 rounded-xl bg-[#F27D26] hover:bg-[#FF8D36] text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-[#F27D26]/12 cursor-pointer transition-all"
            >
              <Printer size={15} /> PRINT SCORECARDS / প্রিন্ট করুন
            </button>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Settings Parameters */}
          <div className="lg:col-span-4 space-y-4">
            
            {/* Template Source Config */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Scorecard Source / মোড</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('blank');
                    setSelectedTournamentId('');
                    setSelectedMatchId('');
                    setTournamentName('');
                    setRound('');
                    setMatchCode('');
                    setVenue('');
                    setDate('');
                    setReferee('');
                    setPlayer1('');
                    setPlayer2('');
                  }}
                  className={cn(
                    "h-10 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all border",
                    importMode === 'blank'
                      ? "bg-[#F27D26]/10 border-[#F27D26] text-[#F27D26]"
                      : "bg-[#0A0A0A] border-[#2A2B2F] text-zinc-400 hover:text-white"
                  )}
                >
                  <Plus size={13} /> খালি টেমপ্লেট
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('import')}
                  className={cn(
                    "h-10 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all border",
                    importMode === 'import'
                      ? "bg-[#F27D26]/10 border-[#F27D26] text-[#F27D26]"
                      : "bg-[#0A0A0A] border-[#2A2B2F] text-zinc-400 hover:text-white"
                  )}
                >
                  <Download size={13} /> চলমান ইভেন্ট
                </button>
              </div>
            </div>

            {/* Dynamic Load parameters for Tournament selection */}
            {importMode === 'import' && (
              <div className="space-y-3 bg-[#0A0A0A] p-4 rounded-xl border border-[#2A2B2F]">
                <div className="space-y-1.5">
                  <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299]">টুর্নামেন্ট সিলেক্ট করুন</label>
                  <select
                    value={selectedTournamentId}
                    onChange={e => setSelectedTournamentId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full h-10 px-3 bg-[#131417] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                  >
                    <option value="">টুর্নামেন্ট নির্বাচন করুন...</option>
                    {currentTournaments.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.sport})</option>
                    ))}
                  </select>
                </div>

                {selectedTournamentId && (
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299]">ইভেন্ট ম্যাচ সিলেক্ট করুন</label>
                    <select
                      value={selectedMatchId}
                      onChange={e => handleMatchSelect(e.target.value)}
                      className="w-full h-10 px-3 bg-[#131417] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    >
                      <option value="">ম্যাচ নির্বাচন করুন (একক)...</option>
                      {matches.length > 0 && (
                        <option value="all">সব ম্যাচ একত্রে (১২টি এপিট-ওপিট ব্যাচ প্রিন্ট)</option>
                      )}
                      {matches.length === 0 ? (
                        <option value="" disabled>কোন ম্যাচ পাওয়া যায়নি</option>
                      ) : (
                        matches.map(m => {
                          const p1 = m.player1Id ? (playersMap[m.player1Id] || 'TBD') : 'TBD';
                          const p2 = m.player2Id ? (playersMap[m.player2Id] || 'TBD') : 'TBD';
                          return (
                            <option key={m.id} value={m.id}>
                              Rnd {m.round} Order {m.matchOrder}: {p1} vs {p2} ({m.status})
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* General Metadata form */}
            <div className="space-y-3 bg-[#1A1B1E]/40 p-4 rounded-xl border border-[#2A2B2F]/60">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Event / Tournament Title</label>
                <input
                  type="text"
                  value={tournamentName}
                  onChange={e => setTournamentName(e.target.value)}
                  className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                  placeholder="e.g. Club Friendly Cup"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Sport Name</label>
                  <select
                    value={sport}
                    onChange={e => setSport(e.target.value)}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    disabled={importMode === 'import' && !!selectedTournamentId}
                  >
                    <option value="Table Tennis">Table Tennis</option>
                    <option value="Badminton">Badminton</option>
                    <option value="Chess">Chess</option>
                    <option value="Carrom">Carrom</option>
                    <option value="Tennis">Tennis</option>
                    <option value="Other">Other (General)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Sets Layout (Best of)</label>
                  <select
                    value={bestOf}
                    onChange={e => setBestOf(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    disabled={templateType === 'chess' || templateType === 'carrom'}
                  >
                    <option value="1">Best of 1 Set</option>
                    <option value="3">Best of 3 Sets</option>
                    <option value="5">Best of 5 Sets</option>
                    <option value="7">Best of 7 Sets</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Stage / Round</label>
                  <input
                    type="text"
                    value={round}
                    onChange={e => setRound(e.target.value)}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    placeholder="e.g. Round 1 / Final"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Match Code / Table</label>
                  <input
                    type="text"
                    value={matchCode}
                    onChange={e => setMatchCode(e.target.value)}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    placeholder="e.g. M-1 or Table 5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Court / Arena No</label>
                  <input
                    type="text"
                    value={venue}
                    onChange={e => setVenue(e.target.value)}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                    placeholder="e.g. Table 1 / Court A"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Date of Play</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Umpire / Referee Name</label>
                <input
                  type="text"
                  value={referee}
                  onChange={e => setReferee(e.target.value)}
                  className="w-full h-10 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none"
                  placeholder="Licensed Chief Referee Name"
                />
              </div>
            </div>

            {/* Competitor Inputs with Quick Name Choice from registered members */}
            <div className="space-y-3 bg-[#1A1B1E]/40 p-4 rounded-xl border border-[#2A2B2F]/60">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#F27D26] block">Competitor Names / প্রতিযোগী</span>
              
              <div className="space-y-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299]">PLAYER A / TEAM 1</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={player1}
                      onChange={e => setPlayer1(e.target.value)}
                      className="flex-1 h-9 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none font-bold"
                      placeholder="Enter Name A"
                    />
                    {registeredPlayers.length > 0 && (
                      <select
                        onChange={e => { if (e.target.value) setPlayer1(e.target.value); }}
                        className="w-24 h-9 px-2 bg-[#131417] border border-[#2A2B2F] rounded-xl text-[10px] text-zinc-400 focus:outline-none"
                        defaultValue=""
                      >
                        <option value="">Club List...</option>
                        {registeredPlayers.map(rp => (
                          <option key={ rp.id } value={ rp.name }>{ rp.name }</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-black uppercase tracking-widest text-[#8E9299]">PLAYER B / TEAM 2</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={player2}
                      onChange={e => setPlayer2(e.target.value)}
                      className="flex-1 h-9 px-3 bg-[#0A0A0A] border border-[#2A2B2F] rounded-xl text-xs text-white focus:outline-none font-bold"
                      placeholder="Enter Name B"
                    />
                    {registeredPlayers.length > 0 && (
                      <select
                        onChange={e => { if (e.target.value) setPlayer2(e.target.value); }}
                        className="w-24 h-9 px-2 bg-[#131417] border border-[#2A2B2F] rounded-xl text-[10px] text-zinc-400 focus:outline-none"
                        defaultValue=""
                      >
                        <option value="">Club List...</option>
                        {registeredPlayers.map(rp => (
                          <option key={ rp.id } value={ rp.name }>{ rp.name }</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Layout Copies option to save paper */}
            <div className="space-y-2 p-4 bg-[#0A0A0A] rounded-xl border border-[#2A2B2F]">
              <label className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Paper Setup / প্রিন্ট কপি</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPrintCopies('single')}
                  className={cn(
                    "h-10 rounded-xl font-bold text-[10px] sm:text-xs flex items-center justify-center text-center px-1 transition-all border leading-tight",
                    printCopies === 'single'
                      ? "bg-[#F27D26]/10 border-[#F27D26] text-[#F27D26]"
                      : "bg-[#131417] border-[#2A2B2F] text-zinc-400"
                  )}
                >
                  ১ পেজে ১টি
                </button>
                <button
                  type="button"
                  onClick={() => setPrintCopies('double')}
                  className={cn(
                    "h-10 rounded-xl font-bold text-[10px] sm:text-xs flex items-center justify-center text-center px-1 transition-all border leading-tight",
                    printCopies === 'double'
                      ? "bg-[#F27D26]/10 border-[#F27D26] text-[#F27D26]"
                      : "bg-[#131417] border-[#2A2B2F] text-zinc-400"
                  )}
                >
                  ১ পেজে ২টি
                </button>
                <button
                  type="button"
                  onClick={() => setPrintCopies('pocket')}
                  className={cn(
                    "h-10 rounded-xl font-bold text-[10px] sm:text-xs flex items-center justify-center text-center px-1 transition-all border leading-tight",
                    printCopies === 'pocket'
                      ? "bg-[#F27D26]/10 border-[#F27D26] text-[#F27D26]"
                      : "bg-[#131417] border-[#2A2B2F] text-zinc-400"
                  )}
                >
                  পকেট কার্ড গ্রিড
                </button>
              </div>

              {printCopies === 'pocket' && (
                <div className="mt-3 p-3 bg-[#131417] rounded-lg border border-[#2A2B2F] space-y-2">
                  <span className="text-[9px] font-black uppercase tracking-widest text-zinc-400 block">
                    ১ পেজে কয়টি কার্ড থাকবে? (Cards per Page)
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={[2, 4, 6, 8, 10, 12].includes(pocketCardsPerPage) ? pocketCardsPerPage.toString() : "custom"}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "custom") {
                          // Default to a custom number like 16 that is not pre-defined
                          setPocketCardsPerPage(16);
                        } else {
                          setPocketCardsPerPage(parseInt(val, 10));
                        }
                      }}
                      className="flex-1 h-9 px-2 bg-black border border-neutral-800 rounded-lg text-xs text-white font-bold focus:outline-none focus:border-[#F27D26] cursor-pointer"
                    >
                      <option value="custom">✍️ কাস্টম সংখ্যা (Custom Number)</option>
                      <option value="2">২ টি কার্ড (2 Cards)</option>
                      <option value="4">৪ টি কার্ড (4 Cards)</option>
                      <option value="6">৬ টি কার্ড (6 Cards)</option>
                      <option value="8">৮ টি কার্ড (8 Cards)</option>
                      <option value="10">১০ টি কার্ড (10 Cards)</option>
                      <option value="12">১২ টি কার্ড (12 Cards)</option>
                    </select>

                    {![2, 4, 6, 8, 10, 12].includes(pocketCardsPerPage) && (
                      <div className="flex items-center gap-1.5 shrink-0 animate-in fade-in zoom-in-95 duration-150">
                        <span className="text-[10px] text-zinc-500 font-bold">সংখ্যা:</span>
                        <input
                          type="number"
                          value={pocketCardsPerPage}
                          min={1}
                          max={60}
                          onChange={e => {
                            const val = parseInt(e.target.value) || 12;
                            setPocketCardsPerPage(Math.max(1, Math.min(60, val)));
                          }}
                          className="w-14 h-9 px-1.5 bg-black border border-[#F27D26] rounded-lg text-center text-xs text-[#F27D26] font-bold focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[8.5px] text-zinc-500 leading-normal pl-0.5">
                    * আপনার পছন্দ অনুযায়ী ১টি পাতায় {pocketCardsPerPage}টি পকেট কার্ড এলাইন হবে। সামনে ও পেছনে যথাক্রমে পেজ ১ ও পেজ ২ প্রিন্ট হবে (মোট {pocketCardsPerPage * 2}টি ফেস)।
                  </p>
                </div>
              )}

              <p className="text-[9px] text-[#8E9299] italic mt-1.5 pl-1 leading-normal">
                {printCopies === 'pocket'
                  ? `১টি পাতায় গ্রিডে ${pocketCardsPerPage}টি পকেট কার্ডের সামনে ও পেছনের প্রিন্ট উপযোগী ২ পৃষ্ঠা (মোট ${pocketCardsPerPage * 2}টি ফেস) কার্ড তৈরি হবে।`
                  : printCopies === 'double'
                  ? '১টি A4 পেজে ২ কপি identical স্কোরকার্ড প্রিন্ট করা হবে, যা অর্ধেক কেটে দুজন আম্পায়ারকে সরবরাহ করা যাবে।'
                  : '১টি বড় স্পষ্ট ম্যাচের সম্পূর্ণ স্কোরকার্ড পেজে প্রিন্ট হবে।'}
              </p>
            </div>

            {/* Helper warning inside IFrame */}
            <div className="p-3.5 bg-[#F27D26]/5 rounded-xl border border-[#F27D26]/15 space-y-2">
              <span className="text-[9px] font-black uppercase tracking-wider text-[#F27D26] block">IFRAME PRINT WARNING</span>
              <p className="text-[10px] text-zinc-300 leading-relaxed">
                যদি আপনার ব্রাউজারে আইফ্রেমের কারণে PRINT উইন্ডো লোড না হয় বা ব্যাকগ্রাউন্ড কালার ঠিকমতো না আসে, তবে উপরের <strong className="text-white">"Open in new tab"</strong> বা নতুন ট্যাবে খোলার বাটনে ক্লিক করে পেজ ওপেন করুন, এবং প্রিন্ট কম্যান্ড দিন।
              </p>
            </div>
          </div>

          {/* Visual Canvas Paper Preview area */}
          <div className="lg:col-span-8 flex flex-col space-y-4">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#8E9299]">Scorecard Print Layout Preview</span>
            
            <div className="flex-1 bg-zinc-900 border border-[#2A2B2F] rounded-2xl p-4 sm:p-6 overflow-y-auto max-h-[1100px] custom-scrollbar">
              
              {/* Outer Wrapper specifically targeted by print-area styling */}
              <div id="print-sheet" className="space-y-8 select-none">
                {printCopies === 'pocket' ? (
                  renderPocketScorecards(true)
                ) : printCopies === 'single' ? (
                  renderScorecardGrid("Official Match Record Sheet")
                ) : (
                  <div className="space-y-8">
                    {/* Copy 1 */}
                    {renderScorecardGrid("Admin Copy (অর্গানাইজার কপি)")}
                    
                    {/* Visual Cut Line separator */}
                    <div className="border-t-2 border-dashed border-red-400 relative my-6 text-center select-none no-print">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-red-500/10 text-red-400 text-[9px] font-bold px-3 py-1 rounded-full border border-red-500/20 uppercase tracking-widest">
                        Cut Here &bull; কেটে বিভক্ত করার লাইন
                      </span>
                    </div>

                    {/* Copy 2 */}
                    {renderScorecardGrid("Umpire Copy (অফিসিয়াল আম্পায়ার কপি)")}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Sheet specifically styled for print only to guarantee proper layout rendering */}
      <div className="hidden print:block print-area bg-white text-black min-h-screen">
        {printCopies === 'pocket' ? (
          renderPocketScorecards(false)
        ) : printCopies === 'single' ? (
          renderScorecardGrid("Official Match Record Sheet")
        ) : (
          <div className="space-y-6">
            {renderScorecardGrid("Admin Copy (অর্গানাইজার কপি)")}
            <div className="w-full border-t border-dashed border-black/40 my-4" />
            {renderScorecardGrid("Umpire Copy (অফিসিয়াল আম্পায়ার কপি)")}
          </div>
        )}
      </div>

    </div>
  );
}
