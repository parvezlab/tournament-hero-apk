import type {
  PodiumPosterAward,
  PodiumPosterDoublesSection,
  PodiumPosterPlayer,
  PodiumPosterStandingRow,
  PosterRenderResult,
} from './standingsExport';

export type PodiumTemplateId = 'arena' | 'editorial' | 'kinetic' | 'certificate' | 'swiss';

export interface PodiumTemplateMeta {
  id: PodiumTemplateId;
  name: string;
  nameBn: string;
  descBn: string;
  defaultTheme: 'epic' | 'print';
  swatchDark: [string, string, string];
  swatchPrint: [string, string, string];
}

export const PODIUM_TEMPLATES: PodiumTemplateMeta[] = [
  {
    id: 'arena',
    name: 'Arena Classic',
    nameBn: 'অ্যারেনা ক্লাসিক',
    descBn: 'চ্যাম্পিয়নশিপ গোল্ড পোডিয়াম স্টেজ',
    defaultTheme: 'epic',
    swatchDark: ['#0B0C10', '#EAB308', '#F27D26'],
    swatchPrint: ['#FFFFFF', '#0F172A', '#D97706'],
  },
  {
    id: 'editorial',
    name: 'Editorial Press',
    nameBn: 'এডিটোরিয়াল প্রেস',
    descBn: 'ম্যাগাজিন/ব্রডশিট স্টাইল, প্রিন্টের জন্য সেরা',
    defaultTheme: 'print',
    swatchDark: ['#141416', '#F5F0E6', '#DC2626'],
    swatchPrint: ['#FAF7F2', '#18181B', '#B91C1C'],
  },
  {
    id: 'kinetic',
    name: 'Kinetic Slash',
    nameBn: 'কাইনেটিক স্ল্যাশ',
    descBn: 'ডাইনামিক ই-স্পোর্টস ডায়াগোনাল লুক',
    defaultTheme: 'epic',
    swatchDark: ['#0B1120', '#22D3EE', '#F97316'],
    swatchPrint: ['#F8FAFC', '#0F172A', '#EA580C'],
  },
  {
    id: 'certificate',
    name: 'Royal Certificate',
    nameBn: 'রয়্যাল সার্টিফিকেট',
    descBn: 'ফ্রেম ও স্বাক্ষর লাইনসহ অফিশিয়াল সম্মাননা',
    defaultTheme: 'print',
    swatchDark: ['#0D1B35', '#E2C267', '#F8FAFC'],
    swatchPrint: ['#FFFDF5', '#10213E', '#B48A1E'],
  },
  {
    id: 'swiss',
    name: 'Swiss Minimal',
    nameBn: 'সুইস মিনিমাল',
    descBn: 'পরিষ্কার মডার্ন গ্রিড ও কম কালি খরচ',
    defaultTheme: 'print',
    swatchDark: ['#111315', '#F8FAFC', '#F27D26'],
    swatchPrint: ['#FFFFFF', '#111827', '#F27D26'],
  },
];

export const PODIUM_TEMPLATE_STORAGE_KEY = 'th_podium_template_v1';

export function loadSavedPodiumTemplate(): PodiumTemplateId {
  try {
    const raw = localStorage.getItem(PODIUM_TEMPLATE_STORAGE_KEY);
    if (raw && PODIUM_TEMPLATES.some(t => t.id === raw)) {
      return raw as PodiumTemplateId;
    }
  } catch {
    // ignore storage errors
  }
  return 'arena';
}

export function savePodiumTemplate(id: PodiumTemplateId): void {
  try {
    localStorage.setItem(PODIUM_TEMPLATE_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export interface PodiumTemplateRenderInput {
  topPlayers: PodiumPosterPlayer[];
  awards: PodiumPosterAward[];
  meta: {
    tournamentName: string;
    sport: string;
    totalMatches: number;
    totalRallyPoints: number;
    avgRallyPerMatch: string;
    generatedAtLabel: string;
  };
  theme: 'epic' | 'print';
  doublesSection?: PodiumPosterDoublesSection;
}

// Exact A4 portrait aspect ratio (210mm x 297mm) at crisp print scale
const A4_W = 1240;
const A4_H = 1754;
const EXPORT_SCALE = 2; // 2480 x 3508 px (~300 DPI A4)

const FONT_DISPLAY = '"Space Grotesk", "Outfit", "Inter", system-ui, sans-serif';
const FONT_SANS = '"Outfit", "Inter", system-ui, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const FONT_SERIF = '"Playfair Display", Georgia, Cambria, "Times New Roman", serif';

function fmtSigned(v: number): string {
  return v > 0 ? `+${v}` : `${v}`;
}

function sanitizeName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\p{L}\p{N}\-_ ]+/gu, '')
    .replace(/\s+/g, '_');
  return cleaned || 'tournament';
}

async function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise(resolve => setTimeout(resolve, 650)),
      ]);
    } catch {
      // ignore
    }
  }
}

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2200);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function chamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number
) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawAutoFitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  weight: number,
  maxSize: number,
  minSize: number,
  family: string,
  align: CanvasTextAlign = 'center',
  maxLines: 1 | 2 = 2
): { lines: number; fontSize: number } {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  let size = maxSize;
  while (size >= minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxW) {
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
      for (let i = 1; i < words.length; i++) {
        const l1 = words.slice(0, i).join(' ');
        const l2 = words.slice(i).join(' ');
        const diff = Math.abs(l1.length - l2.length);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = i;
        }
      }
      const line1 = words.slice(0, bestSplit).join(' ');
      const line2 = words.slice(bestSplit).join(' ');
      let wrapSize = Math.min(maxSize - 2, Math.max(minSize, maxSize - 5));
      while (wrapSize >= minSize) {
        ctx.font = `${weight} ${wrapSize}px ${family}`;
        if (ctx.measureText(line1).width <= maxW && ctx.measureText(line2).width <= maxW) {
          break;
        }
        wrapSize -= 1;
      }
      ctx.font = `${weight} ${wrapSize}px ${family}`;
      const gap = wrapSize * 1.15;
      ctx.fillText(truncateText(ctx, line1, maxW), x, y - gap / 2);
      ctx.fillText(truncateText(ctx, line2, maxW), x, y + gap / 2);
      return { lines: 2, fontSize: wrapSize };
    }
  }

  ctx.font = `${weight} ${minSize}px ${family}`;
  ctx.fillText(truncateText(ctx, text, maxW), x, y);
  return { lines: 1, fontSize: minSize };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const ratio = Math.max(w / img.width, h / img.height);
  const dw = img.width * ratio;
  const dh = img.height * ratio;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawCircleAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  r: number,
  letter: string,
  fillBg: string,
  letterColor: string,
  strokeColor: string,
  strokeW: number,
  family = FONT_DISPLAY
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = fillBg;
  ctx.fill();
  ctx.clip();
  if (img) {
    drawCoverImage(ctx, img, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = letterColor;
    ctx.font = `900 ${Math.round(r * 0.85)}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((letter || '?').toUpperCase(), cx, cy + 1);
  }
  ctx.restore();
  if (strokeW > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }
}

function drawRectAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  letter: string,
  fillBg: string,
  letterColor: string,
  strokeColor: string,
  strokeW: number,
  family = FONT_DISPLAY
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fillBg;
  ctx.fill();
  ctx.clip();
  if (img) {
    drawCoverImage(ctx, img, x, y, w, h);
  } else {
    ctx.fillStyle = letterColor;
    ctx.font = `900 ${Math.round(Math.min(w, h) * 0.42)}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((letter || '?').toUpperCase(), x + w / 2, y + h / 2 + 2);
  }
  ctx.restore();
  if (strokeW > 0) {
    roundRect(ctx, x, y, w, h, r);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }
}

interface TableTheme {
  headerBg: string;
  headerText: string;
  rowAltBg: string;
  border: string;
  text: string;
  muted: string;
  subtle: string;
  accent: string;
  green: string;
  teal: string;
  red: string;
  badge1: [string, string, string]; // bg, border, text
  badge2: [string, string, string];
  badge3: [string, string, string];
  badgeN: [string, string, string];
  avatarBg: string;
  radius: number;
  headerFont?: string;
}

