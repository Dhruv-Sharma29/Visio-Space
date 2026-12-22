import type { BoardState, Card, Cluster } from '../types/board';

export interface SynthesisQuote {
  id: string;
  text: string;
  /** The card's eyebrow, e.g. "Interview 3". Empty when the card has none. */
  source: string;
  votes: number;
}

export interface SynthesisTheme {
  id: string;
  name: string;
  /** Vote dots on the theme's group area or on any of its quote cards. */
  votes: number;
  quotes: SynthesisQuote[];
}

export interface SynthesisSummary {
  themes: SynthesisTheme[];
  unclusteredQuotes: SynthesisQuote[];
  totalQuotes: number;
  totalVotes: number;
  sources: string[];
  /** null when no problem statement exists or it is still the template placeholder. */
  problemStatement: string | null;
}

const PROBLEM_PREFIX = /^\s*problem statement\s*[:\-–—]?\s*/i;
const PLACEHOLDER = /<(user|need|insight)>/i;

const startsWithProblem = (value: string | undefined) => PROBLEM_PREFIX.test(value ?? '');

const inRect = (x: number, y: number, r: { x: number; y: number; width: number; height: number }) =>
  x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;

const area = (r: { width: number; height: number }) => r.width * r.height;

// Quotes are wrapped in quotation marks on export, so drop any the card already has.
const unquote = (value: string) => value.trim().replace(/^["“”]+|["“”]+$/g, '').trim();
const quoteText = (card: Card) => [unquote(card.title), unquote(card.body)].filter(Boolean).join(' — ');

/**
 * A card belongs to the group named by its clusterId; if it has none (cards dragged
 * onto a group keep no clusterId), to the smallest group containing the card's centre.
 */
function clusterOf(card: Card, clusters: Cluster[]): Cluster | undefined {
  const byId = card.clusterId ? clusters.find(c => c.id === card.clusterId) : undefined;
  if (byId) return byId;
  const cx = card.x + card.width / 2;
  const cy = card.y + card.height / 2;
  return clusters.filter(c => inRect(cx, cy, c)).sort((a, b) => area(a) - area(b))[0];
}

/**
 * Turns an interview-synthesis board into the data for a one-page summary.
 *
 * Problem statement rule (first match wins):
 * 1. a card whose eyebrow or title starts with "Problem statement" — its body, or its
 *    title without the prefix when the body is empty;
 * 2. a text item starting with "Problem statement" — the text after the prefix;
 * 3. the cards inside a group whose label starts with "Problem statement".
 * Those cards and that group are not quotes or themes. Text still containing the
 * template placeholders (<user>, <need>, <insight>) counts as not written yet.
 *
 * Votes: each dot counts once. A dot on a card votes for that card (topmost card wins)
 * and so for the card's theme; a dot on bare group area votes for that theme.
 */
export function buildSynthesisSummary(state: BoardState): SynthesisSummary {
  const clusters = state.clusters ?? [];
  const cards = state.cards ?? [];
  const dots = state.voteDots ?? [];

  const problemClusters = new Set(clusters.filter(c => startsWithProblem(c.label)).map(c => c.id));
  const problemCard = cards.find(c => startsWithProblem(c.eyebrow) || startsWithProblem(c.title));
  const problemText = (state.textItems ?? []).find(t => startsWithProblem(t.text));

  const cardCluster = new Map(cards.map(card => [card.id, clusterOf(card, clusters)]));
  const quoteCards = cards.filter(card =>
    card !== problemCard && !problemClusters.has(cardCluster.get(card.id)?.id ?? '') && quoteText(card),
  );

  let statement = '';
  if (problemCard) {
    statement = problemCard.body.trim() || problemCard.title.replace(PROBLEM_PREFIX, '').trim();
  } else if (problemText) {
    statement = problemText.text.replace(PROBLEM_PREFIX, '').trim();
  } else {
    statement = cards
      .filter(card => problemClusters.has(cardCluster.get(card.id)?.id ?? ''))
      .map(quoteText)
      .join(' ');
  }

  const cardVotes = new Map<string, number>();
  const clusterVotes = new Map<string, number>();
  const byZ = [...quoteCards].sort((a, b) => b.zIndex - a.zIndex);
  for (const dot of dots) {
    const card = byZ.find(c => inRect(dot.x, dot.y, c));
    if (card) {
      cardVotes.set(card.id, (cardVotes.get(card.id) ?? 0) + 1);
      const cluster = cardCluster.get(card.id);
      if (cluster) clusterVotes.set(cluster.id, (clusterVotes.get(cluster.id) ?? 0) + 1);
      continue;
    }
    const cluster = clusters
      .filter(c => !problemClusters.has(c.id) && inRect(dot.x, dot.y, c))
      .sort((a, b) => area(a) - area(b))[0];
    if (cluster) clusterVotes.set(cluster.id, (clusterVotes.get(cluster.id) ?? 0) + 1);
  }

  const toQuote = (card: Card): SynthesisQuote => ({
    id: card.id,
    text: quoteText(card),
    source: card.eyebrow.trim(),
    votes: cardVotes.get(card.id) ?? 0,
  });
  const byVotes = <T extends { votes: number }>(a: T, b: T) => b.votes - a.votes;

  const themes = clusters
    .filter(c => !problemClusters.has(c.id))
    .map(cluster => ({
      id: cluster.id,
      name: cluster.label.trim() || 'Untitled theme',
      votes: clusterVotes.get(cluster.id) ?? 0,
      quotes: quoteCards.filter(card => cardCluster.get(card.id) === cluster).map(toQuote).sort(byVotes),
    }))
    .filter(theme => theme.quotes.length > 0 || theme.votes > 0)
    // Array.prototype.sort is stable, so ties keep board order.
    .sort(byVotes);

  const unclusteredQuotes = quoteCards.filter(card => !cardCluster.get(card.id)).map(toQuote);

  return {
    themes,
    unclusteredQuotes,
    totalQuotes: quoteCards.length,
    totalVotes: themes.reduce((sum, t) => sum + t.votes, 0) + unclusteredQuotes.reduce((sum, q) => sum + q.votes, 0),
    sources: [...new Set(quoteCards.map(c => c.eyebrow.trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    ),
    problemStatement: statement && !PLACEHOLDER.test(statement) ? statement : null,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function toMarkdown(summary: SynthesisSummary, boardTitle: string): string {
  const lines = [`# ${boardTitle || 'Interview synthesis'}`, ''];
  lines.push(
    `${plural(summary.totalQuotes, 'quote')} from ${plural(summary.sources.length, 'source')}` +
      `${summary.sources.length ? ` (${summary.sources.join(', ')})` : ''} · ${plural(summary.totalVotes, 'vote')}`,
    '',
    '## Problem statement',
    '',
    summary.problemStatement ?? '_Not written yet._',
    '',
    '## Themes (by votes)',
    '',
  );
  if (!summary.themes.length) lines.push('_No themes yet: group related quotes and name each group._', '');
  summary.themes.forEach((theme, index) => {
    lines.push(`### ${index + 1}. ${theme.name} — ${plural(theme.votes, 'vote')}`, '');
    theme.quotes.forEach(q => lines.push(`- "${q.text}"${q.source ? ` (${q.source})` : ''}`));
    lines.push('');
  });
  if (summary.unclusteredQuotes.length) {
    lines.push(`_${plural(summary.unclusteredQuotes.length, 'quote')} not grouped into a theme._`, '');
  }
  return lines.join('\n');
}
