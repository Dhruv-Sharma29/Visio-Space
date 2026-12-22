import type { CardColor } from '../../types/board';
import type { ParsedImport } from '../../utils/importBoard';

export interface NameReplacement {
  find: string;
  replace: string;
}

export type NotesSplit = 'line' | 'paragraph';

const COLORS: CardColor[] = ['yellow', 'blue', 'green', 'pink', 'purple', 'cream'];
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-word, case-insensitive name replacement; works for non-ASCII names too. */
export function anonymise(text: string, replacements: NameReplacement[]): string {
  return replacements.reduce((result, { find, replace }) => {
    const name = find.trim();
    if (!name) return result;
    return result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'giu'), replace);
  }, text);
}

/** One card per line (or per blank-line-separated paragraph), tagged with the interview label. */
export function parseInterviewNotes(text: string, label: string, split: NotesSplit, replacements: NameReplacement[]): ParsedImport {
  const chunks = split === 'line' ? text.split(/\r?\n/) : text.split(/\r?\n\s*\r?\n/);
  const source = label.trim() || 'Interview';
  // Same label, same colour, so quotes from one interview stay recognisable on the board.
  const color = COLORS[[...source].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % COLORS.length];
  const cards = chunks
    .map(chunk => anonymise(chunk.replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim(), replacements))
    .filter(Boolean)
    .map(title => ({ title, body: '', eyebrow: source, color }));
  return { cards, warnings: cards.length ? [] : ['Paste at least one quote.'] };
}