function drawStandingsTable(
  ctx: CanvasRenderingContext2D,
  rows: PodiumPosterStandingRow[],
  imgs: (HTMLImageElement | null)[],
  x: number,
  y: number,
  w: number,
  maxH: number,
  t: TableTheme,
  titleLabel = 'OFFICIAL STANDINGS'
): number {
  if (rows.length === 0 || maxH < 90) return y;
  const hasDraws = rows.some(r => r.draws > 0);

  // Header label
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 12px ${FONT_MONO}`;
  ctx.fillStyle = t.accent;
  ctx.fillText(titleLabel, x, y + 12);
  ctx.textAlign = 'right';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = t.muted;
  ctx.fillText(`${rows.length} PLAYERS`, x + w, y + 12);
  let cy = y + 28;

  const headerH = 36;
  const availRowsH = Math.max(40, maxH - 28 - headerH - 6);
  const maxFitRows = Math.min(rows.length, Math.max(4, Math.floor(availRowsH / 28)));
  const displayRows = rows.slice(0, maxFitRows);
  const rowH = Math.min(44, Math.max(28, Math.floor(availRowsH / displayRows.length)));
  const showGroupSub = rowH >= 38;
  const showRallySub = rowH >= 38;

  const cols = [
    { label: '#', x: x + 10, w: 54, align: 'center' as CanvasTextAlign },
    { label: 'PLAYER', x: x + 70, w: w - 636, align: 'left' as CanvasTextAlign },
    { label: 'P', x: x + w - 558, w: 46, align: 'center' as CanvasTextAlign },
    { label: hasDraws ? 'W-L-D' : 'W-L', x: x + w - 508, w: 86, align: 'center' as CanvasTextAlign },
    { label: 'WIN%', x: x + w - 418, w: 72, align: 'center' as CanvasTextAlign },
    { label: 'MP', x: x + w - 342, w: 64, align: 'center' as CanvasTextAlign },
    { label: 'SETS', x: x + w - 274, w: 86, align: 'center' as CanvasTextAlign },
    { label: 'SD', x: x + w - 184, w: 72, align: 'center' as CanvasTextAlign },
    { label: 'RPD', x: x + w - 108, w: 96, align: 'right' as CanvasTextAlign },
  ];

  // Header box
  roundRect(ctx, x, cy, w, headerH, t.radius);
  ctx.fillStyle = t.headerBg;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = `800 10.5px ${FONT_MONO}`;
  ctx.fillStyle = t.headerText;
  cols.forEach(c => {
    ctx.textAlign = c.align;
    const cx = c.align === 'center' ? c.x + c.w / 2 : c.align === 'right' ? c.x + c.w : c.x;
    ctx.fillText(c.label, cx, cy + headerH / 2);
  });
  cy += headerH + 2;

  displayRows.forEach((sr, i) => {
    if (i % 2 === 1) {
      roundRect(ctx, x, cy, w, rowH, Math.min(6, t.radius));
      ctx.fillStyle = t.rowAltBg;
      ctx.fill();
    }
    ctx.fillStyle = t.border;
    ctx.fillRect(x + 4, cy + rowH - 1, w - 8, 1);

    const midY = cy + rowH / 2;
    const badge = sr.rank === 1 ? t.badge1 : sr.rank === 2 ? t.badge2 : sr.rank === 3 ? t.badge3 : t.badgeN;
    const bw = 34;
    const bh = Math.min(24, rowH - 8);
    roundRect(ctx, cols[0].x + (cols[0].w - bw) / 2, midY - bh / 2, bw, bh, 6);
    ctx.fillStyle = badge[0];
    ctx.fill();
    ctx.strokeStyle = badge[1];
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `800 ${rowH < 34 ? 10 : 11}px ${FONT_MONO}`;
    ctx.fillStyle = badge[2];
    ctx.fillText(`#${sr.rank}`, cols[0].x + cols[0].w / 2, midY + 0.5);

    // Avatar + name
    const avR = Math.min(13, Math.floor((rowH - 8) / 2));
    drawCircleAvatar(
      ctx,
      imgs[i] || null,
      cols[1].x + avR + 2,
      midY,
      avR,
      sr.name.charAt(0),
      t.avatarBg,
      t.accent,
      badge[1],
      sr.rank <= 3 ? 1.5 : 1
    );

    const nameX = cols[1].x + avR * 2 + 12;
    const nameW = cols[1].w - avR * 2 - 16;
    ctx.textAlign = 'left';
    ctx.font = `800 ${rowH < 34 ? 11.5 : 13}px ${FONT_SANS}`;
    ctx.fillStyle = t.text;
    if (showGroupSub && sr.group) {
      ctx.fillText(truncateText(ctx, sr.name, nameW), nameX, midY - 6);
      ctx.font = `700 9px ${FONT_MONO}`;
      ctx.fillStyle = t.accent;
      ctx.fillText(truncateText(ctx, sr.group.toUpperCase(), nameW), nameX, midY + 9);
    } else {
      ctx.fillText(truncateText(ctx, sr.name, nameW), nameX, midY + 0.5);
    }

    const numSize = rowH < 34 ? 11 : 12.5;
    ctx.textAlign = 'center';
    ctx.font = `700 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = t.muted;
    ctx.fillText(`${sr.played}`, cols[2].x + cols[2].w / 2, midY + 0.5);

    ctx.font = `800 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = t.green;
    ctx.fillText(hasDraws ? `${sr.wins}-${sr.losses}-${sr.draws}` : `${sr.wins}-${sr.losses}`, cols[3].x + cols[3].w / 2, midY + 0.5);

    ctx.font = `700 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = t.text;
    ctx.fillText(`${sr.winRate}%`, cols[4].x + cols[4].w / 2, midY + 0.5);

    ctx.font = `900 ${numSize + 1}px ${FONT_MONO}`;
    ctx.fillStyle = t.accent;
    ctx.fillText(`${sr.score}`, cols[5].x + cols[5].w / 2, midY + 0.5);

    ctx.font = `700 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = t.muted;
    ctx.fillText(`${sr.setsFor}-${sr.setsAgainst}`, cols[6].x + cols[6].w / 2, midY + 0.5);

    ctx.font = `800 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = sr.setDiff > 0 ? t.green : sr.setDiff < 0 ? t.red : t.muted;
    ctx.fillText(fmtSigned(sr.setDiff), cols[7].x + cols[7].w / 2, midY + 0.5);

    ctx.textAlign = 'right';
    ctx.font = `800 ${numSize}px ${FONT_MONO}`;
    ctx.fillStyle = sr.rallyDiff > 0 ? t.teal : sr.rallyDiff < 0 ? t.red : t.muted;
    if (showRallySub) {
      ctx.fillText(fmtSigned(sr.rallyDiff), cols[8].x + cols[8].w, midY - 6);
      ctx.font = `500 9.5px ${FONT_MONO}`;
      ctx.fillStyle = t.subtle;
      ctx.fillText(`${sr.rallyFor}-${sr.rallyAgainst}`, cols[8].x + cols[8].w, midY + 9);
    } else {
      ctx.fillText(fmtSigned(sr.rallyDiff), cols[8].x + cols[8].w, midY + 0.5);
    }

    cy += rowH;
  });

  if (rows.length > displayRows.length) {
    ctx.textAlign = 'center';
    ctx.font = `600 10.5px ${FONT_MONO}`;
    ctx.fillStyle = t.subtle;
    ctx.fillText(`+ ${rows.length - displayRows.length} more players in full standings`, x + w / 2, cy + 12);
    cy += 22;
  }

  return cy;
}

interface DuoBannerTheme {
  bg: string | CanvasGradient;
  border: string;
  borderW: number;
  kickerColor: string;
  titleColor: string;
  metaColor: string;
  kpiBg: string;
  kpiBorder: string;
  kpiLabel: string;
  avatarRing: string;
  avatarBg: string;
  plusBg: string;
  plusText: string;
  green: string;
  teal: string;
  amber: string;
  radius: number;
  displayFont?: string;
}

function drawBestDuoBanner(
  ctx: CanvasRenderingContext2D,
  duo: PodiumPosterDoublesSection['duos'][0],
  img1: HTMLImageElement | null,
  img2: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  t: DuoBannerTheme
) {
  roundRect(ctx, x, y, w, h, t.radius);
  ctx.fillStyle = t.bg;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = t.borderW;
  ctx.stroke();

  const avR = Math.min(44, Math.floor((h - 32) / 2));
  const avY = y + h / 2;
  const av1X = x + 28 + avR;
  const av2X = av1X + avR * 2 + 8;

  drawCircleAvatar(ctx, img1, av1X, avY, avR, duo.p1Name.charAt(0), t.avatarBg, t.avatarRing, t.avatarRing, 3.5, t.displayFont || FONT_DISPLAY);
  drawCircleAvatar(ctx, img2, av2X, avY, avR, duo.p2Name.charAt(0), t.avatarBg, t.avatarRing, t.avatarRing, 3.5, t.displayFont || FONT_DISPLAY);

  const plusX = (av1X + av2X) / 2;
  ctx.beginPath();
  ctx.arc(plusX, avY, 15, 0, Math.PI * 2);
  ctx.fillStyle = t.plusBg;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `900 18px ${FONT_DISPLAY}`;
  ctx.fillStyle = t.plusText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+', plusX, avY + 1);

  const kpiW = 356;
  const infoX = av2X + avR + 26;
  const infoW = x + w - kpiW - 24 - infoX;

  ctx.textAlign = 'left';
  ctx.font = `800 11px ${FONT_MONO}`;
  ctx.fillStyle = t.kickerColor;
  ctx.fillText(
    `CHAMPION DUO  ·  #1 BEST PARTNERSHIP${duo.isMutualBest ? '  ·  MUTUAL BEST' : ''}`,
    infoX,
    y + 30
  );

  ctx.fillStyle = t.titleColor;
  drawAutoFitText(
    ctx,
    `${duo.p1Name} + ${duo.p2Name}`.toUpperCase(),
    infoX,
    y + h * 0.52,
    infoW,
    900,
    24,
    13,
    t.displayFont || FONT_DISPLAY,
    'left',
    2
  );

  ctx.textAlign = 'left';
  ctx.font = `600 10.5px ${FONT_MONO}`;
  ctx.fillStyle = t.metaColor;
  const parts = [`Synergy ${duo.synergyRating}/100`];
  if (duo.chemistryLift !== undefined) parts.push(`Lift ${fmtSigned(duo.chemistryLift)}`);
  if (duo.pointSharePct !== undefined) parts.push(`Pt Share ${duo.pointSharePct.toFixed(1)}%`);
  ctx.fillText(truncateText(ctx, parts.join('  ·  '), infoW), infoX, y + h - 26);

  // KPI strip
  const sx = x + w - kpiW - 18;
  const sy = y + 20;
  const sh = h - 40;
  roundRect(ctx, sx, sy, kpiW, sh, Math.max(8, t.radius - 6));
  ctx.fillStyle = t.kpiBg;
  ctx.fill();
  ctx.strokeStyle = t.kpiBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  const kpis = [
    { l: 'W-L', v: `${duo.wins}-${duo.losses}`, s: `${duo.winRate}%`, c: t.green },
    { l: 'SETS', v: `${duo.setsFor}-${duo.setsAgainst}`, s: `SD ${fmtSigned(duo.setDiff)}`, c: t.titleColor },
    { l: 'RPD', v: fmtSigned(duo.rallyDiff), s: `${duo.rallyFor}-${duo.rallyAgainst}`, c: t.teal },
    { l: 'SYNERGY', v: `${duo.synergyRating}`, s: '/ 100', c: t.amber },
  ];
  const kw = kpiW / 4;
  kpis.forEach((k, idx) => {
    const kx = sx + idx * kw + kw / 2;
    if (idx > 0) {
      ctx.fillStyle = t.kpiBorder;
      ctx.fillRect(sx + idx * kw, sy + 16, 1, sh - 32);
    }
    ctx.textAlign = 'center';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillStyle = t.kpiLabel;
    ctx.fillText(k.l, kx, sy + 22);
    ctx.font = `900 18px ${FONT_MONO}`;
    ctx.fillStyle = k.c;
    ctx.fillText(k.v, kx, sy + sh / 2 + 2);
    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillStyle = t.metaColor;
    ctx.fillText(k.s, kx, sy + sh - 18);
  });
}

