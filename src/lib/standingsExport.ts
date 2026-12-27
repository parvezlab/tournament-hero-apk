import * as XLSX from 'xlsx';

export type StandingColumnKey =
  | 'played'
  | 'remaining'
  | 'wins'
  | 'losses'
  | 'draws'
  | 'winRate'
  | 'score'
  | 'sets'
  | 'setDiff'
  | 'rallyPair'
  | 'rallyDiff'
  | 'rallyFor'
  | 'rallyRatio'
  | 'avgRallyDiff'
  | 'streak'
  | 'last5'
  | 'reason';

export interface StandingColumnDef {
  key: StandingColumnKey;
  shortLabel: string;
  label: string;
  group: 'Core' | 'Sets' | 'Rally' | 'Form & Rank';
  posterWidth: number;
  align: 'left' | 'center' | 'right';
  tooltip: string;
}

export const STANDINGS_COLUMNS: StandingColumnDef[] = [
  { key: 'played', shortLabel: 'P', label: 'Played', group: 'Core', posterWidth: 48, align: 'center', tooltip: 'Matches Played' },
  { key: 'remaining', shortLabel: 'REM', label: 'Remaining', group: 'Core', posterWidth: 52, align: 'center', tooltip: 'Upcoming / Remaining Matches' },
  { key: 'wins', shortLabel: 'W', label: 'Wins', group: 'Core', posterWidth: 46, align: 'center', tooltip: 'Total Wins' },
  { key: 'losses', shortLabel: 'L', label: 'Losses', group: 'Core', posterWidth: 46, align: 'center', tooltip: 'Total Losses' },
  { key: 'draws', shortLabel: 'D', label: 'Draws', group: 'Core', posterWidth: 44, align: 'center', tooltip: 'Drawn Matches' },
  { key: 'winRate', shortLabel: 'WIN%', label: 'Win %', group: 'Core', posterWidth: 72, align: 'center', tooltip: 'Win Percentage' },
  { key: 'score', shortLabel: 'MP', label: 'Match Points', group: 'Core', posterWidth: 64, align: 'center', tooltip: 'Calculated Match Points' },
  { key: 'sets', shortLabel: 'SW-SL', label: 'Sets Won-Lost', group: 'Sets', posterWidth: 74, align: 'center', tooltip: 'Sets Won - Sets Lost' },
  { key: 'setDiff', shortLabel: 'SD', label: 'Set Diff', group: 'Sets', posterWidth: 58, align: 'center', tooltip: 'Set Difference (SW - SL)' },
  { key: 'rallyPair', shortLabel: 'RF-RA', label: 'Rally For-Against', group: 'Rally', posterWidth: 92, align: 'center', tooltip: 'Rally Points Scored - Conceded' },
  { key: 'rallyDiff', shortLabel: 'RPD', label: 'Rally Diff', group: 'Rally', posterWidth: 66, align: 'center', tooltip: 'Rally Points Difference' },
  { key: 'rallyFor', shortLabel: 'RPS', label: 'Rally Scored', group: 'Rally', posterWidth: 64, align: 'center', tooltip: 'Total Rally Points Scored' },
  { key: 'rallyRatio', shortLabel: 'RATIO', label: 'Rally Ratio', group: 'Rally', posterWidth: 70, align: 'center', tooltip: 'Rally Points Ratio (RF / RA)' },
  { key: 'avgRallyDiff', shortLabel: 'AVG', label: 'Avg RPD', group: 'Rally', posterWidth: 64, align: 'center', tooltip: 'Average Rally Diff per Match' },
  { key: 'streak', shortLabel: 'STRK', label: 'Streak', group: 'Form & Rank', posterWidth: 62, align: 'center', tooltip: 'Current Win/Loss Streak' },
  { key: 'last5', shortLabel: 'FORM', label: 'Last 5 Form', group: 'Form & Rank', posterWidth: 126, align: 'center', tooltip: 'Last 5 Match Results (Old → New)' },
  { key: 'reason', shortLabel: 'BASIS', label: 'Rank Basis', group: 'Form & Rank', posterWidth: 146, align: 'left', tooltip: 'Tie-Breaker / Reason for Rank' },
];

export const STANDINGS_COLUMN_MAP: Record<StandingColumnKey, StandingColumnDef> = STANDINGS_COLUMNS.reduce(
  (acc, col) => {
    acc[col.key] = col;
    return acc;
  },
  {} as Record<StandingColumnKey, StandingColumnDef>
);

export const STANDINGS_COLUMN_PRESETS: Record<'essential' | 'standard' | 'all', { label: string; keys: StandingColumnKey[] }> = {
  essential: {
    label: 'Essential',
    keys: ['played', 'wins', 'losses', 'score', 'setDiff', 'rallyDiff'],
  },
  standard: {
    label: 'Standard',
    keys: ['played', 'wins', 'losses', 'winRate', 'score', 'setDiff', 'rallyDiff', 'rallyFor', 'last5'],
  },
  all: {
    label: 'All Details',
    keys: STANDINGS_COLUMNS.map(c => c.key),
  },
};

export const DEFAULT_VISIBLE_COLUMNS: StandingColumnKey[] = [
  'played',
  'remaining',
  'wins',
  'losses',
  'draws',
  'winRate',
  'score',
  'sets',
  'setDiff',
  'rallyPair',
  'rallyDiff',
  'rallyRatio',
  'streak',
  'last5',
  'reason',
];

export const STANDINGS_COLUMNS_STORAGE_KEY = 'th_standings_visible_cols_v1';

export function loadSavedStandingColumns(): StandingColumnKey[] {
  if (typeof window === 'undefined') return DEFAULT_VISIBLE_COLUMNS;
  try {
    const raw = window.localStorage.getItem(STANDINGS_COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_VISIBLE_COLUMNS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_VISIBLE_COLUMNS;
    const validSet = new Set(STANDINGS_COLUMNS.map(c => c.key));
    const filtered = parsed.filter((k): k is StandingColumnKey => typeof k === 'string' && validSet.has(k as StandingColumnKey));
    return filtered.length > 0 ? filtered : DEFAULT_VISIBLE_COLUMNS;
  } catch {
    return DEFAULT_VISIBLE_COLUMNS;
  }
}

export function saveStandingColumns(keys: StandingColumnKey[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STANDINGS_COLUMNS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage quota errors
  }
}

export interface StandingMatchEntry {
  matchId?: number;
  round: number;
  partnerName?: string;
  opponentName: string;
  scoreText: string;
  setScoresText: string;
  result: 'W' | 'L' | 'D' | 'PENDING';
  isForfeit?: boolean;
  rallyFor: number;
  rallyAgainst: number;
  playedAt?: number;
}

export interface StandingExportRow {
  rank: number;
  id?: number;
  name: string;
  played: number;
  remaining: number;
  wins: number;
  losses: number;
  draws: number;
  normalLosses: number;
  forfeitLosses: number;
  winRate: number;
  score: number;
  pointsFor: number;
  pointsAgainst: number;
  pointsDiff: number;
  setRatio: string;
  rallyPointsFor: number;
  rallyPointsAgainst: number;
  rallyPointsDiff: number;
  rallyRatio: string;
  avgRallyDiff: string;
  last5: ('W' | 'L' | 'D')[];
  streakLabel: string;
  streakType: 'W' | 'L' | 'D' | 'NONE';
  streakCount: number;
  scoreFormula: string;
  rankReasonLabel: string;
  rankReasonShort: string;
  rankReasonDesc: string;
  rankReasonType: string;
  h2hNote?: string;
  matches: StandingMatchEntry[];
}

export interface StandingsExportMeta {
  tournamentName: string;
  sport: string;
  tournamentType: string;
  scoringSummary: string;
  tieBreakerLabel: string;
  filterLabel?: string;
  totalCompletedMatches: number;
  totalMatches: number;
  generatedAtLabel: string;
}

export interface PosterRenderOptions {
  theme: 'epic' | 'print';
  visibleColumns?: StandingColumnKey[];
  detailLevel?: 'compact' | 'detailed';
}

export interface PosterRenderResult {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
}

export interface PartnershipMatchDetail {
  matchId?: number;
  round: number;
  opponentNames: string;
  scoreText: string;
  setScoresText: string;
  result: 'W' | 'L' | 'D' | 'PENDING';
  rallyFor: number;
  rallyAgainst: number;
  isCleanSweep: boolean;
  isClutch: boolean;
  isForfeit?: boolean;
}

export interface PartnershipExportRow {
  rank: number;
  p1Id?: number;
  p2Id?: number;
  p1Name: string;
  p2Name: string;
  played: number;
  pending: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  setsFor: number;
  setsAgainst: number;
  setDiff: number;
  setRatio: string;
  rallyFor: number;
  rallyAgainst: number;
  rallyDiff: number;
  rallyRatio: string;
  avgRallyDiff: number;
  avgPointsFor: number;
  pointSharePct?: number;
  chemistryLift?: number;
  isMutualBest?: boolean;
  cleanSweeps: number;
  clutchWins: number;
  closeLosses: number;
  streakLabel: string;
  streakType: 'W' | 'L' | 'D' | 'NONE';
  streakCount: number;
  last5: ('W' | 'L' | 'D')[];
  synergyRating: number;
  tier: 'S-TIER' | 'A-TIER' | 'B-TIER' | 'C-TIER' | 'NEW';
  synergyBreakdown: string;
  matches: PartnershipMatchDetail[];
}

export interface PodiumPosterPlayer {
  rank: number;
  name: string;
  score: number;
  wins: number;
  losses: number;
  winRate: number;
  pointsDiff: number;
  rallyPointsDiff: number;
  rallyPointsFor: number;
  maxStreak: number;
  group?: string;
  image?: string;
}

export interface PodiumPosterAward {
  label: string;
  value: string;
  sub: string;
  accent: string;
}

export interface PodiumPosterDuo {
  rank: number;
  p1Name: string;
  p2Name: string;
  p1Image?: string;
  p2Image?: string;
  wins: number;
  losses: number;
  winRate: number;
  setsFor: number;
  setsAgainst: number;
  setDiff: number;
  rallyFor: number;
  rallyAgainst: number;
  rallyDiff: number;
  synergyRating: number;
  pointSharePct?: number;
  chemistryLift?: number;
  isMutualBest?: boolean;
}

export interface PodiumPosterMatchRow {
  label: string;
  team1: string;
  team2: string;
  setsLabel: string;
  rallyLabel: string;
  setsDetail?: string;
  winnerTeam: 1 | 2 | 0; // 0 = draw or pending
  winnerLabel: string;
  isPending?: boolean;
}

export interface PodiumPosterStandingRow {
  rank: number;
  name: string;
  group?: string;
  image?: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  score: number;
  setsFor: number;
  setsAgainst: number;
  setDiff: number;
  rallyFor: number;
  rallyAgainst: number;
  rallyDiff: number;
}

export interface PodiumPosterDoublesSection {
  rankingModeLabel: string;
  duos: PodiumPosterDuo[];
  matches?: PodiumPosterMatchRow[];
  standings?: PodiumPosterStandingRow[];
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\p{L}\p{N}\-_ ]+/gu, '')
    .replace(/\s+/g, '_');
  return cleaned || 'tournament';
}

