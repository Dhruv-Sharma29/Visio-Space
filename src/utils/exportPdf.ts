import type Konva from 'konva';
import type { Card, Shape, Cluster, TextItem, VoteDot, ImageItem } from '../types/board';
import { toMarkdown, type SynthesisSummary } from './synthesisSummary';

// ─── Types ──────────────────────────────────────────────────────────
export type ExportFormat = 'pdf' | 'png' | 'svg' | 'json' | 'summary-md' | 'summary-pdf';
export type ExportQuality = 'standard' | 'high' | 'ultra';

export interface ExportOptions {
  format: ExportFormat;
  quality: ExportQuality;
  title: string;
  includeTitle: boolean;
  includeTimestamp: boolean;
  backgroundColor: string;
  padding: number;
}

const QUALITY_MAP: Record<ExportQuality, number> = {
  standard: 1,
  high: 2,
  ultra: 3,
};

// ─── Bounding Box Calculation ───────────────────────────────────────
/**
 * Computes the bounding box that contains all cards, shapes, and clusters,
 * so export captures the full board regardless of viewport.
 */
function computeContentBounds(
  cards: Card[],
  shapes: Shape[] = [],
  clusters: Cluster[] = [],
  padding: number = 60, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): { x: number; y: number; width: number; height: number } {
  if (cards.length === 0 && shapes.length === 0 && clusters.length === 0 && textItems.length === 0 && voteDots.length === 0 && images.length === 0) {
    return { x: 0, y: 0, width: 800, height: 600 };
  }

  const items = [
    ...cards.map(c => ({ x: c.x, y: c.y - 20, w: c.width, h: c.height + 20 })),
    ...shapes.map(s => ({ x: s.x, y: s.y, w: s.width, h: s.height })),
    ...clusters.map(c => ({ x: c.x, y: c.y - 30, w: c.width, h: c.height + 30 })),
    ...textItems.map(t => ({ x: t.x, y: t.y, w: t.width, h: t.fontSize * 2 })),
    ...voteDots.map(d => ({ x: d.x - 12, y: d.y - 12, w: 24, h: 24 })),
    ...images.map(image => ({ x: image.x, y: image.y, w: image.width, h: image.height })),
  ];

  const minX = Math.min(...items.map(i => i.x)) - padding;
  const minY = Math.min(...items.map(i => i.y)) - padding;
  const maxX = Math.max(...items.map(i => i.x + i.w)) + padding;
  const maxY = Math.max(...items.map(i => i.y + i.h)) + padding;

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

// ─── Capture Full Board ─────────────────────────────────────────────
/**
 * Temporarily repositions the stage to capture the full board content,
 * then restores the original viewport.
 */
function captureFullBoard(
  stage: Konva.Stage,
  cards: Card[],
  shapes: Shape[],
  clusters: Cluster[],
  options: ExportOptions, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): string {
  // Save current viewport
  const origX = stage.x();
  const origY = stage.y();
  const origScaleX = stage.scaleX();
  const origScaleY = stage.scaleY();
  const origWidth = stage.width();
  const origHeight = stage.height();

  const bounds = computeContentBounds(cards, shapes, clusters, options.padding, textItems, voteDots, images);
  const pixelRatio = QUALITY_MAP[options.quality];

  // Temporarily adjust stage to frame the entire board
  stage.position({ x: -bounds.x, y: -bounds.y });
  stage.scale({ x: 1, y: 1 });
  stage.width(bounds.width);
  stage.height(bounds.height);
  stage.draw();

  const dataUrl = stage.toDataURL({
    pixelRatio,
    mimeType: 'image/png',
    x: 0,
    y: 0,
    width: bounds.width,
    height: bounds.height,
  });

  // Restore original viewport
  stage.position({ x: origX, y: origY });
  stage.scale({ x: origScaleX, y: origScaleY });
  stage.width(origWidth);
  stage.height(origHeight);
  stage.draw();

  return dataUrl;
}

// ─── Export to PDF ──────────────────────────────────────────────────
export async function exportToPdf(
  stage: Konva.Stage,
  cards: Card[],
  shapes: Shape[],
  clusters: Cluster[],
  options: ExportOptions, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): Promise<void> {
  try {
    const { jsPDF } = await import('jspdf');
    const dataUrl = captureFullBoard(stage, cards, shapes, clusters, options, textItems, voteDots, images);
    const bounds = computeContentBounds(cards, shapes, clusters, options.padding, textItems, voteDots, images);

    // Determine page size — scale content to fit A4-ish proportions if very large
    const maxPageDim = 3000;
    let pageW = bounds.width;
    let pageH = bounds.height;

    if (pageW > maxPageDim || pageH > maxPageDim) {
      const scale = maxPageDim / Math.max(pageW, pageH);
      pageW *= scale;
      pageH *= scale;
    }

    // Header space
    const headerH = options.includeTitle ? 60 : 0;
    const totalH = pageH + headerH;

    const orientation = pageW > totalH ? 'landscape' : 'portrait';
    const pdf = new jsPDF({
      orientation,
      unit: 'px',
      format: [pageW, totalH],
    });

    // Background
    pdf.setFillColor(options.backgroundColor);
    pdf.rect(0, 0, pageW, totalH, 'F');

    // Title & timestamp header
    if (options.includeTitle) {
      // Title bar background
      pdf.setFillColor('#241d18');
      pdf.rect(0, 0, pageW, headerH, 'F');

      // Title text
      pdf.setFontSize(18);
      pdf.setTextColor('#f4ecd8');
      pdf.text(options.title || 'VisioSpace Board', 24, 28);

      // Timestamp
      if (options.includeTimestamp) {
        pdf.setFontSize(10);
        pdf.setTextColor('#8a7d6f');
        pdf.text(`Exported ${new Date().toLocaleString()}`, 24, 46);
      }

      // Total items count
      pdf.setFontSize(10);
      pdf.setTextColor('#8a7d6f');
      const totalItems = cards.length + shapes.length + textItems.length + voteDots.length + images.length;
      const countText = `${totalItems} item${totalItems !== 1 ? 's' : ''}`;
      pdf.text(countText, pageW - 24 - pdf.getTextWidth(countText), 28);
    }

    // Canvas image
    pdf.addImage(dataUrl, 'PNG', 0, headerH, pageW, pageH);

    // Save
    const slug = (options.title || 'visiospace-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    pdf.save(`${slug}-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (error) {
    console.error('PDF export failed:', error);
    throw new Error('Failed to export PDF. Please try again.');
  }
}

// ─── Export to PNG ──────────────────────────────────────────────────
export async function exportToPng(
  stage: Konva.Stage,
  cards: Card[],
  shapes: Shape[],
  clusters: Cluster[],
  options: ExportOptions, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): Promise<void> {
  let dataUrl = captureFullBoard(stage, cards, shapes, clusters, options, textItems, voteDots, images);

  if (options.backgroundColor && options.backgroundColor !== 'transparent') {
    dataUrl = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = options.backgroundColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  const slug = (options.title || 'visiospace-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ─── Export to SVG ──────────────────────────────────────────────────
export function exportToSvg(
  stage: Konva.Stage,
  cards: Card[],
  shapes: Shape[],
  clusters: Cluster[],
  options: ExportOptions, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): void {
  const dataUrl = captureFullBoard(stage, cards, shapes, clusters, options, textItems, voteDots, images);
  const bounds = computeContentBounds(cards, shapes, clusters, options.padding, textItems, voteDots, images);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" 
     xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${bounds.width}" height="${bounds.height}" 
     viewBox="0 0 ${bounds.width} ${bounds.height}">
  <title>${options.title || 'VisioSpace Board'}</title>
  <rect width="100%" height="100%" fill="${options.backgroundColor}"/>
  <image xlink:href="${dataUrl}" width="${bounds.width}" height="${bounds.height}"/>
</svg>`;

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = (options.title || 'visiospace-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── Export to JSON ─────────────────────────────────────────────────
export function exportToJson(
  cards: Card[],
  shapes: Shape[],
  connectors: any[],
  clusters: Cluster[],
  options: ExportOptions, textItems: TextItem[] = [], voteDots: VoteDot[] = [], images: ImageItem[] = []
): void {
  const data = {
    title: options.title,
    exportedAt: new Date().toISOString(),
    cards,
    shapes,
    connectors,
    clusters,
    textItems, voteDots, images,
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const slug = (options.title || 'visiospace-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── Synthesis summary (Markdown / PDF) ─────────────────────────────
const fileStem = (title: string) =>
  `${(title || 'visiospace-board').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary-${new Date().toISOString().slice(0, 10)}`;

export function exportSynthesisMarkdown(summary: SynthesisSummary, title: string): void {
  const blob = new Blob([toMarkdown(summary, title)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileStem(title)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** A4 text layout of the summary; jsPDF is only fetched when this runs. */
export async function exportSynthesisPdf(summary: SynthesisSummary, title: string): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 48;
  const width = pdf.internal.pageSize.getWidth() - margin * 2;
  const bottom = pdf.internal.pageSize.getHeight() - margin;
  let y = margin;

  const write = (text: string, size: number, style: 'normal' | 'bold' | 'italic' = 'normal', indent = 0, after = 4) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(size);
    // ponytail: built-in Helvetica only covers Latin-1-ish glyphs; embed a Unicode font if non-Latin notes matter.
    const safe = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, '-').replace(/→/g, '->');
    const lines: string[] = pdf.splitTextToSize(safe, width - indent);
    const lineH = size * 1.3;
    for (const line of lines) {
      if (y + lineH > bottom) {
        pdf.addPage();
        y = margin;
      }
      pdf.text(line, margin + indent, y + size);
      y += lineH;
    }
    y += after;
  };

  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  write(title || 'Interview synthesis', 20, 'bold', 0, 2);
  pdf.setTextColor('#666666');
  write(`${n(summary.totalQuotes, 'quote')} from ${summary.sources.join(', ') || 'no tagged interviews'} · ${n(summary.totalVotes, 'vote')} · ${new Date().toLocaleDateString()}`, 9, 'normal', 0, 14);
  pdf.setTextColor('#000000');

  write('Problem statement', 13, 'bold');
  write(summary.problemStatement ?? 'Not written yet.', 11, summary.problemStatement ? 'normal' : 'italic', 0, 14);

  write('Themes (by votes)', 13, 'bold');
  if (!summary.themes.length) write('No themes yet.', 10, 'italic');
  summary.themes.forEach((theme, i) => {
    write(`${i + 1}. ${theme.name} (${n(theme.votes, 'vote')})`, 11, 'bold', 0, 2);
    theme.quotes.forEach(q => write(`"${q.text}"${q.source ? ` (${q.source})` : ''}`, 9.5, 'normal', 14, 2));
    y += 8;
  });
  if (summary.unclusteredQuotes.length) {
    write(`${n(summary.unclusteredQuotes.length, 'quote')} not grouped into a theme.`, 9, 'italic');
  }

  pdf.save(`${fileStem(title)}.pdf`);
}