function drawAwardsRow(
  ctx: CanvasRenderingContext2D,
  awards: PodiumPosterAward[],
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  border: string,
  textColor: string,
  labelColor: string,
  radius: number,
  displayFont = FONT_DISPLAY
) {
  if (awards.length === 0) return;
  const count = Math.min(4, awards.length);
  const gap = 14;
  const cw = (w - gap * (count - 1)) / count;
  awards.slice(0, count).forEach((aw, i) => {
    const ax = x + i * (cw + gap);
    roundRect(ctx, ax, y, cw, h, radius);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = aw.accent;
    ctx.fillRect(ax + 16, y + 12, 24, 3);

    ctx.textAlign = 'left';
    ctx.font = `700 9.5px ${FONT_MONO}`;
    ctx.fillStyle = labelColor;
    ctx.fillText(aw.label.toUpperCase(), ax + 16, y + 28);

    ctx.fillStyle = textColor;
    drawAutoFitText(ctx, aw.value, ax + 16, y + h / 2 + 4, cw - 32, 800, 15, 10, displayFont, 'left', 2);

    ctx.textAlign = 'left';
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = aw.accent;
    ctx.fillText(truncateText(ctx, aw.sub, cw - 32), ax + 16, y + h - 14);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG blob'));
    }, 'image/png');
  });
}

export async function renderPodiumTemplatePosterBlob(
  templateId: PodiumTemplateId,
  input: PodiumTemplateRenderInput
): Promise<PosterRenderResult> {
  await waitForFonts();

  const isPrint = input.theme === 'print';
  const canvas = document.createElement('canvas');
  canvas.width = A4_W * EXPORT_SCALE;
  canvas.height = A4_H * EXPORT_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);

  const top = input.topPlayers;
  const standings = input.doublesSection?.standings || [];
  const bestDuo = input.doublesSection?.duos?.[0];
  const secondDuo = input.doublesSection?.duos?.[1];
  const awards = input.awards || [];

  // Preload all images in parallel
  const [topImgs, duoImgs, standingImgs] = await Promise.all([
    Promise.all([0, 1, 2].map(i => loadImage(top[i]?.image))),
    bestDuo
      ? Promise.all([loadImage(bestDuo.p1Image), loadImage(bestDuo.p2Image)])
      : Promise.resolve<[HTMLImageElement | null, HTMLImageElement | null]>([null, null]),
    Promise.all(standings.slice(0, 24).map(r => loadImage(r.image))),
  ]);

  const drawArgs = { top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards, meta: input.meta, isPrint };

  switch (templateId) {
    case 'editorial':
      renderEditorialTemplate(ctx, drawArgs);
      break;
    case 'kinetic':
      renderKineticTemplate(ctx, drawArgs);
      break;
    case 'certificate':
      renderCertificateTemplate(ctx, drawArgs);
      break;
    case 'swiss':
      renderSwissTemplate(ctx, drawArgs);
      break;
    case 'arena':
    default:
      renderArenaTemplate(ctx, drawArgs);
      break;
  }

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    fileName: `${sanitizeName(input.meta.tournamentName)}-${templateId}-A4.png`,
    width: canvas.width,
    height: canvas.height,
  };
}

interface DrawCtxArgs {
  top: PodiumPosterPlayer[];
  topImgs: (HTMLImageElement | null)[];
  bestDuo?: PodiumPosterDoublesSection['duos'][0];
  secondDuo?: PodiumPosterDoublesSection['duos'][0];
  duoImgs: [HTMLImageElement | null, HTMLImageElement | null];
  standings: PodiumPosterStandingRow[];
  standingImgs: (HTMLImageElement | null)[];
  awards: PodiumPosterAward[];
  meta: PodiumTemplateRenderInput['meta'];
  isPrint: boolean;
}