function formatSigned(val: number): string {
  return val > 0 ? `+${val}` : `${val}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function getThemePalette(isPrint: boolean) {
  return isPrint
    ? {
        bg: '#FFFFFF',
        cardBg: '#F8FAFC',
        headerBg: '#F1F5F9',
        rowEven: '#FFFFFF',
        rowOdd: '#F8FAFC',
        border: '#CBD5E1',
        strongBorder: '#0F172A',
        text: '#0F172A',
        muted: '#475569',
        subtle: '#64748B',
        accent: '#EA580C',
        accentSoft: '#FFF7ED',
        green: '#15803D',
        greenBg: '#DCFCE7',
        red: '#B91C1C',
        redBg: '#FEE2E2',
        amber: '#B45309',
        amberBg: '#FEF3C7',
        teal: '#0F766E',
        purple: '#7E22CE',
        blue: '#1D4ED8',
      }
    : {
        bg: '#0A0A0A',
        cardBg: '#151619',
        headerBg: '#0E0F12',
        rowEven: '#151619',
        rowOdd: '#111215',
        border: '#2A2B2F',
        strongBorder: '#3F4147',
        text: '#FFFFFF',
        muted: '#A1A6B0',
        subtle: '#7B808A',
        accent: '#F27D26',
        accentSoft: 'rgba(242, 125, 38, 0.14)',
        green: '#22C55E',
        greenBg: 'rgba(34, 197, 94, 0.16)',
        red: '#F87171',
        redBg: 'rgba(248, 113, 113, 0.16)',
        amber: '#F59E0B',
        amberBg: 'rgba(245, 158, 11, 0.16)',
        teal: '#2DD4BF',
        purple: '#C084FC',
        blue: '#60A5FA',
      };
}

function resolveColumns(options: PosterRenderOptions): StandingColumnKey[] {
  if (options.visibleColumns && options.visibleColumns.length > 0) {
    // Preserve canonical order defined in STANDINGS_COLUMNS
    const chosen = new Set(options.visibleColumns);
    return STANDINGS_COLUMNS.map(c => c.key).filter(k => chosen.has(k));
  }
  if (options.detailLevel === 'compact') {
    return STANDINGS_COLUMN_PRESETS.standard.keys;
  }
  return DEFAULT_VISIBLE_COLUMNS;
}

function getStandingCellValue(row: StandingExportRow, key: StandingColumnKey): string {
  switch (key) {
    case 'played': return `${row.played}`;
    case 'remaining': return `${row.remaining}`;
    case 'wins': return `${row.wins}`;
    case 'losses': return `${row.losses}`;
    case 'draws': return `${row.draws}`;
    case 'winRate': return row.played > 0 ? `${row.winRate}%` : '—';
    case 'score': return `${row.score}`;
    case 'sets': return `${row.pointsFor}-${row.pointsAgainst}`;
    case 'setDiff': return formatSigned(row.pointsDiff);
    case 'rallyPair': return `${row.rallyPointsFor}-${row.rallyPointsAgainst}`;
    case 'rallyDiff': return formatSigned(row.rallyPointsDiff);
    case 'rallyFor': return `${row.rallyPointsFor}`;
    case 'rallyRatio': return row.rallyRatio;
    case 'avgRallyDiff': return row.avgRallyDiff;
    case 'streak': return row.streakLabel;
    case 'last5': return row.last5.join('') || '—';
    case 'reason': return row.rankReasonShort;
  }
}

function getStandingExcelHeader(key: StandingColumnKey): string {
  switch (key) {
    case 'played': return 'Played (P)';
    case 'remaining': return 'Remaining (REM)';
    case 'wins': return 'Wins (W)';
    case 'losses': return 'Losses (L)';
    case 'draws': return 'Draws (D)';
    case 'winRate': return 'Win %';
    case 'score': return 'Match Points (MP)';
    case 'sets': return 'Sets (SW-SL)';
    case 'setDiff': return 'Set Diff (SD)';
    case 'rallyPair': return 'Rally (RF-RA)';
    case 'rallyDiff': return 'Rally Diff (RPD)';
    case 'rallyFor': return 'Rally Scored (RPS)';
    case 'rallyRatio': return 'Rally Ratio';
    case 'avgRallyDiff': return 'Avg RPD / Match';
    case 'streak': return 'Streak';
    case 'last5': return 'Form (Last 5)';
    case 'reason': return 'Rank Basis';
  }
}

async function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise(resolve => setTimeout(resolve, 350)),
      ]);
    } catch {
      // Ignore
    }
  }
}

async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      b => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode PNG image'));
      },
      'image/png',
      1.0
    );
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

interface PosterCol {
  key: 'rank' | 'name' | StandingColumnKey;
  label: string;
  width: number;
  align: 'left' | 'center' | 'right';
}

/**
 * Pure HTML5 Canvas 2D renderer for zero-crop standings export honoring user's exact selected columns.
 */
export async function renderStandingsPosterBlob(
  rows: StandingExportRow[],
  meta: StandingsExportMeta,
  options: PosterRenderOptions
): Promise<PosterRenderResult> {
  const isPrint = options.theme === 'print';
  const palette = getThemePalette(isPrint);
  const selectedKeys = resolveColumns(options);

  const columns: PosterCol[] = [
    { key: 'rank', label: '#', width: 58, align: 'center' },
    { key: 'name', label: 'PLAYER', width: 226, align: 'left' },
    ...selectedKeys.map(k => ({
      key: k,
      label: STANDINGS_COLUMN_MAP[k].shortLabel,
      width: STANDINGS_COLUMN_MAP[k].posterWidth,
      align: STANDINGS_COLUMN_MAP[k].align,
    })),
  ];

  // Ensure poster is wide enough for a balanced header & KPI cards even if only 2-3 columns selected
  const rawTableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const minTableWidth = 760;
  let tableWidth = rawTableWidth;
  if (rawTableWidth < minTableWidth) {
    const extra = minTableWidth - rawTableWidth;
    columns[1].width += Math.min(120, Math.round(extra * 0.45));
    const perOther = (extra - Math.min(120, Math.round(extra * 0.45))) / Math.max(1, columns.length - 1);
    columns.forEach((c, i) => {
      if (i !== 1) c.width += Math.round(perOther);
    });
    tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  }

  const padX = 44;
  const padTop = 44;
  const padBottom = 38;
  const canvasWidth = tableWidth + padX * 2;

  const fontDisplay = '"Space Grotesk", "Outfit", "Inter", system-ui, -apple-system, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const fontSans = '"Outfit", "Inter", system-ui, -apple-system, sans-serif';

  await waitForFonts();

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Canvas 2D context is not available');

  const headerHeight = meta.filterLabel ? 132 : 108;
  const kpiHeight = 76;
  const kpiGap = 20;
  const tableHeaderHeight = 46;
  const rowHeight = selectedKeys.includes('reason') ? 54 : 50;
  const emptyRowHeight = 80;
  const rowsTotalHeight = rows.length > 0 ? rows.length * rowHeight : emptyRowHeight;

  const legendText = selectedKeys
    .map(k => `${STANDINGS_COLUMN_MAP[k].shortLabel}: ${STANDINGS_COLUMN_MAP[k].label}`)
    .join('  •  ');

  mctx.font = `500 12px ${fontMono}`;
  const legendLines = wrapTextLines(mctx, legendText || 'Rank & Player', tableWidth - 36);
  const legendHeight = 28 + legendLines.length * 18;
  const footerHeight = 44;

  const canvasHeight =
    padTop +
    headerHeight +
    kpiHeight +
    kpiGap +
    tableHeaderHeight +
    rowsTotalHeight +
    legendHeight +
    footerHeight +
    padBottom;

  const maxPixels = 12_000_000;
  const rawPixels = canvasWidth * canvasHeight * 4;
  const scale = rawPixels > maxPixels ? Math.max(1, Math.sqrt(maxPixels / (canvasWidth * canvasHeight))) : 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(canvasWidth * scale);
  canvas.height = Math.round(canvasHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to initialize export canvas');
  ctx.scale(scale, scale);

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, canvasWidth, 8);

  let y = padTop;

  ctx.font = `700 12px ${fontMono}`;
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TOURNAMENT HERO  •  OFFICIAL STANDINGS', padX, y + 10);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.subtle;
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), canvasWidth - padX, y + 10);
  y += 28;

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.text;
  ctx.font = `900 36px ${fontDisplay}`;
  ctx.fillText(truncateText(ctx, meta.tournamentName.toUpperCase(), tableWidth - 20), padX, y + 22);
  y += 50;

  ctx.font = `500 14px ${fontSans}`;
  ctx.fillStyle = palette.muted;
  const subParts = [
    meta.sport.toUpperCase(),
    meta.tournamentType.replace(/_/g, ' ').toUpperCase(),
    meta.scoringSummary,
    `Tie-break: ${meta.tieBreakerLabel}`,
  ].filter(Boolean);
  ctx.fillText(truncateText(ctx, subParts.join('   •   '), tableWidth), padX, y + 10);
  y += 26;

  if (meta.filterLabel) {
    ctx.font = `700 12px ${fontSans}`;
    const pillText = `FILTER: ${meta.filterLabel}`;
    const pillW = Math.min(tableWidth, ctx.measureText(pillText).width + 24);
    drawRoundedRect(ctx, padX, y, pillW, 24, 6);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, pillText, pillW - 16), padX + 12, y + 12);
    y += 28;
  }

  y += 2;
  ctx.fillStyle = isPrint ? palette.strongBorder : palette.border;
  ctx.fillRect(padX, y, tableWidth, isPrint ? 2 : 1);
  y += 16;

  const leader = rows[0];
  const bestRpdRow =
    rows.length > 0 ? [...rows].sort((a, b) => b.rallyPointsDiff - a.rallyPointsDiff)[0] : undefined;
  const completionPct =
    meta.totalMatches > 0 ? Math.round((meta.totalCompletedMatches / meta.totalMatches) * 100) : 0;

  const kpis = [
    {
      label: 'CURRENT LEADER',
      value: leader ? leader.name : '—',
      sub: leader ? `${leader.wins}W-${leader.losses}L  •  ${leader.score} MP` : 'No matches yet',
      valueColor: palette.accent,
    },
    {
      label: 'MATCH PROGRESS',
      value: `${meta.totalCompletedMatches} / ${meta.totalMatches}`,
      sub: `${completionPct}% Completed`,
      valueColor: palette.text,
    },
    {
      label: 'BEST RALLY DIFF',
      value: bestRpdRow ? formatSigned(bestRpdRow.rallyPointsDiff) : '—',
      sub: bestRpdRow ? `${bestRpdRow.name} (${bestRpdRow.rallyPointsFor}-${bestRpdRow.rallyPointsAgainst})` : '—',
      valueColor: palette.teal,
    },
    {
      label: 'CUSTOM COLUMNS',
      value: `${selectedKeys.length} / ${STANDINGS_COLUMNS.length}`,
      sub: `${rows.length} Players Shown`,
      valueColor: palette.text,
    },
  ];

  const cardGap = 14;
  const cardW = (tableWidth - cardGap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, idx) => {
    const cx = padX + idx * (cardW + cardGap);
    drawRoundedRect(ctx, cx, y, cardW, kpiHeight - 10, 10);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `700 10px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    ctx.fillText(k.label, cx + 14, y + 17);

    ctx.font = `800 20px ${fontDisplay}`;
    ctx.fillStyle = k.valueColor;
    ctx.fillText(truncateText(ctx, k.value, cardW - 28), cx + 14, y + 39);

    ctx.font = `500 11px ${fontMono}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText(truncateText(ctx, k.sub, cardW - 28), cx + 14, y + 55);
  });

  y += kpiHeight + kpiGap - 10;

  const tableTotalHeight = tableHeaderHeight + rowsTotalHeight + legendHeight;
  drawRoundedRect(ctx, padX, y, tableWidth, tableTotalHeight, 12);
  ctx.save();
  ctx.clip();

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(padX, y, tableWidth, tableHeaderHeight);

  let colX = padX;
  ctx.textBaseline = 'middle';
  columns.forEach(col => {
    ctx.font = `700 11px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    if (col.align === 'left') {
      ctx.textAlign = 'left';
      ctx.fillText(col.label, colX + 12, y + tableHeaderHeight / 2);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.label, colX + col.width - 12, y + tableHeaderHeight / 2);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(col.label, colX + col.width / 2, y + tableHeaderHeight / 2);
    }
    colX += col.width;
  });

  ctx.fillStyle = isPrint ? palette.strongBorder : palette.border;
  ctx.fillRect(padX, y + tableHeaderHeight - 1, tableWidth, isPrint ? 2 : 1);

  let ry = y + tableHeaderHeight;

  if (rows.length === 0) {
    ctx.fillStyle = palette.rowEven;
    ctx.fillRect(padX, ry, tableWidth, emptyRowHeight);
    ctx.textAlign = 'center';
    ctx.font = `600 16px ${fontSans}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText('No standings data available yet.', padX + tableWidth / 2, ry + emptyRowHeight / 2);
    ry += emptyRowHeight;
  } else {
    rows.forEach((row, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? palette.rowEven : palette.rowOdd;
      ctx.fillRect(padX, ry, tableWidth, rowHeight);

      if (row.rank <= 3) {
        ctx.fillStyle = row.rank === 1 ? '#EAB308' : row.rank === 2 ? '#94A3B8' : '#D97706';
        ctx.fillRect(padX, ry, 4, rowHeight);
      }

      const midY = ry + rowHeight / 2;
      let cx = padX;

      columns.forEach(col => {
        const center = cx + col.width / 2;
        ctx.textBaseline = 'middle';

        switch (col.key) {
          case 'rank': {
            if (row.rank <= 3) {
              const badgeColor =
                row.rank === 1
                  ? isPrint ? '#FEF08A' : 'rgba(234,179,8,0.22)'
                  : row.rank === 2
                    ? isPrint ? '#E2E8F0' : 'rgba(148,163,184,0.22)'
                    : isPrint ? '#FED7AA' : 'rgba(217,119,6,0.24)';
              const textColor =
                row.rank === 1
                  ? isPrint ? '#854D0E' : '#FACC15'
                  : row.rank === 2
                    ? isPrint ? '#334155' : '#CBD5E1'
                    : isPrint ? '#9A3412' : '#FDBA74';
              drawRoundedRect(ctx, center - 18, midY - 12, 36, 24, 6);
              ctx.fillStyle = badgeColor;
              ctx.fill();
              ctx.font = `800 13px ${fontMono}`;
              ctx.fillStyle = textColor;
              ctx.textAlign = 'center';
              ctx.fillText(`#${row.rank}`, center, midY);
            } else {
              ctx.font = `700 13px ${fontMono}`;
              ctx.fillStyle = palette.muted;
              ctx.textAlign = 'center';
              ctx.fillText(`#${row.rank}`, center, midY);
            }
            break;
          }
          case 'name': {
            ctx.textAlign = 'left';
            ctx.font = `700 15px ${fontSans}`;
            ctx.fillStyle = isPrint ? palette.text : row.rank === 1 ? palette.accent : palette.text;
            const label = row.forfeitLosses > 0 ? `${row.name} (F:${row.forfeitLosses})` : row.name;
            ctx.fillText(truncateText(ctx, label, col.width - 20), cx + 12, midY - (row.h2hNote && selectedKeys.includes('reason') ? 6 : 0));
            if (row.h2hNote && selectedKeys.includes('reason')) {
              ctx.font = `500 10px ${fontMono}`;
              ctx.fillStyle = palette.subtle;
              ctx.fillText(truncateText(ctx, row.h2hNote, col.width - 20), cx + 12, midY + 10);
            }
            break;
          }
          case 'played':
            ctx.textAlign = 'center';
            ctx.font = `600 14px ${fontMono}`;
            ctx.fillStyle = palette.text;
            ctx.fillText(`${row.played}`, center, midY);
            break;
          case 'remaining':
            ctx.textAlign = 'center';
            ctx.font = `600 13px ${fontMono}`;
            ctx.fillStyle = row.remaining > 0 ? palette.muted : palette.subtle;
            ctx.fillText(`${row.remaining}`, center, midY);
            break;
          case 'wins':
            ctx.textAlign = 'center';
            ctx.font = `800 14px ${fontMono}`;
            ctx.fillStyle = palette.green;
            ctx.fillText(`${row.wins}`, center, midY);
            break;
          case 'losses':
            ctx.textAlign = 'center';
            ctx.font = `700 14px ${fontMono}`;
            ctx.fillStyle = row.losses > 0 ? palette.red : palette.subtle;
            ctx.fillText(`${row.losses}`, center, midY);
            break;
          case 'draws':
            ctx.textAlign = 'center';
            ctx.font = `600 13px ${fontMono}`;
            ctx.fillStyle = row.draws > 0 ? palette.amber : palette.subtle;
            ctx.fillText(`${row.draws}`, center, midY);
            break;
          case 'winRate':
            ctx.textAlign = 'center';
            ctx.font = `700 13px ${fontMono}`;
            ctx.fillStyle =
              row.played === 0
                ? palette.subtle
                : row.winRate >= 70
                  ? palette.green
                  : row.winRate >= 50
                    ? palette.amber
                    : palette.muted;
            ctx.fillText(row.played > 0 ? `${row.winRate}%` : '—', center, midY);
            break;
          case 'score':
            drawRoundedRect(ctx, center - 22, midY - 12, 44, 24, 6);
            ctx.fillStyle = palette.accentSoft;
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.font = `800 14px ${fontMono}`;
            ctx.fillStyle = palette.accent;
            ctx.fillText(`${row.score}`, center, midY);
            break;
          case 'sets':
            ctx.textAlign = 'center';
            ctx.font = `600 13px ${fontMono}`;
            ctx.fillStyle = palette.text;
            ctx.fillText(`${row.pointsFor}-${row.pointsAgainst}`, center, midY);
            break;
          case 'setDiff':
            ctx.textAlign = 'center';
            ctx.font = `700 13px ${fontMono}`;
            ctx.fillStyle =
              row.pointsDiff > 0 ? palette.amber : row.pointsDiff < 0 ? palette.red : palette.muted;
            ctx.fillText(formatSigned(row.pointsDiff), center, midY);
            break;
          case 'rallyPair':
            ctx.textAlign = 'center';
            ctx.font = `600 12px ${fontMono}`;
            ctx.fillStyle = palette.muted;
            ctx.fillText(`${row.rallyPointsFor}-${row.rallyPointsAgainst}`, center, midY);
            break;
          case 'rallyDiff':
            ctx.textAlign = 'center';
            ctx.font = `700 13px ${fontMono}`;
            ctx.fillStyle =
              row.rallyPointsDiff > 0 ? palette.teal : row.rallyPointsDiff < 0 ? palette.red : palette.muted;
            ctx.fillText(formatSigned(row.rallyPointsDiff), center, midY);
            break;
          case 'rallyFor':
            ctx.textAlign = 'center';
            ctx.font = `600 13px ${fontMono}`;
            ctx.fillStyle = palette.purple;
            ctx.fillText(`${row.rallyPointsFor}`, center, midY);
            break;
          case 'rallyRatio':
            ctx.textAlign = 'center';
            ctx.font = `600 12px ${fontMono}`;
            ctx.fillStyle = palette.blue;
            ctx.fillText(row.rallyRatio, center, midY);
            break;
          case 'avgRallyDiff':
            ctx.textAlign = 'center';
            ctx.font = `600 12px ${fontMono}`;
            ctx.fillStyle = row.avgRallyDiff.startsWith('+') ? palette.teal : row.avgRallyDiff.startsWith('-') ? palette.red : palette.muted;
            ctx.fillText(row.avgRallyDiff, center, midY);
            break;
          case 'streak': {
            if (row.streakType === 'NONE') {
              ctx.textAlign = 'center';
              ctx.font = `600 12px ${fontMono}`;
              ctx.fillStyle = palette.subtle;
              ctx.fillText('—', center, midY);
            } else {
              const sBg =
                row.streakType === 'W' ? palette.greenBg : row.streakType === 'L' ? palette.redBg : palette.amberBg;
              const sFg =
                row.streakType === 'W' ? palette.green : row.streakType === 'L' ? palette.red : palette.amber;
              drawRoundedRect(ctx, center - 20, midY - 11, 40, 22, 5);
              ctx.fillStyle = sBg;
              ctx.fill();
              ctx.textAlign = 'center';
              ctx.font = `800 11px ${fontMono}`;
              ctx.fillStyle = sFg;
              ctx.fillText(row.streakLabel, center, midY);
            }
            break;
          }
          case 'last5': {
            const form = row.last5;
            if (form.length === 0) {
              ctx.textAlign = 'center';
              ctx.font = `500 12px ${fontMono}`;
              ctx.fillStyle = palette.subtle;
              ctx.fillText('—', center, midY);
            } else {
              const pillSize = 19;
              const pillGap = 4;
              const totalW = form.length * pillSize + (form.length - 1) * pillGap;
              let fx = center - totalW / 2;
              form.forEach(res => {
                const bg = res === 'W' ? palette.greenBg : res === 'L' ? palette.redBg : palette.amberBg;
                const fg = res === 'W' ? palette.green : res === 'L' ? palette.red : palette.amber;
                drawRoundedRect(ctx, fx, midY - pillSize / 2, pillSize, pillSize, 4);
                ctx.fillStyle = bg;
                ctx.fill();
                ctx.font = `800 10px ${fontMono}`;
                ctx.fillStyle = fg;
                ctx.textAlign = 'center';
                ctx.fillText(res, fx + pillSize / 2, midY + 0.5);
                fx += pillSize + pillGap;
              });
            }
            break;
          }
          case 'reason': {
            ctx.textAlign = 'left';
            ctx.font = `600 11px ${fontSans}`;
            ctx.fillStyle = palette.muted;
            ctx.fillText(truncateText(ctx, row.rankReasonShort, col.width - 18), cx + 10, midY);
            break;
          }
        }
        cx += col.width;
      });

      ctx.fillStyle = palette.border;
      ctx.fillRect(padX, ry + rowHeight - 1, tableWidth, 1);
      ry += rowHeight;
    });
  }

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(padX, ry, tableWidth, legendHeight);
  ctx.font = `500 11.5px ${fontMono}`;
  ctx.fillStyle = palette.subtle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  legendLines.forEach((line, i) => {
    ctx.fillText(line, padX + 18, ry + 18 + i * 18);
  });

  ctx.restore();

  drawRoundedRect(ctx, padX, y, tableWidth, tableTotalHeight, 12);
  ctx.strokeStyle = isPrint ? palette.strongBorder : palette.border;
  ctx.lineWidth = isPrint ? 1.5 : 1;
  ctx.stroke();

  const footerY = y + tableTotalHeight + 24;
  ctx.font = `600 11px ${fontMono}`;
  ctx.fillStyle = palette.subtle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Generated by Tournament Hero  •  Full Uncropped Table Export', padX, footerY);
  ctx.textAlign = 'right';
  ctx.fillText(`${rows.length} Players  •  ${selectedKeys.length} Columns  •  ${meta.totalCompletedMatches}/${meta.totalMatches} Matches`, canvasWidth - padX, footerY);

  const blob = await canvasToPngBlob(canvas);
  const fileName = `${sanitizeFileName(meta.tournamentName)}-standings.png`;

  return { blob, fileName, width: canvas.width, height: canvas.height };
}

