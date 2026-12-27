import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Trophy,
  Plus,
  Users,
  BarChart3,
  History,
  Printer,
  Cloud,
  Smartphone,
  LayoutGrid,
  CornerDownLeft,
  X,
} from 'lucide-react';
import type { Tournament } from '../db';
import { cn } from '../lib/utils';

export type AppNavView =
  | 'list'
  | 'create'
  | 'detail'
  | 'players'
  | 'insights'
  | 'archive'
  | 'scorecard'
  | 'sync'
  | 'updates';

interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  icon: React.FC<{ size?: number; className?: string }>;
  keywords?: string;
  action: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  tournaments: Tournament[];
  onSelectTournament: (id: number) => void;
  onNavigate: (view: AppNavView) => void;
  onTriggerSync?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  tournaments,
  onSelectTournament,
  onNavigate,
  onTriggerSync,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'nav-create',
        title: 'Create New Tournament',
        subtitle: 'Start a Round Robin, Elimination, or American Doubles event',
        group: 'Quick Actions',
        icon: Plus,
        keywords: 'new event add tournament create',
        action: () => onNavigate('create'),
      },
      {
        id: 'nav-list',
        title: 'All Tournaments',
        subtitle: 'View dashboard of active, draft & completed events',
        group: 'Navigation',
        icon: LayoutGrid,
        keywords: 'home dashboard events list',
        action: () => onNavigate('list'),
      },
      {
        id: 'nav-players',
        title: 'Club Players Roster',
        subtitle: 'Manage player IDs, photos, tags & age groups',
        group: 'Navigation',
        icon: Users,
        keywords: 'roster players club members',
        action: () => onNavigate('players'),
      },
      {
        id: 'nav-insights',
        title: 'Club Performance Insights',
        subtitle: 'Cross-tournament player stats & trends',
        group: 'Navigation',
        icon: BarChart3,
        keywords: 'analytics stats insights',
        action: () => onNavigate('insights'),
      },
      {
        id: 'nav-archive',
        title: 'Saved Standings Archive',
        subtitle: 'Browse past tournament standings & history',
        group: 'Navigation',
        icon: History,
        keywords: 'history archive saved standings',
        action: () => onNavigate('archive'),
      },
      {
        id: 'nav-scorecard',
        title: 'Print Physical Scorecards',
        subtitle: 'Offline printable court sheets',
        group: 'Navigation',
        icon: Printer,
        keywords: 'print sheets scorecards pdf',
        action: () => onNavigate('scorecard'),
      },
      {
        id: 'nav-sync',
        title: 'Cloud Sync & Backup',
        subtitle: 'Upload, download, or inspect pending sync queue',
        group: 'System',
        icon: Cloud,
        keywords: 'firebase backup cloud sync',
        action: () => onNavigate('sync'),
      },
      {
        id: 'nav-updates',
        title: 'App Update Center',
        subtitle: 'Check version & offline cache status',
        group: 'System',
        icon: Smartphone,
        keywords: 'pwa update version refresh',
        action: () => onNavigate('updates'),
      },
    ];

    if (onTriggerSync) {
      base.push({
        id: 'act-sync',
        title: 'Sync Changes to Cloud Now',
        subtitle: 'Push local tournament changes immediately',
        group: 'Quick Actions',
        icon: Cloud,
        keywords: 'upload push save sync now',
        action: onTriggerSync,
      });
    }

    tournaments.forEach((t) => {
      if (t.id == null) return;
      base.push({
        id: `t-${t.id}`,
        title: t.name,
        subtitle: `${t.sport} • ${t.type.replace('_', ' ')} • ${t.status.toUpperCase()}`,
        group: 'Tournaments',
        icon: Trophy,
        keywords: `${t.sport} ${t.type} ${t.status}`,
        action: () => onSelectTournament(t.id!),
      });
    });

    const term = query.trim().toLowerCase();
    if (!term) return base.slice(0, 14);
    return base.filter((item) =>
      `${item.title} ${item.subtitle || ''} ${item.group} ${item.keywords || ''}`
        .toLowerCase()
        .includes(term)
    );
  }, [query, tournaments, onNavigate, onSelectTournament, onTriggerSync]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length === 0 ? 0 : (prev - 1 + items.length) % items.length));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, items, activeIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#2A2B2F] bg-[#141519] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#2A2B2F]">
          <Search size={18} className="text-[#F27D26] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tournaments, players, actions..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-[#8E9299] focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#8E9299] hover:text-white hover:bg-[#2A2B2F]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#8E9299]">
              No matching events or actions for &ldquo;{query}&rdquo;
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                    isSelected ? 'bg-[#F27D26]/15 border border-[#F27D26]/40' : 'border border-transparent hover:bg-[#1E1F25]'
                  )}
                >
                  <div
                    className={cn(
                      'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                      isSelected ? 'bg-[#F27D26] text-white' : 'bg-[#0A0A0D] text-[#8E9299] border border-[#2A2B2F]'
                    )}
                  >
                    <Icon size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white truncate">{item.title}</div>
                    {item.subtitle && (
                      <div className="text-[11px] text-[#8E9299] truncate">{item.subtitle}</div>
                    )}
                  </div>
                  <span className="hidden sm:inline text-[9px] font-mono uppercase tracking-wider text-[#8E9299] px-1.5 py-0.5 rounded bg-[#0A0A0D] border border-[#2A2B2F] shrink-0">
                    {item.group}
                  </span>
                  {isSelected && <CornerDownLeft size={13} className="text-[#F27D26] shrink-0" />}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#2A2B2F] bg-[#0E0F13] flex items-center justify-between text-[10px] font-mono text-[#8E9299]">
          <span>↑↓ Navigate · Enter Select · Esc Close</span>
          <span className="text-[#F27D26] font-bold">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
};