// =========================================================================
// TEMPLATE 1: ARENA CLASSIC (Championship Gold 3-Step Podium)
// =========================================================================
function renderArenaTemplate(ctx: CanvasRenderingContext2D, d: DrawCtxArgs) {
  const { isPrint, meta, top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards } = d;
  const bg = isPrint ? '#FFFFFF' : '#0B0C10';
  const card = isPrint ? '#F8FAFC' : '#151619';
  const border = isPrint ? '#CBD5E1' : '#2A2B2F';
  const text = isPrint ? '#0F172A' : '#FFFFFF';
  const muted = isPrint ? '#475569' : '#A1A5AC';
  const subtle = isPrint ? '#64748B' : '#71717A';
  const accent = isPrint ? '#D97706' : '#F27D26';
  const gold = '#EAB308';
  const green = isPrint ? '#047857' : '#34D399';
  const teal = isPrint ? '#0F766E' : '#2DD4BF';
  const red = isPrint ? '#BE123C' : '#FB7185';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, A4_W, A4_H);

  if (!isPrint) {
    const g1 = ctx.createRadialGradient(A4_W / 2, 220, 40, A4_W / 2, 220, 520);
    g1.addColorStop(0, 'rgba(234,179,8,0.18)');
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, A4_W, A4_H);
    const g2 = ctx.createRadialGradient(A4_W - 140, 1200, 30, A4_W - 140, 1200, 500);
    g2.addColorStop(0, 'rgba(242,125,38,0.12)');
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, A4_W, A4_H);
  }

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, A4_W, 12);

  // Header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 13px ${FONT_MONO}`;
  ctx.fillStyle = accent;
  ctx.fillText(`HALL OF FAME  ·  ${meta.sport.toUpperCase()}  ·  OFFICIAL PODIUM`, A4_W / 2, 62);

  ctx.fillStyle = text;
  drawAutoFitText(ctx, meta.tournamentName.toUpperCase(), A4_W / 2, 118, A4_W - 120, 900, 54, 28, FONT_DISPLAY, 'center', 2);

  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = subtle;
  ctx.fillText(`${meta.generatedAtLabel.toUpperCase()}  ·  ${meta.totalMatches} MATCHES  ·  ${meta.totalRallyPoints} RALLY PTS`, A4_W / 2, 178);

  // Divider line
  ctx.fillStyle = border;
  ctx.fillRect(64, 206, A4_W - 128, 1);

  // 3-Step Podium
  const slots = [
    { p: top[1], img: topImgs[1], label: '2ND PLACE', color: '#94A3B8', x: 245, pedY: 382, pedH: 238, w: 324, r: 62 },
    { p: top[0], img: topImgs[0], label: 'CHAMPION', color: gold, x: 620, pedY: 326, pedH: 294, w: 360, r: 74 },
    { p: top[2], img: topImgs[2], label: '3RD PLACE', color: '#D97706', x: 995, pedY: 410, pedH: 210, w: 324, r: 58 },
  ];

  slots.forEach((s, idx) => {
    if (!s.p) return;
    const px = s.x - s.w / 2;
    const avY = s.pedY - 72;

    roundRect(ctx, px, s.pedY, s.w, s.pedH, 22);
    ctx.fillStyle = card;
    ctx.fill();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = idx === 1 ? 3 : 2;
    ctx.stroke();

    // Watermark rank
    ctx.font = `900 94px ${FONT_DISPLAY}`;
    ctx.fillStyle = isPrint ? 'rgba(15,23,42,0.05)' : 'rgba(255,255,255,0.04)';
    ctx.textAlign = 'right';
    ctx.fillText(`#${s.p.rank}`, px + s.w - 18, s.pedY + s.pedH - 42);

    // Avatar
    drawCircleAvatar(ctx, s.img, s.x, avY, s.r, s.p.name.charAt(0), isPrint ? '#E2E8F0' : '#0A0A0A', s.color, s.color, 4.5);

    // Ribbon
    const rw = 124;
    const rh = 26;
    roundRect(ctx, s.x - rw / 2, avY + s.r - 13, rw, rh, 13);
    ctx.fillStyle = s.color;
    ctx.fill();
    ctx.font = `800 10.5px ${FONT_MONO}`;
    ctx.fillStyle = idx === 2 ? '#FFFFFF' : '#0F172A';
    ctx.textAlign = 'center';
    ctx.fillText(s.label, s.x, avY + s.r);

    // Name
    ctx.fillStyle = text;
    const nm = drawAutoFitText(ctx, s.p.name.toUpperCase(), s.x, s.pedY + 52, s.w - 32, 900, idx === 1 ? 26 : 21, 12, FONT_DISPLAY, 'center', 2);
    if (s.p.group) {
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, s.p.group.toUpperCase(), s.w - 40), s.x, s.pedY + (nm.lines === 2 ? 84 : 76));
    }

    // Mini stats
    const gx = px + 18;
    const gw = s.w - 36;
    const gh = 92;
    const gy = s.pedY + s.pedH - gh - 18;
    roundRect(ctx, gx, gy, gw, gh, 14);
    ctx.fillStyle = isPrint ? '#FFFFFF' : '#0B0C10';
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const minis = [
      { l: 'MP', v: `${s.p.score}`, c: accent },
      { l: 'W-L', v: `${s.p.wins}-${s.p.losses}`, c: green },
      { l: 'WIN%', v: `${s.p.winRate}%`, c: text },
      { l: 'SD', v: fmtSigned(s.p.pointsDiff), c: gold },
      { l: 'RPD', v: fmtSigned(s.p.rallyPointsDiff), c: teal },
      { l: 'STK', v: `${s.p.maxStreak}`, c: isPrint ? '#7E22CE' : '#C084FC' },
    ];
    minis.forEach((m, mi) => {
      const col = mi % 3;
      const row = Math.floor(mi / 3);
      const cw = gw / 3;
      const mx = gx + col * cw + cw / 2;
      const my = gy + row * 46 + 15;
      ctx.textAlign = 'center';
      ctx.font = `700 9.5px ${FONT_MONO}`;
      ctx.fillStyle = subtle;
      ctx.fillText(m.l, mx, my);
      ctx.font = `800 15px ${FONT_MONO}`;
      ctx.fillStyle = m.c;
      ctx.fillText(m.v, mx, my + 17);
    });
  });

  let y = 654;

  // Best Duo Spotlight (American Doubles)
  if (bestDuo) {
    const heroGrad = isPrint
      ? '#FFFBEB'
      : (() => {
          const g = ctx.createLinearGradient(64, y, A4_W - 64, y + 148);
          g.addColorStop(0, 'rgba(234,179,8,0.18)');
          g.addColorStop(0.5, '#151619');
          g.addColorStop(1, 'rgba(242,125,38,0.16)');
          return g;
        })();
    drawBestDuoBanner(ctx, bestDuo, duoImgs[0], duoImgs[1], 64, y, A4_W - 128, 148, {
      bg: heroGrad,
      border: isPrint ? '#D97706' : 'rgba(234,179,8,0.55)',
      borderW: 2.5,
      kickerColor: isPrint ? '#B45309' : '#FACC15',
      titleColor: text,
      metaColor: muted,
      kpiBg: isPrint ? '#FFFFFF' : '#0B0C10',
      kpiBorder: border,
      kpiLabel: subtle,
      avatarRing: gold,
      avatarBg: isPrint ? '#FEF3C7' : '#0B0C10',
      plusBg: gold,
      plusText: '#0F172A',
      green,
      teal,
      amber: accent,
      radius: 20,
    });
    y += 164;
    if (secondDuo) {
      ctx.textAlign = 'center';
      ctx.font = `600 11.5px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(
        `#2 Runner-Up Duo: ${secondDuo.p1Name} + ${secondDuo.p2Name}  ·  ${secondDuo.wins}W-${secondDuo.losses}L (${secondDuo.winRate}%)  ·  RPD ${fmtSigned(secondDuo.rallyDiff)}`,
        A4_W / 2,
        y + 8
      );
      y += 28;
    }
  }

  // Standings Table
  const footerReserve = (awards.length > 0 ? 116 : 0) + 120;
  if (standings.length > 0) {
    y = drawStandingsTable(ctx, standings, standingImgs, 64, y + 6, A4_W - 128, A4_H - footerReserve - y, {
      headerBg: isPrint ? '#F1F5F9' : '#1E2026',
      headerText: subtle,
      rowAltBg: isPrint ? '#F8FAFC' : 'rgba(255,255,255,0.025)',
      border,
      text,
      muted,
      subtle,
      accent,
      green,
      teal,
      red,
      badge1: isPrint ? ['#FEF9C3', '#EAB308', '#854D0E'] : ['rgba(234,179,8,0.18)', '#EAB308', '#FDE047'],
      badge2: isPrint ? ['#E2E8F0', '#94A3B8', '#334155'] : ['rgba(148,163,184,0.18)', '#94A3B8', '#E2E8F0'],
      badge3: isPrint ? ['#FFEDD5', '#D97706', '#9A3412'] : ['rgba(217,119,6,0.2)', '#D97706', '#FDBA74'],
      badgeN: isPrint ? ['#F1F5F9', '#CBD5E1', '#475569'] : ['#0B0C10', '#2A2B2F', '#A1A5AC'],
      avatarBg: isPrint ? '#E2E8F0' : '#0B0C10',
      radius: 10,
    });
  }

  // Awards near bottom
  const ay = A4_H - 96 - (awards.length > 0 ? 106 : 0);
  if (awards.length > 0) {
    drawAwardsRow(ctx, awards, 64, ay, A4_W - 128, 92, card, border, text, subtle, 14);
  }

  // Footer
  ctx.fillStyle = border;
  ctx.fillRect(64, A4_H - 78, A4_W - 128, 1);
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = subtle;
  ctx.fillText(`CHAMPION: ${(top[0]?.name || '—').toUpperCase()}`, 64, A4_H - 46);
  ctx.textAlign = 'right';
  ctx.fillText('OFFICIAL A4 PODIUM POSTER  ·  ARENA CLASSIC', A4_W - 64, A4_H - 46);
}