export function formatStandingsAsText(
  rows: StandingExportRow[],
  meta: StandingsExportMeta,
  visibleColumns: StandingColumnKey[] = DEFAULT_VISIBLE_COLUMNS
): string {
  const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => visibleColumns.includes(k));
  const lines: string[] = [];
  lines.push(`🏆 ${meta.tournamentName.toUpperCase()} — STANDINGS`);
  lines.push(`${meta.sport} • ${meta.generatedAtLabel}`);
  if (meta.filterLabel) lines.push(`Filter: ${meta.filterLabel}`);
  lines.push(`Progress: ${meta.totalCompletedMatches}/${meta.totalMatches} matches • ${meta.scoringSummary}`);
  lines.push('────────────────────────────────');

  if (rows.length === 0) {
    lines.push('No players / standings data yet.');
    return lines.join('\n');
  }

  rows.forEach(r => {
    const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`;
    const summaryParts = ordered.map(k => `${STANDINGS_COLUMN_MAP[k].shortLabel}:${getStandingCellValue(r, k)}`);
    lines.push(`${medal} ${r.name}`);
    lines.push(`   ${summaryParts.join(' | ')}`);
  });

  lines.push('────────────────────────────────');
  lines.push('Shared via Tournament Hero');
  return lines.join('\n');
}

export function formatStandingsAsTSV(
  rows: StandingExportRow[],
  meta: StandingsExportMeta,
  visibleColumns: StandingColumnKey[] = DEFAULT_VISIBLE_COLUMNS
): string {
  const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => visibleColumns.includes(k));
  const headers = ['Rank', 'Player', ...ordered.map(k => STANDINGS_COLUMN_MAP[k].shortLabel)];
  const body = rows.map(r =>
    [r.rank, r.name.replace(/\t|\r?\n/g, ' '), ...ordered.map(k => getStandingCellValue(r, k))].join('\t')
  );
  return [`${meta.tournamentName} - Standings (${meta.generatedAtLabel})`, headers.join('\t'), ...body].join('\n');
}

function escapeCSVCell(val: string | number): string {
  const s = String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatStandingsAsCSV(
  rows: StandingExportRow[],
  visibleColumns: StandingColumnKey[] = DEFAULT_VISIBLE_COLUMNS
): string {
  const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => visibleColumns.includes(k));
  const headers = ['Rank', 'Player', ...ordered.map(k => getStandingExcelHeader(k))];
  const lines = [headers.map(escapeCSVCell).join(',')];
  rows.forEach(r => {
    lines.push([r.rank, r.name, ...ordered.map(k => getStandingCellValue(r, k))].map(escapeCSVCell).join(','));
  });
  return lines.join('\n');
}

export function formatStandingsAsMarkdown(
  rows: StandingExportRow[],
  meta: StandingsExportMeta,
  visibleColumns: StandingColumnKey[] = DEFAULT_VISIBLE_COLUMNS
): string {
  const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => visibleColumns.includes(k));
  const lines: string[] = [];
  lines.push(`### ${meta.tournamentName} — Standings`);
  lines.push(`*${meta.sport} • ${meta.generatedAtLabel} • ${meta.totalCompletedMatches}/${meta.totalMatches} matches*`);
  lines.push('');
  lines.push(`| # | Player | ${ordered.map(k => STANDINGS_COLUMN_MAP[k].shortLabel).join(' | ')} |`);
  lines.push(`| :-: | :-- | ${ordered.map(k => (STANDINGS_COLUMN_MAP[k].align === 'left' ? ':--' : ':-:')).join(' | ')} |`);
  rows.forEach(r => {
    lines.push(
      `| ${r.rank} | ${r.name} | ${ordered.map(k => (k === 'score' ? `**${getStandingCellValue(r, k)}**` : getStandingCellValue(r, k))).join(' | ')} |`
    );
  });
  return lines.join('\n');
}

export function downloadStandingsExcel(
  rows: StandingExportRow[],
  meta: StandingsExportMeta,
  visibleColumns: StandingColumnKey[] = DEFAULT_VISIBLE_COLUMNS,
  partnerships?: PartnershipExportRow[]
): string {
  const ordered = STANDINGS_COLUMNS.map(c => c.key).filter(k => visibleColumns.includes(k));
  const wb = XLSX.utils.book_new();

  const standingsSheetData = rows.map(r => {
    const obj: Record<string, string | number> = {
      Rank: r.rank,
      Player: r.name,
    };
    ordered.forEach(k => {
      obj[getStandingExcelHeader(k)] = getStandingCellValue(r, k);
    });
    return obj;
  });
  const wsStandings = XLSX.utils.json_to_sheet(standingsSheetData);
  wsStandings['!cols'] = [{ wch: 6 }, { wch: 22 }, ...ordered.map(() => ({ wch: 15 }))];
  XLSX.utils.book_append_sheet(wb, wsStandings, 'Standings');

  if (partnerships && partnerships.length > 0) {
    const pData = partnerships.map(p => ({
      Rank: p.rank,
      Tier: p.tier,
      'Partnership Duo': `${p.p1Name} + ${p.p2Name}`,
      Played: p.played,
      Pending: p.pending,
      Wins: p.wins,
      Losses: p.losses,
      Draws: p.draws,
      'Win %': `${p.winRate}%`,
      'Sets (W-L)': `${p.setsFor}-${p.setsAgainst}`,
      'Set Diff': p.setDiff,
      'Rally (F-A)': `${p.rallyFor}-${p.rallyAgainst}`,
      'Rally Diff': p.rallyDiff,
      'Rally Ratio': p.rallyRatio,
      'Avg RPD': p.avgRallyDiff,
      'Clean Sweeps': p.cleanSweeps,
      'Clutch Wins': p.clutchWins,
      Streak: p.streakLabel,
      Form: p.last5.join(' '),
      'Synergy Score': `${p.synergyRating}/100`,
      Breakdown: p.synergyBreakdown,
    }));
    const wsP = XLSX.utils.json_to_sheet(pData);
    wsP['!cols'] = [
      { wch: 6 }, { wch: 10 }, { wch: 28 }, { wch: 8 }, { wch: 8 },
      { wch: 6 }, { wch: 7 }, { wch: 7 }, { wch: 8 }, { wch: 11 },
      { wch: 9 }, { wch: 12 }, { wch: 10 }, { wch: 11 }, { wch: 9 },
      { wch: 12 }, { wch: 11 }, { wch: 8 }, { wch: 12 }, { wch: 13 }, { wch: 36 },
    ];
    XLSX.utils.book_append_sheet(wb, wsP, 'Partnerships');
  }

  const breakdownData: Record<string, string | number>[] = [];
  rows.forEach(r => {
    r.matches.forEach(m => {
      breakdownData.push({
        Rank: r.rank,
        Player: r.name,
        Round: m.round,
        Partner: m.partnerName || '',
        Opponent: m.opponentName,
        Result: m.result === 'PENDING' ? 'Pending' : m.isForfeit ? `${m.result} (Forfeit)` : m.result,
        'Sets Score': m.scoreText,
        'Game/Set Details': m.setScoresText,
        'Rally For': m.rallyFor,
        'Rally Against': m.rallyAgainst,
        'Rally Diff': m.rallyFor - m.rallyAgainst,
      });
    });
  });
  if (breakdownData.length > 0) {
    const wsBreakdown = XLSX.utils.json_to_sheet(breakdownData);
    wsBreakdown['!cols'] = [
      { wch: 6 }, { wch: 20 }, { wch: 7 }, { wch: 18 }, { wch: 24 },
      { wch: 14 }, { wch: 11 }, { wch: 24 }, { wch: 10 }, { wch: 13 }, { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, wsBreakdown, 'Match Breakdown');
  }

  const infoData = [
    { Field: 'Tournament', Value: meta.tournamentName },
    { Field: 'Sport', Value: meta.sport },
    { Field: 'Format', Value: meta.tournamentType.replace(/_/g, ' ') },
    { Field: 'Scoring Rules', Value: meta.scoringSummary },
    { Field: 'Tie-Breaker', Value: meta.tieBreakerLabel },
    { Field: 'Selected Columns', Value: ordered.map(k => STANDINGS_COLUMN_MAP[k].shortLabel).join(', ') },
    { Field: 'Filter', Value: meta.filterLabel || 'None (All Players)' },
    { Field: 'Matches Completed', Value: `${meta.totalCompletedMatches} / ${meta.totalMatches}` },
    { Field: 'Exported At', Value: meta.generatedAtLabel },
  ];
  const wsInfo = XLSX.utils.json_to_sheet(infoData);
  wsInfo['!cols'] = [{ wch: 22 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Info');

  const fileName = `${sanitizeFileName(meta.tournamentName)}-standings.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

// ==================== PARTNERSHIP SYNERGY EXPORTERS ====================

export async function renderPartnershipsPosterBlob(
  rows: PartnershipExportRow[],
  tournamentName: string,
  theme: 'epic' | 'print',
  generatedAtLabel: string,
  options?: { rankingModeLabel?: string }
): Promise<PosterRenderResult> {
  const isPrint = theme === 'print';
  const palette = getThemePalette(isPrint);

  const columns = [
    { key: 'rank', label: '#', width: 48, align: 'center' as const },
    { key: 'tier', label: 'TIER', width: 74, align: 'center' as const },
    { key: 'duo', label: 'PARTNERSHIP DUO', width: 268, align: 'left' as const },
    { key: 'played', label: 'P', width: 42, align: 'center' as const },
    { key: 'wl', label: 'W-L', width: 60, align: 'center' as const },
    { key: 'winRate', label: 'WIN%', width: 64, align: 'center' as const },
    { key: 'sets', label: 'SETS', width: 64, align: 'center' as const },
    { key: 'rally', label: 'RF-RA', width: 84, align: 'center' as const },
    { key: 'rpd', label: 'RPD', width: 60, align: 'center' as const },
    { key: 'avg', label: 'AVG', width: 58, align: 'center' as const },
    { key: 'ptShare', label: 'PT%', width: 62, align: 'center' as const },
    { key: 'lift', label: 'LIFT', width: 58, align: 'center' as const },
    { key: 'sweeps', label: 'SWP', width: 48, align: 'center' as const },
    { key: 'clutch', label: 'CLT', width: 48, align: 'center' as const },
    { key: 'streak', label: 'STRK', width: 54, align: 'center' as const },
    { key: 'form', label: 'FORM', width: 108, align: 'center' as const },
    { key: 'synergy', label: 'SYNERGY', width: 108, align: 'center' as const },
  ];

  const tableWidth = columns.reduce((s, c) => s + c.width, 0);
  const padX = 40;
  const padTop = 40;
  const padBottom = 34;
  const canvasWidth = tableWidth + padX * 2;
  const rowHeight = 50;
  const headerH = 104;
  const tableHeaderH = 44;
  const legendH = 44;
  const footerH = 38;
  const canvasHeight = padTop + headerH + tableHeaderH + Math.max(1, rows.length) * rowHeight + legendH + footerH + padBottom;

  const fontDisplay = '"Space Grotesk", "Outfit", "Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const fontSans = '"Outfit", "Inter", system-ui, sans-serif';

  await waitForFonts();

  const maxPixels = 12_000_000;
  const rawPixels = canvasWidth * canvasHeight * 4;
  const scale = rawPixels > maxPixels ? Math.max(1, Math.sqrt(maxPixels / (canvasWidth * canvasHeight))) : 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(canvasWidth * scale);
  canvas.height = Math.round(canvasHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(scale, scale);

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, canvasWidth, 8);

  let y = padTop;
  ctx.font = `700 12px ${fontMono}`;
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    options?.rankingModeLabel
      ? `AMERICAN DOUBLES  •  PARTNERSHIP ANALYTICS  •  ${options.rankingModeLabel.toUpperCase()}`
      : 'AMERICAN DOUBLES  •  PARTNERSHIP SYNERGY REPORT',
    padX,
    y + 10
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.subtle;
  ctx.fillText(generatedAtLabel.toUpperCase(), canvasWidth - padX, y + 10);
  y += 28;

  ctx.textAlign = 'left';
  ctx.font = `900 32px ${fontDisplay}`;
  ctx.fillStyle = palette.text;
  ctx.fillText(truncateText(ctx, tournamentName.toUpperCase(), tableWidth), padX, y + 20);
  y += 46;

  const topDuo = rows[0];
  const secondDuo = rows[1];
  ctx.font = `500 13px ${fontSans}`;
  ctx.fillStyle = palette.muted;
  const topSummary = topDuo
    ? `#1 ${topDuo.p1Name} + ${topDuo.p2Name} (${topDuo.wins}W-${topDuo.losses}L, RPD ${formatSigned(topDuo.rallyDiff)})${
        secondDuo ? `   |   #2 ${secondDuo.p1Name} + ${secondDuo.p2Name} (${secondDuo.wins}W-${secondDuo.losses}L, RPD ${formatSigned(secondDuo.rallyDiff)})` : ''
      }`
    : `${rows.length} Partnerships`;
  ctx.fillText(truncateText(ctx, topSummary, tableWidth), padX, y + 10);
  y += 30;

  const tableH = tableHeaderH + Math.max(1, rows.length) * rowHeight + legendH;
  drawRoundedRect(ctx, padX, y, tableWidth, tableH, 12);
  ctx.save();
  ctx.clip();

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(padX, y, tableWidth, tableHeaderH);

  let cx = padX;
  columns.forEach(c => {
    ctx.font = `700 10.5px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    ctx.textAlign = c.align;
    ctx.fillText(c.label, c.align === 'left' ? cx + 12 : cx + c.width / 2, y + tableHeaderH / 2);
    cx += c.width;
  });

  ctx.fillStyle = isPrint ? palette.strongBorder : palette.border;
  ctx.fillRect(padX, y + tableHeaderH - 1, tableWidth, isPrint ? 2 : 1);

  let ry = y + tableHeaderH;
  rows.forEach((r, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? palette.rowEven : palette.rowOdd;
    ctx.fillRect(padX, ry, tableWidth, rowHeight);
    if (idx === 0) {
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(padX, ry, 4, rowHeight);
    }

    const midY = ry + rowHeight / 2;
    let x = padX;

    columns.forEach(col => {
      const center = x + col.width / 2;
      switch (col.key) {
        case 'rank':
          ctx.textAlign = 'center';
          ctx.font = `800 13px ${fontMono}`;
          ctx.fillStyle = idx === 0 ? '#EAB308' : palette.muted;
          ctx.fillText(`#${r.rank}`, center, midY);
          break;
        case 'tier': {
          const tBg =
            r.tier === 'S-TIER' ? 'rgba(234,179,8,0.22)' :
            r.tier === 'A-TIER' ? palette.greenBg :
            r.tier === 'B-TIER' ? 'rgba(59,130,246,0.18)' :
            r.tier === 'C-TIER' ? palette.amberBg : 'rgba(148,163,184,0.15)';
          const tFg =
            r.tier === 'S-TIER' ? (isPrint ? '#854D0E' : '#FACC15') :
            r.tier === 'A-TIER' ? palette.green :
            r.tier === 'B-TIER' ? palette.blue :
            r.tier === 'C-TIER' ? palette.amber : palette.muted;
          drawRoundedRect(ctx, center - 30, midY - 10, 60, 20, 5);
          ctx.fillStyle = tBg;
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.font = `800 9.5px ${fontMono}`;
          ctx.fillStyle = tFg;
          ctx.fillText(r.tier, center, midY);
          break;
        }
        case 'duo':
          ctx.textAlign = 'left';
          ctx.font = `700 13.5px ${fontSans}`;
          ctx.fillStyle = idx === 0 ? palette.accent : palette.text;
          ctx.fillText(
            truncateText(ctx, `${r.p1Name} + ${r.p2Name}${r.isMutualBest ? ' ★' : ''}`, col.width - 18),
            x + 12,
            midY
          );
          break;
        case 'played':
          ctx.textAlign = 'center';
          ctx.font = `600 13px ${fontMono}`;
          ctx.fillStyle = palette.text;
          ctx.fillText(`${r.played}`, center, midY);
          break;
        case 'wl':
          ctx.textAlign = 'center';
          ctx.font = `700 13px ${fontMono}`;
          ctx.fillStyle = palette.green;
          ctx.fillText(`${r.wins}-${r.losses}`, center, midY);
          break;
        case 'winRate':
          ctx.textAlign = 'center';
          ctx.font = `700 13px ${fontMono}`;
          ctx.fillStyle = r.winRate >= 70 ? palette.green : r.winRate >= 50 ? palette.blue : palette.muted;
          ctx.fillText(`${r.winRate}%`, center, midY);
          break;
        case 'sets':
          ctx.textAlign = 'center';
          ctx.font = `600 12px ${fontMono}`;
          ctx.fillStyle = palette.text;
          ctx.fillText(`${r.setsFor}-${r.setsAgainst}`, center, midY);
          break;
        case 'rally':
          ctx.textAlign = 'center';
          ctx.font = `600 12px ${fontMono}`;
          ctx.fillStyle = palette.muted;
          ctx.fillText(`${r.rallyFor}-${r.rallyAgainst}`, center, midY);
          break;
        case 'rpd':
          ctx.textAlign = 'center';
          ctx.font = `700 13px ${fontMono}`;
          ctx.fillStyle = r.rallyDiff > 0 ? palette.teal : r.rallyDiff < 0 ? palette.red : palette.muted;
          ctx.fillText(formatSigned(r.rallyDiff), center, midY);
          break;
        case 'avg':
          ctx.textAlign = 'center';
          ctx.font = `600 12px ${fontMono}`;
          ctx.fillStyle = r.avgRallyDiff > 0 ? palette.teal : r.avgRallyDiff < 0 ? palette.red : palette.muted;
          ctx.fillText(r.avgRallyDiff > 0 ? `+${r.avgRallyDiff.toFixed(1)}` : r.avgRallyDiff.toFixed(1), center, midY);
          break;
        case 'ptShare':
          ctx.textAlign = 'center';
          ctx.font = `700 12px ${fontMono}`;
          ctx.fillStyle = palette.blue;
          ctx.fillText(`${(r.pointSharePct ?? 50).toFixed(1)}%`, center, midY);
          break;
        case 'lift': {
          const lift = r.chemistryLift ?? 0;
          ctx.textAlign = 'center';
          ctx.font = `700 12px ${fontMono}`;
          ctx.fillStyle = lift > 0 ? palette.purple : lift < 0 ? palette.red : palette.muted;
          ctx.fillText(lift > 0 ? `+${lift}` : `${lift}`, center, midY);
          break;
        }
        case 'sweeps':
          ctx.textAlign = 'center';
          ctx.font = `700 12px ${fontMono}`;
          ctx.fillStyle = r.cleanSweeps > 0 ? palette.amber : palette.subtle;
          ctx.fillText(`${r.cleanSweeps}`, center, midY);
          break;
        case 'clutch':
          ctx.textAlign = 'center';
          ctx.font = `700 12px ${fontMono}`;
          ctx.fillStyle = r.clutchWins > 0 ? palette.purple : palette.subtle;
          ctx.fillText(`${r.clutchWins}`, center, midY);
          break;
        case 'streak':
          ctx.textAlign = 'center';
          ctx.font = `800 11px ${fontMono}`;
          ctx.fillStyle = r.streakType === 'W' ? palette.green : r.streakType === 'L' ? palette.red : palette.subtle;
          ctx.fillText(r.streakLabel, center, midY);
          break;
        case 'form': {
          const pill = 18;
          const gap = 3;
          const tw = r.last5.length * pill + Math.max(0, r.last5.length - 1) * gap;
          let fx = center - tw / 2;
          r.last5.forEach(res => {
            drawRoundedRect(ctx, fx, midY - pill / 2, pill, pill, 4);
            ctx.fillStyle = res === 'W' ? palette.greenBg : res === 'L' ? palette.redBg : palette.amberBg;
            ctx.fill();
            ctx.font = `800 9.5px ${fontMono}`;
            ctx.fillStyle = res === 'W' ? palette.green : res === 'L' ? palette.red : palette.amber;
            ctx.textAlign = 'center';
            ctx.fillText(res, fx + pill / 2, midY + 0.5);
            fx += pill + gap;
          });
          break;
        }
        case 'synergy': {
          const barW = 52;
          const bx = x + 12;
          drawRoundedRect(ctx, bx, midY - 4, barW, 8, 4);
          ctx.fillStyle = isPrint ? '#E2E8F0' : '#2A2B2F';
          ctx.fill();
          drawRoundedRect(ctx, bx, midY - 4, Math.max(4, (r.synergyRating / 100) * barW), 8, 4);
          ctx.fillStyle = palette.accent;
          ctx.fill();
          ctx.textAlign = 'left';
          ctx.font = `800 12px ${fontMono}`;
          ctx.fillStyle = palette.amber;
          ctx.fillText(`${r.synergyRating}`, bx + barW + 8, midY);
          break;
        }
      }
      x += col.width;
    });

    ctx.fillStyle = palette.border;
    ctx.fillRect(padX, ry + rowHeight - 1, tableWidth, 1);
    ry += rowHeight;
  });

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(padX, ry, tableWidth, legendH);
  ctx.font = `500 11px ${fontMono}`;
  ctx.fillStyle = palette.subtle;
  ctx.textAlign = 'left';
  ctx.fillText(
    'PT%: Won Rallies / Total  •  LIFT: Boost vs Other Partners  •  ★: Mutual Best Partner  •  SWP: Clean Sweep  •  CLT: Clutch Win  •  SYNERGY: 0-100',
    padX + 16,
    ry + legendH / 2
  );

  ctx.restore();
  drawRoundedRect(ctx, padX, y, tableWidth, tableH, 12);
  ctx.strokeStyle = isPrint ? palette.strongBorder : palette.border;
  ctx.lineWidth = isPrint ? 1.5 : 1;
  ctx.stroke();

  ctx.font = `600 11px ${fontMono}`;
  ctx.fillStyle = palette.subtle;
  ctx.textAlign = 'left';
  ctx.fillText('Generated by Tournament Hero  •  Partnership Analytics', padX, y + tableH + 22);
  ctx.textAlign = 'right';
  ctx.fillText(`${rows.length} Duos`, canvasWidth - padX, y + tableH + 22);

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    fileName: `${sanitizeFileName(tournamentName)}-partnerships.png`,
    width: canvas.width,
    height: canvas.height,
  };
}

