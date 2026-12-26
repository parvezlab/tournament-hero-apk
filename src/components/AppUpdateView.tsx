import React, { useCallback, useEffect, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import {
  Smartphone,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  Rocket,
  ShieldCheck,
  Copy,
  Check,
  FileCode2,
  ChevronDown,
  LogIn,
  WifiOff,
  Loader2,
  Package,
  UploadCloud,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { APP_NAME, APP_VERSION, isNativeAndroidApp } from '../appConfig';
import { cn } from '../lib/utils';

interface WorkflowRunItem {
  id: number;
  runNumber: number;
  status: string;
  conclusion: string | null;
  createdAt: string;
  updatedAt: string;
  headBranch: string;
  displayTitle: string;
}

interface ApkStatusResponse {
  configured: boolean;
  missing?: string[];
  repo?: string;
  workflow?: string;
  branch?: string;
  isBuilding?: boolean;
  latestRun?: WorkflowRunItem | null;
  recentRuns?: WorkflowRunItem[];
  latestRelease?: {
    tagName: string;
    name: string;
    body: string;
    publishedAt: string;
    hasApk: boolean;
    apkName: string | null;
    apkSize: number;
  } | null;
  latestArtifact?: {
    name: string;
    size: number;
    runNumber: number;
    createdAt: string;
  } | null;
  canDownload?: boolean;
  downloadType?: 'apk' | 'zip' | null;
  canPush?: boolean;
  error?: string;
}

const OFFLINE_CAPACITOR_CONFIG = `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tournamenthero.app',
  appName: 'Tournament Hero',
  webDir: 'dist',
  backgroundColor: '#0A0A0A',
  server: {
    androidScheme: 'https',
  },
};

export default config;`;

const OFFLINE_MAIN_TSX = `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (Capacitor.isNativePlatform()) {
  StatusBar.setBackgroundColor({ color: '#0A0A0A' }).catch(() => {});
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      CapacitorApp.exitApp();
    }
  });
} else {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);`;

const AUTO_RELEASE_WORKFLOW = `name: Build Android APK

on:
  push:
    branches: [main, master]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - name: Checkout code
        uses: actions/checkout@v7

      - name: Setup Node.js
        uses: actions/setup-node@v7
        with:
          node-version: '24'

      - name: Setup Java 21
        uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: '21'

      - name: Install dependencies
        run: |
          npm install --no-audit --no-fund
          npm install --no-audit --no-fund @capacitor/core @capacitor/cli @capacitor/android @capacitor/app @capacitor/status-bar

      - name: Build web app
        run: npm run build

      - name: Create Android project & sync
        run: |
          if [ ! -d "android" ]; then npx cap add android; fi
          npx cap sync android

      - name: Build Debug APK
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug

      - name: Prepare APK
        run: |
          cp android/app/build/outputs/apk/debug/app-debug.apk tournament-hero.apk
          echo "RELEASE_TAG=v1.0.\${{ github.run_number }}" >> $GITHUB_ENV

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v7
        with:
          name: tournament-hero-apk
          path: tournament-hero.apk

      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v3
        with:
          tag_name: \${{ env.RELEASE_TAG }}
          name: Tournament Hero \${{ env.RELEASE_TAG }}
          files: tournament-hero.apk
          generate_release_notes: true`;

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function getRunBadge(run: WorkflowRunItem) {
  if (run.status === 'queued' || run.status === 'waiting') {
    return {
      label: 'Queued',
      className: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
      icon: Clock,
      spin: false,
    };
  }
  if (run.status === 'in_progress') {
    return {
      label: 'Building',
      className: 'bg-[#F27D26]/15 border-[#F27D26]/40 text-[#F27D26]',
      icon: Loader2,
      spin: true,
    };
  }
  if (run.conclusion === 'success') {
    return {
      label: 'Ready',
      className: 'bg-green-500/10 border-green-500/30 text-green-400',
      icon: CheckCircle2,
      spin: false,
    };
  }
  return {
    label: run.conclusion || 'Failed',
    className: 'bg-red-500/10 border-red-500/30 text-red-400',
    icon: XCircle,
    spin: false,
  };
}

interface AppUpdateViewProps {
  user: User | null;
  onLogin: () => void;
}

export const AppUpdateView: React.FC<AppUpdateViewProps> = ({ user, onLogin }) => {
  const isNative = isNativeAndroidApp();

  const [apkStatus, setApkStatus] = useState<ApkStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(!isNative);
  const [isTriggering, setIsTriggering] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSetupFiles, setShowSetupFiles] = useState(false);

  const fetchStatus = useCallback(async (quiet = false) => {
    if (isNative) return;
    if (!quiet) setIsLoading(true);
    try {
      const res = await fetch('/api/apk/status', { cache: 'no-store' });
      const data: ApkStatusResponse = await res.json();
      setApkStatus(data);
    } catch {
      setApkStatus({
        configured: false,
        error: 'সার্ভার স্ট্যাটাস চেক করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
      });
    } finally {
      if (!quiet) setIsLoading(false);
    }
  }, [isNative]);

  useEffect(() => {
    if (!isNative) {
      fetchStatus(false);
    }
  }, [isNative, fetchStatus]);

  // Auto-poll every 8 seconds while a GitHub Actions APK build is in progress
  useEffect(() => {
    if (isNative || !apkStatus?.isBuilding) return;
    const timer = setInterval(() => {
      fetchStatus(true);
    }, 8000);
    return () => clearInterval(timer);
  }, [isNative, apkStatus?.isBuilding, fetchStatus]);

  const handleBuildApk = async () => {
    if (!user) {
      onLogin();
      return;
    }
    setIsTriggering(true);
    setActionMessage(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/apk/build', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({
          type: 'error',
          text: data?.error || 'APK বিল্ড শুরু করা যায়নি।',
        });
        return;
      }
      setActionMessage({
        type: 'success',
        text: 'নতুন APK বিল্ড শুরু হয়েছে! ৫–৭ মিনিটের মধ্যে এখানেই ডাউনলোড বাটন তৈরি হয়ে যাবে (অটো আপডেট হচ্ছে)।',
      });
      setTimeout(() => fetchStatus(true), 2500);
    } catch {
      setActionMessage({
        type: 'error',
        text: 'নেটওয়ার্ক ত্রুটি — বিল্ড শুরু করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setIsTriggering(false);
    }
  };

  const handlePushToGitHub = async () => {
    if (!user) {
      onLogin();
      return;
    }
    if (isPushing) return;
    setIsPushing(true);
    setActionMessage(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/apk/push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({
          type: 'error',
          text: data?.error || 'GitHub-এ কোড পুশ করা যায়নি।',
        });
        return;
      }
      setActionMessage({
        type: 'success',
        text: data?.upToDate
          ? data.message
          : `${data.message} পুশ হওয়ায় নতুন APK বিল্ড অটো শুরু হতে পারে — না হলে Build New APK ক্লিক করুন।`,
      });
      setTimeout(() => fetchStatus(true), 2500);
    } catch {
      setActionMessage({
        type: 'error',
        text: 'নেটওয়ার্ক ত্রুটি — GitHub-এ পুশ করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setIsPushing(false);
    }
  };

  const handleDownloadApk = async (runId?: number) => {
    if (isDownloading) return;
    setIsDownloading(true);
    setActionMessage(null);
    try {
      const params = new URLSearchParams({ t: String(Date.now()) });
      if (runId) params.set('runId', String(runId));
      const res = await fetch(`/api/apk/download?${params.toString()}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (!res.ok) {
        if (contentType.includes('application/json')) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || `Download failed (${res.status}).`);
        }
        throw new Error(`Download failed (${res.status}). Please reload the page and try again.`);
      }

      if (contentType.includes('text/html')) {
        throw new Error('সেশন ভেরিফিকেশন পেজ ফিরে এসেছে। পেজটি একবার রিলোড করে আবার ডাউনলোড ক্লিক করুন।');
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        throw new Error('Empty file received from server.');
      }

      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const defaultName =
        apkStatus?.downloadType === 'apk' ? 'tournament-hero.apk' : 'tournament-hero-apk.zip';
      const fileName = match?.[1]?.trim() || defaultName;

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);

      setActionMessage({
        type: 'success',
        text: `${fileName} ডাউনলোড শুরু হয়েছে!`,
      });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'ফাইল ডাউনলোড করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Clean, minimal view shown inside the Android APK (no build/admin/setup controls)
  if (isNative) {
    return (
      <div className="space-y-6 max-w-2xl mx-auto">
        <div>
          <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.25em] mb-1.5">
            <Smartphone size={14} /> Android App Info
          </div>
          <h1 className="text-2xl font-black tracking-tight uppercase italic text-white">
            App Version
          </h1>
        </div>

        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] flex items-center justify-center shrink-0">
              <Smartphone size={22} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8E9299]">
                {APP_NAME}
              </p>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <h2 className="text-xl font-black font-mono text-white">v{APP_VERSION}</h2>
                <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border border-green-500/30 bg-green-500/10 text-green-400">
                  Offline Ready
                </span>
              </div>
            </div>
          </div>

          <div className="bg-[#0A0A0A]/70 border border-[#2A2B2F] rounded-xl p-4 flex items-start gap-3 text-xs text-[#8E9299] leading-relaxed">
            <ShieldCheck size={18} className="text-green-400 shrink-0 mt-0.5" />
            <p>
              এই অ্যাপটি সম্পূর্ণ অফলাইন-রেডি। ইন্টারনেট ছাড়াই আপনার সব টুর্নামেন্ট, প্লেয়ার ও ম্যাচ
              দ্রুত ও নিরাপদে ব্যবহার করতে পারবেন।
            </p>
          </div>
        </div>
      </div>
    );
  }

  const downloadInfo = apkStatus?.latestRelease?.hasApk
    ? {
        label: apkStatus.latestRelease.tagName || 'Latest Release',
        size: apkStatus.latestRelease.apkSize,
        date: apkStatus.latestRelease.publishedAt,
        ext: '.apk',
      }
    : apkStatus?.latestArtifact
      ? {
          label: `Build #${apkStatus.latestArtifact.runNumber}`,
          size: apkStatus.latestArtifact.size,
          date: apkStatus.latestArtifact.createdAt,
          ext: '.zip',
        }
      : null;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-black uppercase tracking-[0.25em] mb-1.5">
            <Rocket size={14} /> Direct APK Builder
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight uppercase italic text-white">
            App Update & APK
          </h1>
          <p className="text-xs sm:text-sm text-[#8E9299] mt-1">
            GitHub পেজ না খুলেই সরাসরি এখান থেকেই নতুন Android APK বিল্ড ও ডাউনলোড করুন।
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchStatus(false)}
          disabled={isLoading}
          className="px-4 py-2 rounded-xl bg-[#151619] hover:bg-[#2A2B2F] border border-[#2A2B2F] text-xs font-bold text-[#E4E3E0] transition-all flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          Refresh Status
        </button>
      </div>

      {/* Loading State */}
      {isLoading && !apkStatus && (
        <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-10 flex items-center justify-center gap-3 text-sm text-[#8E9299]">
          <Loader2 size={20} className="animate-spin text-[#F27D26]" />
          Checking APK build server...
        </div>
      )}

      {/* Not Configured Card (NO secret input box in UI) */}
      {apkStatus && !apkStatus.configured && (
        <div className="bg-gradient-to-br from-[#1C1714] to-[#151619] border border-[#F27D26]/35 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] flex items-center justify-center shrink-0">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                One-Time Secret Setup Required
              </h2>
              <p className="text-xs text-[#8E9299] mt-1 leading-relaxed">
                সরাসরি এখান থেকেই GitHub-এ নতুন APK বিল্ড ও ডাউনলোড চালু করতে AI Studio-র{' '}
                <strong className="text-white">Settings → Secrets</strong> প্যানেলে শুধু নিচের ২টি
                এনভায়রনমেন্ট ভ্যারিয়েবল যোগ করুন (নিরাপত্তার জন্য টোকেন কখনো অ্যাপের ভেতরে লিখতে হয় না):
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#2A2B2F] space-y-1">
              <p className="font-mono font-black text-[#F27D26]">GITHUB_TOKEN</p>
              <p className="text-[#8E9299] leading-relaxed">
                GitHub Fine-grained token যেখানে আপনার রিপোজিটরিতে{' '}
                <strong className="text-white">Actions: Read & write</strong> এবং{' '}
                <strong className="text-white">Contents: Read</strong> দেওয়া আছে।
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#2A2B2F] space-y-1">
              <p className="font-mono font-black text-[#F27D26]">GITHUB_REPO</p>
              <p className="text-[#8E9299] leading-relaxed">
                আপনার রিপোজিটরির নাম, যেমন:{' '}
                <span className="font-mono text-white">username/tournament-hero-apk</span>
              </p>
            </div>
          </div>

          <p className="text-[11px] text-[#8E9299]">
            ঐচ্ছিক: <span className="font-mono text-white/80">GITHUB_BRANCH</span> (ডিফল্ট{' '}
            <span className="font-mono">main</span>),{' '}
            <span className="font-mono text-white/80">GITHUB_WORKFLOW</span> (ডিফল্ট{' '}
            <span className="font-mono">build-apk.yml</span>),{' '}
            <span className="font-mono text-white/80">APK_ADMIN_EMAIL</span>।
          </p>

          {apkStatus.error && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-center gap-2">
              <WifiOff size={15} className="shrink-0" /> {apkStatus.error}
            </div>
          )}
        </div>
      )}

      {/* Connected Direct Build & Download Control Panel */}
      {apkStatus?.configured && (
        <>
          <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] flex items-center justify-center shrink-0">
                  <Package size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-white">
                      {apkStatus.repo}
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border border-green-500/30 bg-green-500/10 text-green-400">
                      Connected
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8E9299] mt-0.5 font-mono">
                    {apkStatus.workflow} • branch: {apkStatus.branch}
                  </p>
                </div>
              </div>

              {apkStatus.isBuilding && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] text-[10px] font-black uppercase tracking-widest self-start sm:self-auto">
                  <Loader2 size={13} className="animate-spin" /> Building on GitHub...
                </div>
              )}
            </div>

            {apkStatus.error && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-start gap-2.5">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <span>{apkStatus.error}</span>
              </div>
            )}

            {actionMessage && (
              <div
                className={cn(
                  'p-3.5 rounded-xl border text-xs flex items-start gap-2.5',
                  actionMessage.type === 'success'
                    ? 'bg-green-500/10 border-green-500/25 text-green-300'
                    : 'bg-red-500/10 border-red-500/25 text-red-300'
                )}
              >
                {actionMessage.type === 'success' ? (
                  <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                )}
                <span>{actionMessage.text}</span>
              </div>
            )}

            {/* Primary Direct Action Buttons (ZERO GitHub page redirects!) */}
            <div className={cn('grid grid-cols-1 gap-3.5', apkStatus.canPush ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
              {apkStatus.canPush && (
                <button
                  type="button"
                  onClick={handlePushToGitHub}
                  disabled={isPushing || isTriggering || Boolean(apkStatus.isBuilding)}
                  className="p-4 rounded-xl bg-[#1A1B1E] hover:bg-[#2A2B2F] disabled:opacity-50 disabled:cursor-not-allowed border border-[#F27D26]/40 text-white transition-all flex items-center justify-center gap-2.5 font-black text-xs uppercase tracking-wider"
                >
                  {isPushing ? (
                    <Loader2 size={17} className="animate-spin text-[#F27D26]" />
                  ) : (
                    <UploadCloud size={17} className="text-[#F27D26]" />
                  )}
                  {isPushing ? 'Pushing...' : user ? '1. Push to GitHub' : 'Sign In to Push'}
                </button>
              )}

              {user ? (
                <button
                  type="button"
                  onClick={handleBuildApk}
                  disabled={isTriggering || isPushing || Boolean(apkStatus.isBuilding)}
                  className="p-4 rounded-xl bg-[#F27D26] hover:bg-[#d66a1a] disabled:opacity-50 disabled:cursor-not-allowed text-white transition-all shadow-lg shadow-[#F27D26]/20 flex items-center justify-center gap-2.5 font-black text-xs uppercase tracking-wider"
                >
                  {isTriggering || apkStatus.isBuilding ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Rocket size={17} />
                  )}
                  {apkStatus.isBuilding
                    ? 'Building APK...'
                    : isTriggering
                      ? 'Starting Build...'
                      : apkStatus.canPush
                        ? '2. Build New APK'
                        : 'Build New APK'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLogin}
                  className="p-4 rounded-xl bg-[#F27D26] hover:bg-[#d66a1a] text-white transition-all shadow-lg shadow-[#F27D26]/20 flex items-center justify-center gap-2.5 font-black text-xs uppercase tracking-wider"
                >
                  <LogIn size={17} /> Sign In to Build APK
                </button>
              )}

              {apkStatus.canDownload ? (
                <button
                  type="button"
                  onClick={() => handleDownloadApk()}
                  disabled={isDownloading}
                  className="p-4 rounded-xl bg-[#2A2B2F] hover:bg-[#3A3B3F] disabled:opacity-50 disabled:cursor-not-allowed border border-[#3A3B3F] text-white transition-all flex items-center justify-center gap-2.5 font-black text-xs uppercase tracking-wider"
                >
                  {isDownloading ? (
                    <Loader2 size={17} className="animate-spin text-[#F27D26]" />
                  ) : (
                    <Download size={17} className="text-[#F27D26]" />
                  )}
                  {isDownloading
                    ? 'Downloading...'
                    : `${apkStatus.canPush ? '3. ' : ''}Download ${downloadInfo ? `${downloadInfo.label} (${downloadInfo.ext})` : 'Latest APK'}`}
                </button>
              ) : (
                <div className="p-4 rounded-xl bg-[#0A0A0A]/60 border border-[#2A2B2F] text-[#8E9299] flex items-center justify-center gap-2 text-xs font-bold">
                  <Package size={16} /> No APK ready yet
                </div>
              )}
            </div>

            {downloadInfo && (
              <div className="pt-3 border-t border-[#2A2B2F]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8E9299]">
                <span>
                  Ready: <strong className="text-white">{downloadInfo.label}</strong>
                  {downloadInfo.size > 0 && ` • ${formatFileSize(downloadInfo.size)}`}
                </span>
                {downloadInfo.date && (
                  <span className="font-mono text-[11px]">
                    {format(new Date(downloadInfo.date), 'MMM dd, yyyy • hh:mm a')}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Recent Builds List */}
          {apkStatus.recentRuns && apkStatus.recentRuns.length > 0 && (
            <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl p-5 sm:p-6 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Recent APK Builds
              </h3>
              <div className="divide-y divide-[#2A2B2F]/60">
                {apkStatus.recentRuns.map((run) => {
                  const badge = getRunBadge(run);
                  const BadgeIcon = badge.icon;
                  return (
                    <div
                      key={run.id}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          #{run.runNumber} • {run.displayTitle}
                        </p>
                        <p className="text-[11px] text-[#8E9299] font-mono">
                          {run.headBranch} •{' '}
                          {run.createdAt
                            ? formatDistanceToNow(new Date(run.createdAt), { addSuffix: true })
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {run.status === 'completed' && run.conclusion === 'success' && (
                          <button
                            type="button"
                            onClick={() => handleDownloadApk(run.id)}
                            disabled={isDownloading}
                            title={`Download Build #${run.runNumber}`}
                            className="p-1.5 rounded-lg bg-[#2A2B2F] hover:bg-[#F27D26] text-white transition-colors disabled:opacity-40"
                          >
                            <Download size={13} />
                          </button>
                        )}
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider shrink-0',
                            badge.className
                          )}
                        >
                          <BadgeIcon size={12} className={badge.spin ? 'animate-spin' : ''} />
                          {badge.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Collapsible One-Time Offline APK Files (Fixes browser picker & offline black screen) */}
      <div className="bg-[#151619] border border-[#2A2B2F] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSetupFiles((prev) => !prev)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-[#2A2B2F]/20 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0A0A0A] border border-[#2A2B2F] flex items-center justify-center text-[#F27D26] shrink-0">
              <FileCode2 size={16} />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Offline-Ready APK Config Files (Copy Once)
              </h3>
              <p className="text-[11px] text-[#8E9299] mt-0.5">
                ব্রাউজার সিলেক্ট করা ও অফলাইন ব্ল্যাক স্ক্রিন বন্ধ করতে এই ফাইলগুলো GitHub রিপোতে ১ বার রাখুন।
              </p>
            </div>
          </div>
          <ChevronDown
            size={18}
            className={cn(
              'text-[#8E9299] transition-transform shrink-0',
              showSetupFiles && 'rotate-180'
            )}
          />
        </button>

        {showSetupFiles && (
          <div className="px-5 pb-5 pt-1 border-t border-[#2A2B2F]/60 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
              {[
                { key: 'cap', title: 'capacitor.config.ts', sub: 'Offline pure APK', code: OFFLINE_CAPACITOR_CONFIG },
                { key: 'main', title: 'src/main.tsx', sub: 'Back button + Status bar', code: OFFLINE_MAIN_TSX },
                { key: 'yml', title: '.github/workflows/build-apk.yml', sub: 'Auto build & release', code: AUTO_RELEASE_WORKFLOW },
              ].map((file) => (
                <button
                  key={file.key}
                  type="button"
                  onClick={() => copyText(file.key, file.code)}
                  className="flex items-center justify-between gap-2.5 p-3.5 rounded-xl bg-[#0A0A0A] border border-[#2A2B2F] hover:border-[#F27D26]/50 transition-all text-left"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-bold text-white truncate">{file.title}</p>
                    <p className="text-[10px] text-[#8E9299] mt-0.5">{file.sub}</p>
                  </div>
                  {copiedKey === file.key ? (
                    <Check size={16} className="text-green-400 shrink-0" />
                  ) : (
                    <Copy size={16} className="text-[#8E9299] shrink-0" />
                  )}
                </button>
              ))}
            </div>
            {copiedKey && (
              <p className="text-xs text-green-400 font-medium flex items-center gap-1.5">
                <CheckCircle2 size={14} /> কোড কপি হয়েছে! GitHub রিপোজিটরিতে পেস্ট করে Commit করুন।
              </p>
            )}
            <p className="text-[11px] text-[#8E9299] leading-relaxed">
              মনে রাখবেন: ওয়েব অ্যাপে নতুন ফিচার যোগ করার পর একবার AI Studio-র{' '}
              <strong className="text-white">GitHub</strong> বাটন দিয়ে কোড পাঠালে, তারপর এই পেজের{' '}
              <strong className="text-white">Build New APK</strong> ও{' '}
              <strong className="text-white">Download Latest APK</strong> বাটন দিয়ে সরাসরি APK
              তৈরি ও ডাউনলোড করতে পারবেন।
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