// =========================================================================
// TEMPLATE 2: EDITORIAL PRESS (Broadsheet Serif & Crimson)
// =========================================================================
function renderEditorialTemplate(ctx: CanvasRenderingContext2D, d: DrawCtxArgs) {
  const { isPrint, meta, top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards } = d;
  const bg = isPrint ? '#FAF7F2' : '#141416';
  const panel = isPrint ? '#FFFFFF' : '#1C1C1F';
  const ink = isPrint ? '#18181B' : '#F5F0E6';
  const muted = isPrint ? '#52525B' : '#A1A1AA';
  const rule = isPrint ? '#18181B' : '#3F3F46';
  const ruleSoft = isPrint ? '#D6D3CD' : '#2E2E33';
  const accent = isPrint ? '#B91C1C' : '#EF4444';
  const green = isPrint ? '#166534' : '#4ADE80';
  const teal = isPrint ? '#115E59' : '#2DD4BF';
  const red = accent;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, A4_W, A4_H);

  const m = 68;
  const cw = A4_W - m * 2;

  // Masthead double rule
  ctx.fillStyle = rule;
  ctx.fillRect(m, 44, cw, 4);
  ctx.fillRect(m, 53, cw, 1.5);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = accent;
  ctx.fillText(`${meta.sport.toUpperCase()} SPECIAL EDITION`, m, 76);
  ctx.textAlign = 'center';
  ctx.fillStyle = muted;
  ctx.fillText('OFFICIAL CHAMPIONSHIP CHRONICLE', A4_W / 2, 76);
  ctx.textAlign = 'right';
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), A4_W - m, 76);

  ctx.fillStyle = ruleSoft;
  ctx.fillRect(m, 94, cw, 1);

  // Serif Headline
  ctx.fillStyle = ink;
  drawAutoFitText(ctx, meta.tournamentName, A4_W / 2, 152, cw - 20, 900, 62, 32, FONT_SERIF, 'center', 2);

  ctx.fillStyle = rule;
  ctx.fillRect(m, 212, cw, 2);

  // Asymmetric Hero Split: #1 Champion (Left 62%) | #2 & #3 Editorial Stack (Right 38%)
  const topY = 236;
  const topH = 382;
  const leftW = Math.floor(cw * 0.59);
  const rightX = m + leftW + 30;
  const rightW = cw - leftW - 30;

  if (top[0]) {
    // Champion feature portrait + editorial caption
    drawRectAvatar(
      ctx,
      topImgs[0],
      m,
      topY,
      250,
      topH,
      4,
      top[0].name.charAt(0),
      isPrint ? '#E7E2D9' : '#232327',
      accent,
      rule,
      2,
      FONT_SERIF
    );

    const tx = m + 276;
    const tw = leftW - 276;
    ctx.textAlign = 'left';
    ctx.font = `800 12px ${FONT_MONO}`;
    ctx.fillStyle = accent;
    ctx.fillText('NO. 01  ·  CHAMPION', tx, topY + 26);

    ctx.fillStyle = ink;
    drawAutoFitText(ctx, top[0].name, tx, topY + 112, tw, 900, 42, 22, FONT_SERIF, 'left', 2);

    ctx.fillStyle = rule;
    ctx.fillRect(tx, topY + 172, 48, 3);

    if (top[0].group) {
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.textAlign = 'left';
      ctx.fillText(top[0].group.toUpperCase(), tx, topY + 198);
    }

    const cStats = [
      { l: 'RECORD', v: `${top[0].wins}W – ${top[0].losses}L (${top[0].winRate}%)` },
      { l: 'MATCH PTS', v: `${top[0].score} pts` },
      { l: 'SET DIFF', v: fmtSigned(top[0].pointsDiff) },
      { l: 'RALLY DIFF', v: fmtSigned(top[0].rallyPointsDiff) },
      { l: 'MAX STREAK', v: `${top[0].maxStreak} wins` },
    ];
    cStats.forEach((st, si) => {
      const sy = topY + 238 + si * 28;
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.textAlign = 'left';
      ctx.fillText(st.l, tx, sy);
      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = si === 1 ? accent : ink;
      ctx.textAlign = 'right';
      ctx.fillText(st.v, tx + tw, sy);
      ctx.fillStyle = ruleSoft;
      ctx.fillRect(tx, sy + 13, tw, 1);
    });
  }

  // Vertical hairline divider
  ctx.fillStyle = rule;
  ctx.fillRect(m + leftW + 15, topY, 1.5, topH);

  // Right column: #2 and #3
  [top[1], top[2]].forEach((p, idx) => {
    const ry = topY + idx * 198;
    const rh = 182;
    if (!p) return;
    roundRect(ctx, rightX, ry, rightW, rh, 2);
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.strokeStyle = ruleSoft;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = idx === 0 ? (isPrint ? '#334155' : '#94A3B8') : '#B45309';
    ctx.fillRect(rightX, ry, rightW, 4);

    drawRectAvatar(
      ctx,
      topImgs[idx + 1],
      rightX + 18,
      ry + 24,
      98,
      134,
      2,
      p.name.charAt(0),
      isPrint ? '#E7E2D9' : '#232327',
      ink,
      ruleSoft,
      1,
      FONT_SERIF
    );

    const ix = rightX + 134;
    const iw = rightW - 150;
    ctx.textAlign = 'left';
    ctx.font = `800 10.5px ${FONT_MONO}`;
    ctx.fillStyle = accent;
    ctx.fillText(idx === 0 ? 'NO. 02  ·  RUNNER-UP' : 'NO. 03  ·  THIRD PLACE', ix, ry + 32);

    ctx.fillStyle = ink;
    drawAutoFitText(ctx, p.name, ix, ry + 78, iw, 900, 24, 14, FONT_SERIF, 'left', 2);

    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillStyle = muted;
    ctx.textAlign = 'left';
    ctx.fillText(`${p.wins}W–${p.losses}L  ·  ${p.winRate}% Win`, ix, ry + 126);
    ctx.fillText(`MP ${p.score}  ·  SD ${fmtSigned(p.pointsDiff)}  ·  RPD ${fmtSigned(p.rallyPointsDiff)}`, ix, ry + 150);
  });

  let y = topY + topH + 26;
  ctx.fillStyle = rule;
  ctx.fillRect(m, y, cw, 1.5);
  y += 22;

  // Best Duo Feature
  if (bestDuo) {
    drawBestDuoBanner(ctx, bestDuo, duoImgs[0], duoImgs[1], m, y, cw, 140, {
      bg: panel,
      border: rule,
      borderW: 1.5,
      kickerColor: accent,
      titleColor: ink,
      metaColor: muted,
      kpiBg: bg,
      kpiBorder: ruleSoft,
      kpiLabel: muted,
      avatarRing: accent,
      avatarBg: isPrint ? '#E7E2D9' : '#232327',
      plusBg: accent,
      plusText: '#FFFFFF',
      green,
      teal,
      amber: accent,
      radius: 4,
      displayFont: FONT_SERIF,
    });
    y += 160;
    if (secondDuo) {
      ctx.textAlign = 'left';
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(
        `Runner-Up Pairing: ${secondDuo.p1Name} + ${secondDuo.p2Name}  —  ${secondDuo.wins}W-${secondDuo.losses}L (${secondDuo.winRate}%), RPD ${fmtSigned(secondDuo.rallyDiff)}`,
        m,
        y + 4
      );
      y += 24;
    }
  }

  // Editorial Standings Ledger
  const footerReserve = (awards.length > 0 ? 116 : 0) + 96;
  if (standings.length > 0) {
    y = drawStandingsTable(ctx, standings, standingImgs, m, y + 6, cw, A4_H - footerReserve - y, {
      headerBg: isPrint ? '#EFEAE1' : '#1E1E22',
      headerText: ink,
      rowAltBg: isPrint ? 'rgba(24,24,27,0.03)' : 'rgba(255,255,255,0.025)',
      border: ruleSoft,
      text: ink,
      muted,
      subtle: muted,
      accent,
      green,
      teal,
      red,
      badge1: isPrint ? ['#18181B', '#18181B', '#FAF7F2'] : ['#F5F0E6', '#F5F0E6', '#141416'],
      badge2: isPrint ? ['#E5E0D8', '#18181B', '#18181B'] : ['#2E2E33', '#71717A', '#F5F0E6'],
      badge3: isPrint ? ['#FEE2E2', '#B91C1C', '#991B1B'] : ['rgba(239,68,68,0.2)', '#EF4444', '#FCA5A5'],
      badgeN: isPrint ? ['#FAF7F2', '#D6D3CD', '#52525B'] : ['#141416', '#3F3F46', '#A1A1AA'],
      avatarBg: isPrint ? '#E7E2D9' : '#232327',
      radius: 2,
    }, 'COMPLETE STANDINGS LEDGER');
  }

  if (awards.length > 0) {
    drawAwardsRow(ctx, awards, m, A4_H - 178, cw, 92, panel, ruleSoft, ink, muted, 2, FONT_SERIF);
  }

  // Editorial Colophon
  ctx.fillStyle = rule;
  ctx.fillRect(m, A4_H - 68, cw, 2);
  ctx.textAlign = 'left';
  ctx.font = `700 10.5px ${FONT_MONO}`;
  ctx.fillStyle = muted;
  ctx.fillText(`TOTAL MATCHES: ${meta.totalMatches}  ·  TOTAL RALLY POINTS: ${meta.totalRallyPoints}`, m, A4_H - 42);
  ctx.textAlign = 'right';
  ctx.fillText('A4 EDITORIAL EDITION  ·  TOURNAMENT HERO', A4_W - m, A4_H - 42);
}