export function formatPartnershipsAsText(rows: PartnershipExportRow[], tournamentName: string): string {
  const lines = [`🤝 ${tournamentName.toUpperCase()} — BEST PARTNERSHIPS`];
  lines.push('────────────────────────────────');
  rows.forEach(r => {
    const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`;
    lines.push(`${medal} [${r.tier}] ${r.p1Name} + ${r.p2Name} — Synergy ${r.synergyRating}/100`);
    lines.push(
      `   ${r.wins}W-${r.losses}L (${r.winRate}%) | Sets:${r.setsFor}-${r.setsAgainst} | RPD:${formatSigned(r.rallyDiff)} (Avg ${r.avgRallyDiff > 0 ? `+${r.avgRallyDiff.toFixed(1)}` : r.avgRallyDiff.toFixed(1)}) | Sweeps:${r.cleanSweeps} Clutch:${r.clutchWins}`
    );
  });
  lines.push('────────────────────────────────');
  lines.push('Shared via Tournament Hero');
  return lines.join('\n');
}

export function formatPartnershipsAsTSV(rows: PartnershipExportRow[], tournamentName: string): string {
  const headers = ['Rank', 'Tier', 'Duo', 'P', 'W', 'L', 'Win%', 'Sets', 'Rally', 'RPD', 'Avg RPD', 'Sweeps', 'Clutch', 'Streak', 'Form', 'Synergy'];
  const body = rows.map(r =>
    [
      r.rank,
      r.tier,
      `${r.p1Name} + ${r.p2Name}`,
      r.played,
      r.wins,
      r.losses,
      `${r.winRate}%`,
      `${r.setsFor}-${r.setsAgainst}`,
      `${r.rallyFor}-${r.rallyAgainst}`,
      formatSigned(r.rallyDiff),
      r.avgRallyDiff.toFixed(1),
      r.cleanSweeps,
      r.clutchWins,
      r.streakLabel,
      r.last5.join(''),
      r.synergyRating,
    ].join('\t')
  );
  return [`${tournamentName} - Partnership Synergy`, headers.join('\t'), ...body].join('\n');
}

export function downloadPartnershipsExcel(rows: PartnershipExportRow[], tournamentName: string): string {
  const wb = XLSX.utils.book_new();
  const data = rows.map(r => ({
    Rank: r.rank,
    Tier: r.tier,
    'Partnership Duo': `${r.p1Name} + ${r.p2Name}`,
    Played: r.played,
    Pending: r.pending,
    Wins: r.wins,
    Losses: r.losses,
    Draws: r.draws,
    'Win %': `${r.winRate}%`,
    'Sets (W-L)': `${r.setsFor}-${r.setsAgainst}`,
    'Set Diff': r.setDiff,
    'Set Ratio': r.setRatio,
    'Rally (F-A)': `${r.rallyFor}-${r.rallyAgainst}`,
    'Rally Diff': r.rallyDiff,
    'Rally Ratio': r.rallyRatio,
    'Avg RPD': Number(r.avgRallyDiff.toFixed(2)),
    'Clean Sweeps': r.cleanSweeps,
    'Clutch Wins': r.clutchWins,
    'Close Losses': r.closeLosses,
    Streak: r.streakLabel,
    'Last 5': r.last5.join(' '),
    'Synergy Score': r.synergyRating,
    'Score Breakdown': r.synergyBreakdown,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Partnerships');
  const fileName = `${sanitizeFileName(tournamentName)}-partnerships.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

// ==================== ZERO-CROP PODIUM POSTER RENDERER ====================

export async function renderPodiumPosterBlob(
  topPlayers: PodiumPosterPlayer[],
  awards: PodiumPosterAward[],
  meta: {
    tournamentName: string;
    sport: string;
    totalMatches: number;
    totalRallyPoints: number;
    avgRallyPerMatch: string;
    generatedAtLabel: string;
  },
  theme: 'epic' | 'print',
  doublesSection?: PodiumPosterDoublesSection
): Promise<PosterRenderResult> {
  const isPrint = theme === 'print';
  const palette = getThemePalette(isPrint);
  const canvasWidth = 1120;
  const hasAwards = awards.length > 0;
  const hasDoubles = Boolean(doublesSection && doublesSection.duos.length > 0);
  const bestDuo = hasDoubles ? doublesSection!.duos[0] : undefined;
  const otherDuos = hasDoubles ? doublesSection!.duos.slice(1, 5) : [];
  const standingRows = doublesSection?.standings ? doublesSection.standings.slice(0, 24) : [];
  const hasStandingRows = standingRows.length > 0;
  const matchRows = !hasStandingRows && doublesSection?.matches ? doublesSection.matches.slice(0, 20) : [];
  const hasMatchRows = matchRows.length > 0;

  let doublesHeight = 0;
  if (hasDoubles && bestDuo) {
    doublesHeight += 42; // section header
    doublesHeight += 176; // #1 Hero Duo Spotlight
    if (otherDuos.length > 0) {
      const otherRows = Math.ceil(otherDuos.length / 2);
      doublesHeight += 16 + otherRows * 74 + (otherRows - 1) * 12;
    }
  }
  if (hasStandingRows) {
    doublesHeight += 46; // standings table heading
    doublesHeight += 38; // table header row
    doublesHeight += standingRows.length * 46 + 18;
  } else if (hasMatchRows) {
    doublesHeight += 46; // match table heading
    doublesHeight += 36; // table header row
    const hasDetailsCount = matchRows.filter(m => Boolean(m.setsDetail)).length;
    doublesHeight += matchRows.length * 40 + hasDetailsCount * 12 + 12;
  }
  if (doublesHeight > 0) {
    doublesHeight += 28; // bottom breathing room before awards/summary
  }

  const canvasHeight = (hasAwards ? 860 : 730) + doublesHeight;

  const fontDisplay = '"Space Grotesk", "Outfit", "Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const fontSans = '"Outfit", "Inter", system-ui, sans-serif';

  await waitForFonts();

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth * 2;
  canvas.height = canvasHeight * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(2, 2);

  // Background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (!isPrint) {
    const g1 = ctx.createRadialGradient(220, 120, 20, 220, 120, 420);
    g1.addColorStop(0, 'rgba(234,179,8,0.16)');
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const g2 = ctx.createRadialGradient(900, 650, 20, 900, 650, 420);
    g2.addColorStop(0, 'rgba(242,125,38,0.16)');
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, canvasWidth, 8);

  // Header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 12px ${fontMono}`;
  ctx.fillStyle = palette.accent;
  ctx.fillText(`TOURNAMENT HERO  •  HALL OF FAME  •  ${meta.sport.toUpperCase()}`, canvasWidth / 2, 48);

  ctx.font = `900 44px ${fontDisplay}`;
  ctx.fillStyle = palette.text;
  ctx.fillText(truncateText(ctx, meta.tournamentName.toUpperCase(), canvasWidth - 100), canvasWidth / 2, 92);

  ctx.font = `500 13px ${fontMono}`;
  ctx.fillStyle = palette.muted;
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), canvasWidth / 2, 126);

  // Helper: shrinks font smoothly to fit maxWidth; wraps into 2 balanced lines if still long
  const drawAutoFitName = (
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    weight: number,
    maxSize: number,
    minSize: number,
    fontFamily: string,
    align: CanvasTextAlign = 'center',
    maxLines: 1 | 2 = 2
  ) => {
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    let size = maxSize;
    while (size >= minSize) {
      ctx.font = `${weight} ${size}px ${fontFamily}`;
      if (ctx.measureText(text).width <= maxWidth) {
        ctx.fillText(text, x, y);
        return { lines: 1, fontSize: size };
      }
      size -= 1;
    }

    if (maxLines === 2) {
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        let bestSplit = 1;
        let bestDiff = Infinity;
        for (let s = 1; s < words.length; s++) {
          const l1 = words.slice(0, s).join(' ');
          const l2 = words.slice(s).join(' ');
          const diff = Math.abs(l1.length - l2.length);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestSplit = s;
          }
        }
        const line1 = words.slice(0, bestSplit).join(' ');
        const line2 = words.slice(bestSplit).join(' ');
        let wrapSize = Math.min(maxSize - 2, Math.max(minSize, maxSize - 5));
        while (wrapSize >= minSize) {
          ctx.font = `${weight} ${wrapSize}px ${fontFamily}`;
          if (
            ctx.measureText(line1).width <= maxWidth &&
            ctx.measureText(line2).width <= maxWidth
          ) {
            break;
          }
          wrapSize -= 1;
        }
        ctx.font = `${weight} ${wrapSize}px ${fontFamily}`;
        const lineGap = wrapSize * 1.18;
        ctx.fillText(truncateText(ctx, line1, maxWidth), x, y - lineGap / 2);
        ctx.fillText(truncateText(ctx, line2, maxWidth), x, y + lineGap / 2);
        return { lines: 2, fontSize: wrapSize };
      }
    }

    ctx.font = `${weight} ${minSize}px ${fontFamily}`;
    ctx.fillText(truncateText(ctx, text, maxWidth), x, y);
    return { lines: 1, fontSize: minSize };
  };

  // Preload portraits
  const slots = [
    { player: topPlayers[1], rankLabel: '2ND PLACE', badgeColor: '#94A3B8', x: 200, pedY: 360, pedH: 215, w: 280, avatarR: 54 },
    { player: topPlayers[0], rankLabel: 'CHAMPION', badgeColor: '#EAB308', x: 560, pedY: 310, pedH: 265, w: 320, avatarR: 66 },
    { player: topPlayers[2], rankLabel: '3RD PLACE', badgeColor: '#D97706', x: 920, pedY: 390, pedH: 185, w: 280, avatarR: 50 },
  ];

  const loadedImgs = await Promise.all(slots.map(s => (s.player?.image ? loadImage(s.player.image) : Promise.resolve(null))));

  slots.forEach((slot, i) => {
    const p = slot.player;
    if (!p) return;

    const px = slot.x - slot.w / 2;
    const avatarY = slot.pedY - 76;

    // Pedestal card
    drawRoundedRect(ctx, px, slot.pedY, slot.w, slot.pedH, 20);
    ctx.fillStyle = isPrint ? '#F8FAFC' : '#151619';
    ctx.fill();
    ctx.strokeStyle = slot.badgeColor;
    ctx.lineWidth = i === 1 ? 3 : 2;
    ctx.stroke();

    // Giant watermark rank
    ctx.font = `900 84px ${fontDisplay}`;
    ctx.fillStyle = isPrint ? 'rgba(15,23,42,0.05)' : 'rgba(255,255,255,0.04)';
    ctx.textAlign = 'right';
    ctx.fillText(`#${p.rank}`, px + slot.w - 16, slot.pedY + slot.pedH - 36);

    // Avatar circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(slot.x, avatarY, slot.avatarR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = isPrint ? '#E2E8F0' : '#0A0A0A';
    ctx.fill();
    ctx.clip();

    const img = loadedImgs[i];
    if (img) {
      const ratio = Math.max((slot.avatarR * 2) / img.width, (slot.avatarR * 2) / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, slot.x - dw / 2, avatarY - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = palette.accent;
      ctx.font = `900 ${i === 1 ? 44 : 36}px ${fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.fillText(p.name.charAt(0).toUpperCase(), slot.x, avatarY + 2);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(slot.x, avatarY, slot.avatarR, 0, Math.PI * 2);
    ctx.strokeStyle = slot.badgeColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Rank Ribbon
    const rw = 112;
    const rh = 24;
    drawRoundedRect(ctx, slot.x - rw / 2, avatarY + slot.avatarR - 12, rw, rh, 12);
    ctx.fillStyle = slot.badgeColor;
    ctx.fill();
    ctx.font = `800 10px ${fontMono}`;
    ctx.fillStyle = i === 2 ? '#FFFFFF' : '#0F172A';
    ctx.textAlign = 'center';
    ctx.fillText(slot.rankLabel, slot.x, avatarY + slot.avatarR);

    // Auto-sized (and 2-line wrapped if very long) name inside pedestal
    ctx.fillStyle = palette.text;
    const nameResult = drawAutoFitName(
      p.name.toUpperCase(),
      slot.x,
      slot.pedY + 40,
      slot.w - 30,
      900,
      i === 1 ? 23 : 19,
      11,
      fontDisplay,
      'center',
      2
    );

    if (p.group) {
      ctx.textAlign = 'center';
      ctx.font = `700 10px ${fontMono}`;
      ctx.fillStyle = palette.accent;
      ctx.fillText(
        truncateText(ctx, p.group.toUpperCase(), slot.w - 40),
        slot.x,
        slot.pedY + (nameResult.lines === 2 ? 68 : 62)
      );
    }

    // Mini stats grid at bottom of pedestal
    const gx = px + 16;
    const gw = slot.w - 32;
    const gh = 86;
    const gy = slot.pedY + slot.pedH - gh - 16;
    drawRoundedRect(ctx, gx, gy, gw, gh, 12);
    ctx.fillStyle = isPrint ? '#FFFFFF' : '#0A0A0A';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const miniItems = [
      { l: 'MP', v: `${p.score}`, c: palette.accent },
      { l: 'W-L', v: `${p.wins}-${p.losses}`, c: palette.green },
      { l: 'WIN%', v: `${p.winRate}%`, c: palette.text },
      { l: 'SD', v: formatSigned(p.pointsDiff), c: palette.amber },
      { l: 'RPD', v: formatSigned(p.rallyPointsDiff), c: palette.teal },
      { l: 'STK', v: `${p.maxStreak}`, c: palette.purple },
    ];
    miniItems.forEach((mi, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cellW = gw / 3;
      const mx = gx + col * cellW + cellW / 2;
      const my = gy + row * 43 + 14;
      ctx.textAlign = 'center';
      ctx.font = `700 9px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(mi.l, mx, my);
      ctx.font = `800 14px ${fontMono}`;
      ctx.fillStyle = mi.c;
      ctx.fillText(mi.v, mx, my + 16);
    });
  });

  // Special Awards Row or American Doubles Spotlight + Match Table
  let nextY = 602;

  if (hasDoubles && bestDuo) {
    const duoImagesToLoad: (string | undefined)[] = [bestDuo.p1Image, bestDuo.p2Image];
    otherDuos.forEach(d => {
      duoImagesToLoad.push(d.p1Image, d.p2Image);
    });
    const loadedDuoImgs = await Promise.all(
      duoImagesToLoad.map(src => (src ? loadImage(src) : Promise.resolve(null)))
    );

    const drawCircularAvatar = (
      img: HTMLImageElement | null,
      cx: number,
      cy: number,
      r: number,
      fallbackLetter: string,
      strokeColor: string,
      strokeW: number
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = isPrint ? '#E2E8F0' : '#0A0A0A';
      ctx.fill();
      ctx.clip();
      if (img) {
        const ratio = Math.max((r * 2) / img.width, (r * 2) / img.height);
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
      } else {
        ctx.fillStyle = isPrint ? '#475569' : '#F27D26';
        ctx.font = `900 ${Math.round(r * 0.85)}px ${fontDisplay}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fallbackLetter.toUpperCase(), cx, cy + 1);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    };

    // Section Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 11px ${fontMono}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(
      `AMERICAN DOUBLES SHOWCASE  •  BEST PERFORMING DUOS  •  ${doublesSection!.rankingModeLabel.toUpperCase()}`,
      canvasWidth / 2,
      nextY + 14
    );
    nextY += 38;

    // #1 Champion Duo Spotlight Card
    const cardX = 48;
    const cardW = canvasWidth - 96;
    const cardH = 164;
    drawRoundedRect(ctx, cardX, nextY, cardW, cardH, 20);
    if (!isPrint) {
      const heroGrad = ctx.createLinearGradient(cardX, nextY, cardX + cardW, nextY + cardH);
      heroGrad.addColorStop(0, 'rgba(234,179,8,0.18)');
      heroGrad.addColorStop(0.5, '#151619');
      heroGrad.addColorStop(1, 'rgba(242,125,38,0.16)');
      ctx.fillStyle = heroGrad;
    } else {
      ctx.fillStyle = '#FFFBEB';
    }
    ctx.fill();
    ctx.strokeStyle = isPrint ? '#D97706' : 'rgba(234,179,8,0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Dual portraits on the left
    const avR = 44;
    const avY = nextY + cardH / 2;
    const av1X = cardX + 78;
    const av2X = av1X + 94;
    drawCircularAvatar(loadedDuoImgs[0], av1X, avY, avR, bestDuo.p1Name.charAt(0), '#EAB308', 3.5);
    drawCircularAvatar(loadedDuoImgs[1], av2X, avY, avR, bestDuo.p2Name.charAt(0), '#EAB308', 3.5);

    // Connector '+' badge between portraits
    const plusX = (av1X + av2X) / 2;
    ctx.beginPath();
    ctx.arc(plusX, avY, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#EAB308';
    ctx.fill();
    ctx.strokeStyle = isPrint ? '#FFFBEB' : '#151619';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = `900 18px ${fontDisplay}`;
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', plusX, avY + 1);

    // Center identity block
    const infoX = av2X + avR + 30;
    const statsW = 356;
    const infoMaxW = cardX + cardW - statsW - 26 - infoX;

    ctx.textAlign = 'left';
    ctx.font = `800 11px ${fontMono}`;
    ctx.fillStyle = isPrint ? '#B45309' : '#FACC15';
    ctx.fillText(
      `#1 CHAMPION DUO${bestDuo.isMutualBest ? '  •  MUTUAL BEST' : ''}`,
      infoX,
      nextY + 42
    );

    ctx.fillStyle = palette.text;
    drawAutoFitName(
      `${bestDuo.p1Name} + ${bestDuo.p2Name}`.toUpperCase(),
      infoX,
      nextY + 84,
      infoMaxW,
      900,
      26,
      13,
      fontDisplay,
      'left',
      2
    );

    ctx.textAlign = 'left';
    ctx.font = `600 11px ${fontMono}`;
    ctx.fillStyle = palette.muted;
    const metaLineParts = [`SYNERGY ${bestDuo.synergyRating}/100`];
    if (bestDuo.chemistryLift !== undefined) {
      metaLineParts.push(`LIFT ${formatSigned(bestDuo.chemistryLift)}`);
    }
    if (bestDuo.pointSharePct !== undefined) {
      metaLineParts.push(`PT SHARE ${bestDuo.pointSharePct.toFixed(1)}%`);
    }
    ctx.fillText(truncateText(ctx, metaLineParts.join('  ·  '), infoMaxW), infoX, nextY + 128);

    // Right 4-metric divider strip
    const sx0 = cardX + cardW - statsW - 18;
    const sy0 = nextY + 26;
    const sh = cardH - 52;
    drawRoundedRect(ctx, sx0, sy0, statsW, sh, 14);
    ctx.fillStyle = isPrint ? '#FFFFFF' : '#0A0A0A';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const duoKpis = [
      { l: 'W-L', v: `${bestDuo.wins}-${bestDuo.losses}`, sub: `${bestDuo.winRate}% WR`, c: palette.green },
      { l: 'SETS', v: `${bestDuo.setsFor}-${bestDuo.setsAgainst}`, sub: `SD ${formatSigned(bestDuo.setDiff)}`, c: palette.text },
      { l: 'RALLY DIFF', v: formatSigned(bestDuo.rallyDiff), sub: `${bestDuo.rallyFor}-${bestDuo.rallyAgainst}`, c: palette.teal },
      { l: 'SYNERGY', v: `${bestDuo.synergyRating}`, sub: 'OUT OF 100', c: palette.amber },
    ];
    const dw = statsW / 4;
    duoKpis.forEach((kpi, idx) => {
      const kx = sx0 + idx * dw + dw / 2;
      if (idx > 0) {
        ctx.fillStyle = palette.border;
        ctx.fillRect(sx0 + idx * dw, sy0 + 18, 1, sh - 36);
      }
      ctx.textAlign = 'center';
      ctx.font = `700 9px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(kpi.l, kx, sy0 + 26);
      ctx.font = `900 20px ${fontMono}`;
      ctx.fillStyle = kpi.c;
      ctx.fillText(kpi.v, kx, sy0 + 58);
      ctx.font = `600 9px ${fontMono}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(kpi.sub, kx, sy0 + 86);
    });

    nextY += cardH + 16;

    // Secondary Duos (#2 - #5)
    if (otherDuos.length > 0) {
      const gap = 14;
      const colW = (cardW - gap) / 2;
      otherDuos.forEach((duo, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const dx = cardX + col * (colW + gap);
        const dy = nextY + row * 86;
        drawRoundedRect(ctx, dx, dy, colW, 74, 14);
        ctx.fillStyle = isPrint ? '#F8FAFC' : '#151619';
        ctx.fill();
        ctx.strokeStyle = idx === 0 ? (isPrint ? '#94A3B8' : 'rgba(148,163,184,0.45)') : palette.border;
        ctx.lineWidth = idx === 0 ? 1.5 : 1;
        ctx.stroke();

        const imgBaseIdx = 2 + idx * 2;
        drawCircularAvatar(loadedDuoImgs[imgBaseIdx], dx + 34, dy + 37, 20, duo.p1Name.charAt(0), idx === 0 ? '#94A3B8' : palette.border, 2);
        drawCircularAvatar(loadedDuoImgs[imgBaseIdx + 1], dx + 62, dy + 37, 20, duo.p2Name.charAt(0), idx === 0 ? '#94A3B8' : palette.border, 2);

        const tx = dx + 96;
        const tMaxW = colW - 110;
        ctx.textAlign = 'left';
        ctx.font = `800 9.5px ${fontMono}`;
        ctx.fillStyle = idx === 0 ? (isPrint ? '#475569' : '#CBD5E1') : palette.subtle;
        ctx.fillText(
          `#${duo.rank} ${idx === 0 ? 'RUNNER-UP DUO' : 'PAIRING'}`,
          tx,
          dy + 19
        );

        ctx.fillStyle = palette.text;
        drawAutoFitName(
          `${duo.p1Name} + ${duo.p2Name}`.toUpperCase(),
          tx,
          dy + 38,
          tMaxW,
          800,
          14,
          10,
          fontDisplay,
          'left',
          1
        );

        ctx.textAlign = 'left';
        ctx.font = `600 10px ${fontMono}`;
        ctx.fillStyle = palette.muted;
        ctx.fillText(
          truncateText(
            ctx,
            `${duo.wins}W-${duo.losses}L (${duo.winRate}%) · Sets ${duo.setsFor}-${duo.setsAgainst} · RPD ${formatSigned(duo.rallyDiff)} · Syn ${duo.synergyRating}`,
            tMaxW
          ),
          tx,
          dy + 57
        );
      });
      const otherRows = Math.ceil(otherDuos.length / 2);
      nextY += otherRows * 74 + (otherRows - 1) * 12 + 22;
    }
  }

  // Essential Standings Table (matching StandingsView order & core columns)
  if (hasStandingRows) {
    const tx = 48;
    const tw = canvasWidth - 96;
    const hasAnyDraws = standingRows.some(r => r.draws > 0);
    const loadedStandingImgs = await Promise.all(
      standingRows.map(r => (r.image ? loadImage(r.image) : Promise.resolve(null)))
    );

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 11px ${fontMono}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText('STANDINGS TABLE', tx, nextY + 12);
    ctx.textAlign = 'right';
    ctx.font = `600 10px ${fontMono}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText(`${standingRows.length} PLAYERS`, tx + tw, nextY + 12);
    nextY += 28;

    const cols = [
      { label: 'RANK', x: tx + 14, w: 56, align: 'center' as CanvasTextAlign },
      { label: 'PLAYER', x: tx + 78, w: 320, align: 'left' as CanvasTextAlign },
      { label: 'P', x: tx + 404, w: 52, align: 'center' as CanvasTextAlign },
      { label: hasAnyDraws ? 'W-L-D' : 'W-L', x: tx + 462, w: 86, align: 'center' as CanvasTextAlign },
      { label: 'WIN%', x: tx + 554, w: 72, align: 'center' as CanvasTextAlign },
      { label: 'MP', x: tx + 632, w: 68, align: 'center' as CanvasTextAlign },
      { label: 'SETS', x: tx + 706, w: 88, align: 'center' as CanvasTextAlign },
      { label: 'SD', x: tx + 800, w: 76, align: 'center' as CanvasTextAlign },
      { label: 'RPD', x: tx + 882, w: tw - 896, align: 'right' as CanvasTextAlign },
    ];

    // Table Header
    drawRoundedRect(ctx, tx, nextY, tw, 36, 10);
    ctx.fillStyle = isPrint ? '#F1F5F9' : '#1A1C21';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `800 10px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    cols.forEach(c => {
      ctx.textAlign = c.align;
      const cx = c.align === 'center' ? c.x + c.w / 2 : c.align === 'right' ? c.x + c.w : c.x;
      ctx.fillText(c.label, cx, nextY + 18);
    });
    nextY += 40;

    standingRows.forEach((sr, idx) => {
      const rh = 46;
      if (idx % 2 === 1) {
        drawRoundedRect(ctx, tx, nextY, tw, rh, 6);
        ctx.fillStyle = isPrint ? '#F8FAFC' : 'rgba(255,255,255,0.025)';
        ctx.fill();
      }
      ctx.fillStyle = palette.border;
      ctx.fillRect(tx + 8, nextY + rh - 1, tw - 16, 1);

      const midY = nextY + rh / 2;

      // Rank Badge
      const badgeColor =
        sr.rank === 1
          ? '#EAB308'
          : sr.rank === 2
            ? '#94A3B8'
            : sr.rank === 3
              ? '#D97706'
              : palette.border;
      const badgeBg =
        sr.rank === 1
          ? isPrint ? '#FEF9C3' : 'rgba(234,179,8,0.16)'
          : sr.rank === 2
            ? isPrint ? '#E2E8F0' : 'rgba(148,163,184,0.16)'
            : sr.rank === 3
              ? isPrint ? '#FFEDD5' : 'rgba(217,119,6,0.18)'
              : isPrint ? '#F1F5F9' : '#0A0A0A';
      const badgeText =
        sr.rank === 1
          ? isPrint ? '#854D0E' : '#FDE047'
          : sr.rank === 2
            ? isPrint ? '#334155' : '#E2E8F0'
            : sr.rank === 3
              ? isPrint ? '#9A3412' : '#FDBA74'
              : palette.muted;
      const bx = cols[0].x + cols[0].w / 2 - 17;
      drawRoundedRect(ctx, bx, midY - 12, 34, 24, 7);
      ctx.fillStyle = badgeBg;
      ctx.fill();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 11px ${fontMono}`;
      ctx.fillStyle = badgeText;
      ctx.fillText(`#${sr.rank}`, cols[0].x + cols[0].w / 2, midY + 0.5);

      // Player avatar + name
      const avCx = cols[1].x + 15;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avCx, midY, 14, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = isPrint ? '#E2E8F0' : '#0A0A0A';
      ctx.fill();
      ctx.clip();
      const sImg = loadedStandingImgs[idx];
      if (sImg) {
        const ratio = Math.max(28 / sImg.width, 28 / sImg.height);
        ctx.drawImage(sImg, avCx - (sImg.width * ratio) / 2, midY - (sImg.height * ratio) / 2, sImg.width * ratio, sImg.height * ratio);
      } else {
        ctx.fillStyle = palette.accent;
        ctx.font = `900 12px ${fontDisplay}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sr.name.charAt(0).toUpperCase(), avCx, midY + 0.5);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(avCx, midY, 14, 0, Math.PI * 2);
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = sr.rank <= 3 ? 1.5 : 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `800 12.5px ${fontSans}`;
      ctx.fillStyle = palette.text;
      if (sr.group) {
        ctx.fillText(truncateText(ctx, sr.name, cols[1].w - 46), cols[1].x + 38, midY - 6);
        ctx.font = `700 9px ${fontMono}`;
        ctx.fillStyle = palette.accent;
        ctx.fillText(truncateText(ctx, sr.group.toUpperCase(), cols[1].w - 46), cols[1].x + 38, midY + 9);
      } else {
        ctx.fillText(truncateText(ctx, sr.name, cols[1].w - 46), cols[1].x + 38, midY + 0.5);
      }

      // P
      ctx.textAlign = 'center';
      ctx.font = `700 12px ${fontMono}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(`${sr.played}`, cols[2].x + cols[2].w / 2, midY + 0.5);

      // W-L(-D)
      ctx.font = `800 12px ${fontMono}`;
      ctx.fillStyle = palette.green;
      const wlText = hasAnyDraws ? `${sr.wins}-${sr.losses}-${sr.draws}` : `${sr.wins}-${sr.losses}`;
      ctx.fillText(wlText, cols[3].x + cols[3].w / 2, midY + 0.5);

      // Win%
      ctx.font = `700 11.5px ${fontMono}`;
      ctx.fillStyle = palette.text;
      ctx.fillText(`${sr.winRate}%`, cols[4].x + cols[4].w / 2, midY + 0.5);

      // MP
      ctx.font = `900 13px ${fontMono}`;
      ctx.fillStyle = palette.accent;
      ctx.fillText(`${sr.score}`, cols[5].x + cols[5].w / 2, midY + 0.5);

      // Sets
      ctx.font = `700 11.5px ${fontMono}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(`${sr.setsFor}-${sr.setsAgainst}`, cols[6].x + cols[6].w / 2, midY + 0.5);

      // SD
      ctx.font = `800 12px ${fontMono}`;
      ctx.fillStyle = sr.setDiff > 0 ? palette.green : sr.setDiff < 0 ? palette.red : palette.muted;
      ctx.fillText(formatSigned(sr.setDiff), cols[7].x + cols[7].w / 2, midY + 0.5);

      // RPD + RF-RA
      ctx.textAlign = 'right';
      ctx.font = `800 12px ${fontMono}`;
      ctx.fillStyle = sr.rallyDiff > 0 ? palette.teal : sr.rallyDiff < 0 ? palette.red : palette.muted;
      ctx.fillText(formatSigned(sr.rallyDiff), cols[8].x + cols[8].w, midY - 6);
      ctx.font = `500 9.5px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(`${sr.rallyFor}-${sr.rallyAgainst}`, cols[8].x + cols[8].w, midY + 9);

      nextY += rh;
    });
    nextY += 26;
  } else if (hasMatchRows) {
    // Essential Match Summary Table (legacy fallback)
    const tx = 48;
    const tw = canvasWidth - 96;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 11px ${fontMono}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText('MATCH SUMMARY', tx, nextY + 12);
    ctx.textAlign = 'right';
    ctx.font = `600 10px ${fontMono}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText(`${matchRows.length} MATCHES`, tx + tw, nextY + 12);
    nextY += 28;

    const cols = [
      { label: '#', x: tx + 14, w: 72, align: 'left' as CanvasTextAlign },
      { label: hasDoubles ? 'MATCHUP (PAIR vs PAIR)' : 'MATCHUP', x: tx + 90, w: 410, align: 'left' as CanvasTextAlign },
      { label: 'SETS', x: tx + 510, w: 80, align: 'center' as CanvasTextAlign },
      { label: 'RALLY SCORE', x: tx + 596, w: 150, align: 'center' as CanvasTextAlign },
      { label: 'WINNER', x: tx + 754, w: tw - 768, align: 'right' as CanvasTextAlign },
    ];

    // Table Header
    drawRoundedRect(ctx, tx, nextY, tw, 36, 10);
    ctx.fillStyle = isPrint ? '#F1F5F9' : '#1A1C21';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `800 10px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    cols.forEach(c => {
      ctx.textAlign = c.align;
      const cx = c.align === 'center' ? c.x + c.w / 2 : c.align === 'right' ? c.x + c.w : c.x;
      ctx.fillText(c.label, cx, nextY + 18);
    });
    nextY += 40;

    matchRows.forEach((mr, idx) => {
      const rh = mr.setsDetail ? 52 : 40;
      if (idx % 2 === 1) {
        drawRoundedRect(ctx, tx, nextY, tw, rh, 6);
        ctx.fillStyle = isPrint ? '#F8FAFC' : 'rgba(255,255,255,0.025)';
        ctx.fill();
      }
      ctx.fillStyle = palette.border;
      ctx.fillRect(tx + 8, nextY + rh - 1, tw - 16, 1);

      const midY = nextY + (mr.setsDetail ? 20 : rh / 2);
      // # column
      ctx.textAlign = 'left';
      ctx.font = `700 10.5px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(mr.label, cols[0].x, midY);

      // Matchup column
      ctx.textAlign = 'left';
      ctx.font = `700 11.5px ${fontSans}`;
      ctx.fillStyle = mr.winnerTeam === 1 ? palette.accent : palette.text;
      const t1 = truncateText(ctx, mr.team1, 180);
      ctx.fillText(t1, cols[1].x, midY);
      const t1W = ctx.measureText(t1).width;
      ctx.font = `700 10px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(' vs ', cols[1].x + t1W, midY);
      const vsW = ctx.measureText(' vs ').width;
      ctx.font = `700 11.5px ${fontSans}`;
      ctx.fillStyle = mr.winnerTeam === 2 ? palette.accent : palette.text;
      ctx.fillText(truncateText(ctx, mr.team2, cols[1].w - t1W - vsW - 6), cols[1].x + t1W + vsW, midY);

      // Sets
      ctx.textAlign = 'center';
      ctx.font = `800 12px ${fontMono}`;
      ctx.fillStyle = mr.isPending ? palette.subtle : palette.text;
      ctx.fillText(mr.setsLabel, cols[2].x + cols[2].w / 2, midY);

      // Rally Score + optional set detail line
      ctx.textAlign = 'center';
      ctx.font = `700 11.5px ${fontMono}`;
      ctx.fillStyle = mr.isPending ? palette.subtle : palette.teal;
      ctx.fillText(mr.rallyLabel, cols[3].x + cols[3].w / 2, midY);
      if (mr.setsDetail) {
        ctx.font = `500 9.5px ${fontMono}`;
        ctx.fillStyle = palette.muted;
        ctx.fillText(truncateText(ctx, mr.setsDetail, cols[3].w + 20), cols[3].x + cols[3].w / 2, nextY + 38);
      }

      // Winner
      ctx.textAlign = 'right';
      ctx.font = `800 11px ${fontSans}`;
      ctx.fillStyle = mr.isPending ? palette.subtle : mr.winnerTeam === 0 ? palette.muted : palette.green;
      ctx.fillText(truncateText(ctx, mr.winnerLabel, cols[4].w), cols[4].x + cols[4].w, midY);

      nextY += rh;
    });
    nextY += 26;
  }

  if (hasAwards) {
    const awGap = 16;
    const awCount = Math.min(4, awards.length);
    const awW = (canvasWidth - 96 - awGap * (awCount - 1)) / awCount;
    awards.slice(0, awCount).forEach((aw, i) => {
      const ax = 48 + i * (awW + awGap);
      drawRoundedRect(ctx, ax, nextY, awW, 96, 14);
      ctx.fillStyle = isPrint ? '#F8FAFC' : '#151619';
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = aw.accent;
      ctx.fillRect(ax + 16, nextY + 14, 24, 3);

      ctx.textAlign = 'left';
      ctx.font = `700 10px ${fontMono}`;
      ctx.fillStyle = palette.subtle;
      ctx.fillText(aw.label.toUpperCase(), ax + 16, nextY + 29);

      ctx.fillStyle = palette.text;
      drawAutoFitName(aw.value, ax + 16, nextY + 53, awW - 32, 800, 17, 10.5, fontDisplay, 'left', 2);

      ctx.textAlign = 'left';
      ctx.font = `500 10.5px ${fontMono}`;
      ctx.fillStyle = aw.accent;
      ctx.fillText(truncateText(ctx, aw.sub, awW - 32), ax + 16, nextY + 79);
    });
    nextY += 124;
  }

  // Summary bar
  ctx.fillStyle = palette.border;
  ctx.fillRect(48, nextY, canvasWidth - 96, 1);
  nextY += 32;

  const summaries = [
    { l: 'COMPLETED MATCHES', v: `${meta.totalMatches}` },
    { l: 'TOTAL RALLY POINTS', v: `${meta.totalRallyPoints}` },
    { l: 'AVG POINTS / MATCH', v: meta.avgRallyPerMatch },
    { l: 'CHAMPION', v: topPlayers[0]?.name || '—' },
  ];
  const sw = (canvasWidth - 96) / summaries.length;
  summaries.forEach((sm, i) => {
    const sx = 48 + i * sw + sw / 2;
    ctx.textAlign = 'center';
    ctx.font = `700 10px ${fontMono}`;
    ctx.fillStyle = palette.subtle;
    ctx.fillText(sm.l, sx, nextY);
    ctx.fillStyle = i === 3 ? palette.accent : palette.text;
    drawAutoFitName(sm.v, sx, nextY + 26, sw - 20, 900, 22, 11, fontDisplay, 'center', 2);
  });

  ctx.font = `600 11px ${fontMono}`;
  ctx.fillStyle = palette.subtle;
  ctx.textAlign = 'center';
  ctx.fillText('Generated by Tournament Hero  •  Official Podium Poster', canvasWidth / 2, canvasHeight - 24);

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    fileName: `${sanitizeFileName(meta.tournamentName)}-podium.png`,
    width: canvas.width,
    height: canvas.height,
  };
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