// =========================================================================
// TEMPLATE 3: KINETIC SLASH (Diagonal Esports Energy)
// =========================================================================
function renderKineticTemplate(ctx: CanvasRenderingContext2D, d: DrawCtxArgs) {
  const { isPrint, meta, top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards } = d;
  const bg = isPrint ? '#F8FAFC' : '#090E1A';
  const card = isPrint ? '#FFFFFF' : '#111827';
  const border = isPrint ? '#CBD5E1' : '#1E293B';
  const text = isPrint ? '#0F172A' : '#F8FAFC';
  const muted = isPrint ? '#475569' : '#94A3B8';
  const accent = isPrint ? '#EA580C' : '#F97316';
  const cyan = isPrint ? '#0284C7' : '#22D3EE';
  const green = isPrint ? '#047857' : '#34D399';
  const red = isPrint ? '#BE123C' : '#FB7185';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, A4_W, A4_H);

  // Diagonal header slash banner
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(A4_W, 0);
  ctx.lineTo(A4_W, 200);
  ctx.lineTo(0, 245);
  ctx.closePath();
  if (isPrint) {
    ctx.fillStyle = '#0F172A';
  } else {
    const hg = ctx.createLinearGradient(0, 0, A4_W, 220);
    hg.addColorStop(0, '#0F172A');
    hg.addColorStop(0.65, '#172554');
    hg.addColorStop(1, '#431407');
    ctx.fillStyle = hg;
  }
  ctx.fill();

  // Electric speed stripes
  ctx.strokeStyle = cyan;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 232);
  ctx.lineTo(A4_W, 187);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 244);
  ctx.lineTo(A4_W, 199);
  ctx.stroke();
  ctx.restore();

  // Header text inside dark slash
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 12px ${FONT_MONO}`;
  ctx.fillStyle = cyan;
  ctx.fillText(`// ${meta.sport.toUpperCase()} ARENA RESULTS`, 64, 62);

  ctx.fillStyle = '#FFFFFF';
  drawAutoFitText(ctx, meta.tournamentName.toUpperCase(), 64, 122, A4_W - 220, 900, 56, 28, FONT_DISPLAY, 'left', 2);

  ctx.textAlign = 'right';
  ctx.font = `900 14px ${FONT_MONO}`;
  ctx.fillStyle = accent;
  ctx.fillText('PODIUM', A4_W - 64, 62);
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`${meta.totalMatches} MATCHES`, A4_W - 64, 86);
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), A4_W - 64, 170);

  // Chamfered 3-card dynamic row (#2, #1 raised, #3)
  const cards = [
    { p: top[1], img: topImgs[1], tag: '02 // SILVER', color: '#94A3B8', x: 64, y: 312, w: 344, h: 316 },
    { p: top[0], img: topImgs[0], tag: '01 // CHAMPION', color: accent, x: 432, y: 274, w: 376, h: 354 },
    { p: top[2], img: topImgs[2], tag: '03 // BRONZE', color: cyan, x: 832, y: 326, w: 344, h: 302 },
  ];

  cards.forEach((c, idx) => {
    if (!c.p) return;
    chamferRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.fillStyle = card;
    ctx.fill();
    ctx.strokeStyle = c.color;
    ctx.lineWidth = idx === 1 ? 3 : 2;
    ctx.stroke();

    // Top color bar
    ctx.fillStyle = c.color;
    ctx.fillRect(c.x + 22, c.y, c.w - 22, 6);

    ctx.textAlign = 'left';
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.fillStyle = c.color;
    ctx.fillText(c.tag, c.x + 24, c.y + 30);

    // Hex/rect portrait
    const pSize = idx === 1 ? 132 : 108;
    drawRectAvatar(
      ctx,
      c.img,
      c.x + (c.w - pSize) / 2,
      c.y + 48,
      pSize,
      pSize,
      14,
      c.p.name.charAt(0),
      isPrint ? '#E2E8F0' : '#0B1120',
      c.color,
      c.color,
      2.5
    );

    // Name
    ctx.fillStyle = text;
    drawAutoFitText(
      ctx,
      c.p.name.toUpperCase(),
      c.x + c.w / 2,
      c.y + pSize + 84,
      c.w - 32,
      900,
      idx === 1 ? 25 : 20,
      12,
      FONT_DISPLAY,
      'center',
      2
    );

    // Stat chips row (flat angled blocks)
    const sy = c.y + c.h - 76;
    const sw = (c.w - 44) / 3;
    [
      { l: 'MP', v: `${c.p.score}`, col: accent },
      { l: 'W-L', v: `${c.p.wins}-${c.p.losses}`, col: green },
      { l: 'RPD', v: fmtSigned(c.p.rallyPointsDiff), col: cyan },
    ].forEach((st, si) => {
      const bx = c.x + 16 + si * (sw + 6);
      roundRect(ctx, bx, sy, sw, 56, 8);
      ctx.fillStyle = isPrint ? '#F1F5F9' : '#090E1A';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = `700 9px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(st.l, bx + sw / 2, sy + 18);
      ctx.font = `900 17px ${FONT_MONO}`;
      ctx.fillStyle = st.col;
      ctx.fillText(st.v, bx + sw / 2, sy + 39);
    });
  });

  let y = 656;

  // Best Duo Banner
  if (bestDuo) {
    drawBestDuoBanner(ctx, bestDuo, duoImgs[0], duoImgs[1], 64, y, A4_W - 128, 146, {
      bg: isPrint ? '#FFF7ED' : '#111827',
      border: accent,
      borderW: 2.5,
      kickerColor: accent,
      titleColor: text,
      metaColor: muted,
      kpiBg: isPrint ? '#FFFFFF' : '#090E1A',
      kpiBorder: border,
      kpiLabel: muted,
      avatarRing: cyan,
      avatarBg: isPrint ? '#E2E8F0' : '#090E1A',
      plusBg: accent,
      plusText: '#FFFFFF',
      green,
      teal: cyan,
      amber: accent,
      radius: 10,
    });
    y += 162;
    if (secondDuo) {
      ctx.textAlign = 'center';
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(
        `#2 DUO  //  ${secondDuo.p1Name} + ${secondDuo.p2Name}  ·  ${secondDuo.wins}W-${secondDuo.losses}L  ·  RPD ${fmtSigned(secondDuo.rallyDiff)}`,
        A4_W / 2,
        y + 8
      );
      y += 28;
    }
  }

  // Standings Table
  const footerReserve = (awards.length > 0 ? 114 : 0) + 98;
  if (standings.length > 0) {
    y = drawStandingsTable(ctx, standings, standingImgs, 64, y + 6, A4_W - 128, A4_H - footerReserve - y, {
      headerBg: isPrint ? '#0F172A' : '#1E293B',
      headerText: isPrint ? '#FFFFFF' : '#CBD5E1',
      rowAltBg: isPrint ? '#F1F5F9' : 'rgba(34,211,238,0.04)',
      border,
      text,
      muted,
      subtle: muted,
      accent,
      green,
      teal: cyan,
      red,
      badge1: [accent, accent, '#FFFFFF'],
      badge2: isPrint ? ['#E2E8F0', '#64748B', '#0F172A'] : ['#1E293B', '#94A3B8', '#F8FAFC'],
      badge3: isPrint ? ['#E0F2FE', '#0284C7', '#0369A1'] : ['rgba(34,211,238,0.16)', '#22D3EE', '#67E8F9'],
      badgeN: [isPrint ? '#F1F5F9' : '#090E1A', border, muted],
      avatarBg: isPrint ? '#E2E8F0' : '#090E1A',
      radius: 6,
    }, 'RANKINGS MATRIX');
  }

  if (awards.length > 0) {
    drawAwardsRow(ctx, awards, 64, A4_H - 180, A4_W - 128, 90, card, border, text, muted, 8);
  }

  // Bottom diagonal bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, A4_H - 12, A4_W, 12);
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = muted;
  ctx.fillText(`TOTAL RALLY PTS: ${meta.totalRallyPoints}  ·  AVG/MATCH: ${meta.avgRallyPerMatch}`, 64, A4_H - 46);
  ctx.textAlign = 'right';
  ctx.fillStyle = cyan;
  ctx.fillText('KINETIC SLASH  ·  A4 PRINT EDITION', A4_W - 64, A4_H - 46);
}

// =========================================================================
// TEMPLATE 4: ROYAL CERTIFICATE (Ornamental Double Frame & Signature Lines)
// =========================================================================
function renderCertificateTemplate(ctx: CanvasRenderingContext2D, d: DrawCtxArgs) {
  const { isPrint, meta, top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards } = d;
  const bg = isPrint ? '#FFFDF5' : '#0D1B35';
  const card = isPrint ? '#FFFFFF' : '#132548';
  const ink = isPrint ? '#10213E' : '#F8FAFC';
  const muted = isPrint ? '#475569' : '#CBD5E1';
  const gold = isPrint ? '#B48A1E' : '#E2C267';
  const goldSoft = isPrint ? '#DFC98A' : 'rgba(226,194,103,0.45)';
  const green = isPrint ? '#166534' : '#4ADE80';
  const teal = isPrint ? '#0F766E' : '#2DD4BF';
  const red = isPrint ? '#991B1B' : '#FCA5A5';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, A4_W, A4_H);

  // Ornamental double border frame
  ctx.strokeStyle = gold;
  ctx.lineWidth = 6;
  ctx.strokeRect(32, 32, A4_W - 64, A4_H - 64);
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(46, 46, A4_W - 92, A4_H - 92);

  // Corner brackets
  const drawCorner = (cx: number, cy: number, sx: number, sy: number) => {
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * 34);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * 34, cy);
    ctx.stroke();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx + sx * 12, cy + sy * 12, 3.5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCorner(56, 56, 1, 1);
  drawCorner(A4_W - 56, 56, -1, 1);
  drawCorner(56, A4_H - 56, 1, -1);
  drawCorner(A4_W - 56, A4_H - 56, -1, -1);

  // Crest Emblem
  const crestY = 104;
  ctx.beginPath();
  ctx.arc(A4_W / 2, crestY, 26, 0, Math.PI * 2);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(A4_W / 2, crestY, 21, 0, Math.PI * 2);
  ctx.strokeStyle = bg;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 20px ${FONT_SERIF}`;
  ctx.fillStyle = isPrint ? '#FFFDF5' : '#0D1B35';
  ctx.fillText('★', A4_W / 2, crestY + 1);

  // Ceremonial Heading
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillStyle = gold;
  ctx.fillText('CERTIFICATE OF EXCELLENCE  ·  OFFICIAL HONORS', A4_W / 2, 152);

  ctx.fillStyle = ink;
  drawAutoFitText(ctx, meta.tournamentName, A4_W / 2, 204, A4_W - 220, 900, 48, 26, FONT_SERIF, 'center', 2);

  ctx.font = `italic 16px ${FONT_SERIF}`;
  ctx.fillStyle = muted;
  ctx.fillText(`Awarded in recognition of outstanding performance in ${meta.sport}`, A4_W / 2, 256);

  // Center filigree divider
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(220, 282);
  ctx.lineTo(A4_W / 2 - 24, 282);
  ctx.moveTo(A4_W / 2 + 24, 282);
  ctx.lineTo(A4_W - 220, 282);
  ctx.stroke();
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.arc(A4_W / 2, 282, 4, 0, Math.PI * 2);
  ctx.fill();

  // Top 3 Honorees
  const cols3 = [
    { p: top[1], img: topImgs[1], title: '1st Runner-Up', ring: isPrint ? '#64748B' : '#CBD5E1', x: 256, y: 398, r: 58 },
    { p: top[0], img: topImgs[0], title: 'Grand Champion', ring: gold, x: 620, y: 382, r: 72 },
    { p: top[2], img: topImgs[2], title: '2nd Runner-Up', ring: '#B45309', x: 984, y: 398, r: 58 },
  ];

  cols3.forEach((c, idx) => {
    if (!c.p) return;
    // Double ring halo
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r + 8, 0, Math.PI * 2);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1;
    ctx.stroke();

    drawCircleAvatar(
      ctx,
      c.img,
      c.x,
      c.y,
      c.r,
      c.p.name.charAt(0),
      isPrint ? '#F1ECDC' : '#0B162C',
      c.ring,
      c.ring,
      idx === 1 ? 4 : 3,
      FONT_SERIF
    );

    const pillW = idx === 1 ? 156 : 132;
    roundRect(ctx, c.x - pillW / 2, c.y + c.r - 12, pillW, 24, 12);
    ctx.fillStyle = idx === 1 ? gold : c.ring;
    ctx.fill();
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = isPrint ? '#FFFFFF' : '#0D1B35';
    ctx.textAlign = 'center';
    ctx.fillText(c.title.toUpperCase(), c.x, c.y + c.r);

    ctx.fillStyle = ink;
    drawAutoFitText(ctx, c.p.name, c.x, c.y + c.r + 36, 270, 800, idx === 1 ? 26 : 21, 13, FONT_SERIF, 'center', 2);

    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = muted;
    ctx.textAlign = 'center';
    ctx.fillText(
      `MP ${c.p.score}  ·  ${c.p.wins}W-${c.p.losses}L (${c.p.winRate}%)  ·  RPD ${fmtSigned(c.p.rallyPointsDiff)}`,
      c.x,
      c.y + c.r + 74
    );
  });

  let y = 572;

  // Best Duo Honor Banner
  if (bestDuo) {
    drawBestDuoBanner(ctx, bestDuo, duoImgs[0], duoImgs[1], 88, y, A4_W - 176, 146, {
      bg: card,
      border: gold,
      borderW: 2,
      kickerColor: gold,
      titleColor: ink,
      metaColor: muted,
      kpiBg: bg,
      kpiBorder: goldSoft,
      kpiLabel: muted,
      avatarRing: gold,
      avatarBg: isPrint ? '#F1ECDC' : '#0B162C',
      plusBg: gold,
      plusText: isPrint ? '#FFFFFF' : '#0D1B35',
      green,
      teal,
      amber: gold,
      radius: 12,
      displayFont: FONT_SERIF,
    });
    y += 164;
    if (secondDuo) {
      ctx.textAlign = 'center';
      ctx.font = `italic 14px ${FONT_SERIF}`;
      ctx.fillStyle = muted;
      ctx.fillText(
        `Distinguished Runner-Up Duo: ${secondDuo.p1Name} & ${secondDuo.p2Name} (${secondDuo.wins}W–${secondDuo.losses}L, RPD ${fmtSigned(secondDuo.rallyDiff)})`,
        A4_W / 2,
        y + 4
      );
      y += 26;
    }
  }

  // Standings Table
  const sigReserve = 176 + (awards.length > 0 ? 104 : 0);
  if (standings.length > 0) {
    y = drawStandingsTable(ctx, standings, standingImgs, 88, y + 8, A4_W - 176, A4_H - sigReserve - y, {
      headerBg: isPrint ? '#F5EFE0' : '#162C54',
      headerText: ink,
      rowAltBg: isPrint ? 'rgba(180,138,30,0.05)' : 'rgba(226,194,103,0.05)',
      border: goldSoft,
      text: ink,
      muted,
      subtle: muted,
      accent: gold,
      green,
      teal,
      red,
      badge1: [gold, gold, isPrint ? '#FFFFFF' : '#0D1B35'],
      badge2: [isPrint ? '#E2E8F0' : '#1E3A5F', goldSoft, ink],
      badge3: [isPrint ? '#FEF3C7' : '#2C2617', gold, isPrint ? '#92400E' : gold],
      badgeN: [bg, goldSoft, muted],
      avatarBg: isPrint ? '#F1ECDC' : '#0B162C',
      radius: 6,
    }, 'ROLL OF HONOR — STANDINGS');
  }

  if (awards.length > 0) {
    drawAwardsRow(ctx, awards, 88, A4_H - 258, A4_W - 176, 86, card, goldSoft, ink, muted, 8, FONT_SERIF);
  }

  // Signature Lines
  const sy = A4_H - 110;
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(130, sy);
  ctx.lineTo(420, sy);
  ctx.moveTo(A4_W - 420, sy);
  ctx.lineTo(A4_W - 130, sy);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = ink;
  ctx.fillText('TOURNAMENT DIRECTOR', 275, sy + 20);
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), A4_W - 275, sy - 16);
  ctx.fillText('DATE OF AWARD', A4_W - 275, sy + 20);

  // Small seal in center between signatures
  ctx.beginPath();
  ctx.arc(A4_W / 2, sy, 22, 0, Math.PI * 2);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `700 8px ${FONT_MONO}`;
  ctx.fillStyle = gold;
  ctx.fillText('OFFICIAL', A4_W / 2, sy - 3);
  ctx.fillText('SEAL', A4_W / 2, sy + 8);
}

// =========================================================================
// TEMPLATE 5: SWISS MINIMAL (Clean Modernist Grid, Max A4 Ink Efficiency)
// =========================================================================
function renderSwissTemplate(ctx: CanvasRenderingContext2D, d: DrawCtxArgs) {
  const { isPrint, meta, top, topImgs, bestDuo, secondDuo, duoImgs, standings, standingImgs, awards } = d;
  const bg = isPrint ? '#FFFFFF' : '#111315';
  const surface = isPrint ? '#F4F4F5' : '#1A1D21';
  const ink = isPrint ? '#09090B' : '#FAFAFA';
  const muted = isPrint ? '#52525B' : '#A1A1AA';
  const border = isPrint ? '#E4E4E7' : '#27272A';
  const accent = '#F27D26';
  const green = isPrint ? '#15803D' : '#4ADE80';
  const teal = isPrint ? '#0F766E' : '#2DD4BF';
  const red = isPrint ? '#DC2626' : '#F87171';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, A4_W, A4_H);

  const m = 64;
  const cw = A4_W - m * 2;

  // Bold orange left index block + giant clean Swiss title
  ctx.fillStyle = accent;
  ctx.fillRect(m, 56, 12, 114);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillStyle = accent;
  ctx.fillText(`${meta.sport.toUpperCase()}  ·  RESULTS POSTER  ·  A4`, m + 30, 74);

  ctx.fillStyle = ink;
  drawAutoFitText(ctx, meta.tournamentName, m + 30, 126, cw - 200, 900, 52, 26, FONT_DISPLAY, 'left', 2);

  // Right stats square
  ctx.textAlign = 'right';
  ctx.font = `900 32px ${FONT_MONO}`;
  ctx.fillStyle = ink;
  ctx.fillText(`${meta.totalMatches}`, A4_W - m, 98);
  ctx.font = `700 10px ${FONT_MONO}`;
  ctx.fillStyle = muted;
  ctx.fillText('MATCHES PLAYED', A4_W - m, 124);
  ctx.fillText(meta.generatedAtLabel.toUpperCase(), A4_W - m, 152);

  ctx.fillStyle = ink;
  ctx.fillRect(m, 198, cw, 2);

  // Swiss 3-column equal grid with bold 01 / 02 / 03 numerals & rectangular portraits
  const gap = 22;
  const colW = (cw - gap * 2) / 3;
  const gridY = 228;
  const gridH = 380;

  [top[0], top[1], top[2]].forEach((p, idx) => {
    if (!p) return;
    const gx = m + idx * (colW + gap);
    roundRect(ctx, gx, gridY, colW, gridH, 12);
    ctx.fillStyle = idx === 0 && !isPrint ? '#1E1A16' : surface;
    ctx.fill();
    if (idx === 0) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Giant index number + label
    ctx.textAlign = 'left';
    ctx.font = `900 44px ${FONT_DISPLAY}`;
    ctx.fillStyle = idx === 0 ? accent : muted;
    ctx.fillText(`0${idx + 1}`, gx + 20, gridY + 38);

    ctx.textAlign = 'right';
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = idx === 0 ? accent : muted;
    ctx.fillText(idx === 0 ? 'CHAMPION' : idx === 1 ? 'SECOND' : 'THIRD', gx + colW - 20, gridY + 34);

    // Rectangular portrait
    drawRectAvatar(
      ctx,
      topImgs[idx],
      gx + 20,
      gridY + 68,
      colW - 40,
      192,
      10,
      p.name.charAt(0),
      isPrint ? '#E4E4E7' : '#09090B',
      idx === 0 ? accent : muted,
      idx === 0 ? accent : border,
      idx === 0 ? 2 : 1
    );

    ctx.fillStyle = ink;
    drawAutoFitText(ctx, p.name, gx + 20, gridY + 292, colW - 40, 800, 22, 13, FONT_DISPLAY, 'left', 2);

    ctx.textAlign = 'left';
    ctx.font = `700 11.5px ${FONT_MONO}`;
    ctx.fillStyle = muted;
    ctx.fillText(`MP ${p.score}  ·  ${p.wins}W-${p.losses}L (${p.winRate}%)`, gx + 20, gridY + 336);
    ctx.fillStyle = p.rallyPointsDiff >= 0 ? teal : red;
    ctx.fillText(`SD ${fmtSigned(p.pointsDiff)}  ·  RPD ${fmtSigned(p.rallyPointsDiff)}`, gx + 20, gridY + 358);
  });

  let y = gridY + gridH + 28;

  // Best Duo Strip
  if (bestDuo) {
    drawBestDuoBanner(ctx, bestDuo, duoImgs[0], duoImgs[1], m, y, cw, 144, {
      bg: isPrint ? '#FFF7ED' : '#1A1D21',
      border: accent,
      borderW: 2,
      kickerColor: accent,
      titleColor: ink,
      metaColor: muted,
      kpiBg: bg,
      kpiBorder: border,
      kpiLabel: muted,
      avatarRing: accent,
      avatarBg: isPrint ? '#E4E4E7' : '#09090B',
      plusBg: accent,
      plusText: '#FFFFFF',
      green,
      teal,
      amber: accent,
      radius: 12,
    });
    y += 162;
    if (secondDuo) {
      ctx.textAlign = 'left';
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(
        `02  RUNNER-UP DUO  —  ${secondDuo.p1Name} + ${secondDuo.p2Name}  ·  ${secondDuo.wins}W-${secondDuo.losses}L (${secondDuo.winRate}%)  ·  RPD ${fmtSigned(secondDuo.rallyDiff)}`,
        m,
        y + 6
      );
      y += 26;
    }
  }

  // Standings Table
  const footerReserve = (awards.length > 0 ? 114 : 0) + 90;
  if (standings.length > 0) {
    y = drawStandingsTable(ctx, standings, standingImgs, m, y + 6, cw, A4_H - footerReserve - y, {
      headerBg: isPrint ? '#18181B' : '#27272A',
      headerText: '#FFFFFF',
      rowAltBg: isPrint ? '#F4F4F5' : 'rgba(255,255,255,0.03)',
      border,
      text: ink,
      muted,
      subtle: muted,
      accent,
      green,
      teal,
      red,
      badge1: [accent, accent, '#FFFFFF'],
      badge2: [surface, border, ink],
      badge3: [surface, border, ink],
      badgeN: [bg, border, muted],
      avatarBg: isPrint ? '#E4E4E7' : '#09090B',
      radius: 8,
    }, 'STANDINGS');
  }

  if (awards.length > 0) {
    drawAwardsRow(ctx, awards, m, A4_H - 172, cw, 88, surface, border, ink, muted, 10);
  }

  // Clean Swiss footer
  ctx.fillStyle = ink;
  ctx.fillRect(m, A4_H - 66, cw, 1.5);
  ctx.textAlign = 'left';
  ctx.font = `700 10.5px ${FONT_MONO}`;
  ctx.fillStyle = muted;
  ctx.fillText(`TOTAL RALLY POINTS: ${meta.totalRallyPoints}  ·  AVG/MATCH: ${meta.avgRallyPerMatch}`, m, A4_H - 40);
  ctx.textAlign = 'right';
  ctx.fillText('SWISS MINIMAL  ·  A4 PRINT READY', A4_W - m, A4_H - 40);
}
