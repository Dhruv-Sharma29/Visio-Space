import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSynthesisSummary, toMarkdown } from '../src/utils/synthesisSummary.ts';
import { INTERVIEW_SAMPLE_STATE, INTERVIEW_SYNTHESIS_TEMPLATE } from '../src/data/interviewSynthesis.ts';
import type { BoardState, Card } from '../src/types/board.ts';

const t = '2026-01-01T00:00:00.000Z';
const card = (id: string, x: number, y: number, title: string, eyebrow = '', extra: Partial<Card> = {}): Card => ({
  id, x, y, width: 100, height: 50, color: 'yellow', title, body: '', eyebrow, zIndex: 1, rotation: 0, createdAt: t, updatedAt: t, ...extra,
});
const dot = (id: string, x: number, y: number) => ({ id, x, y, color: 'red' as const, zIndex: 9, createdAt: t });

test('sorts themes by votes, counting dots on group area and on member cards once each', () => {
  const state: BoardState = {
    cards: [
      card('a1', 10, 50, 'Quote A1', 'Interview 1', { clusterId: 'A' }),
      card('b1', 310, 50, 'Quote B1', 'Interview 2'), // no clusterId: inside B by geometry
      card('b2', 310, 120, 'Quote B2', 'Interview 10'),
      card('u1', 700, 50, 'Loose quote', 'Interview 2'),
    ],
    shapes: [],
    connectors: [],
    clusters: [
      { id: 'A', label: 'Theme A', x: 0, y: 0, width: 200, height: 200 },
      { id: 'B', label: 'Theme B', x: 300, y: 0, width: 200, height: 200 },
      { id: 'E', label: 'Empty group', x: 0, y: 400, width: 200, height: 200 },
    ],
    voteDots: [
      dot('d1', 20, 10), // A group area
      dot('d2', 320, 60), // on card b1 -> B
      dot('d3', 450, 10), // B group area
      dot('d4', 720, 60), // on loose card
      dot('d5', 2000, 2000), // on nothing
    ],
  };
  const summary = buildSynthesisSummary(state);

  assert.deepEqual(summary.themes.map(th => [th.name, th.votes]), [['Theme B', 2], ['Theme A', 1]]);
  assert.deepEqual(summary.themes[0].quotes.map(q => [q.text, q.source, q.votes]), [
    ['Quote B1', 'Interview 2', 1],
    ['Quote B2', 'Interview 10', 0],
  ]);
  assert.deepEqual(summary.unclusteredQuotes.map(q => [q.id, q.votes]), [['u1', 1]]);
  assert.equal(summary.totalQuotes, 4);
  assert.equal(summary.totalVotes, 4);
  assert.deepEqual(summary.sources, ['Interview 1', 'Interview 2', 'Interview 10']);
  assert.equal(summary.problemStatement, null);
});

test('finds the problem statement by card, text item, or group label, and ignores the placeholder', () => {
  const base: BoardState = { cards: [], shapes: [], connectors: [], clusters: [] };

  const byCard = buildSynthesisSummary({
    ...base,
    cards: [card('p', 0, 0, 'Problem statement', 'PROBLEM STATEMENT', { body: 'Teams need X because Y.' }), card('q', 500, 0, 'A quote')],
  });
  assert.equal(byCard.problemStatement, 'Teams need X because Y.');
  assert.equal(byCard.totalQuotes, 1, 'the problem statement card is not a quote');

  const byTitle = buildSynthesisSummary({ ...base, cards: [card('p', 0, 0, 'Problem statement: Teams need Z.')] });
  assert.equal(byTitle.problemStatement, 'Teams need Z.');

  const byText = buildSynthesisSummary({
    ...base,
    textItems: [{ id: 't', x: 0, y: 0, text: 'Problem statement — Teams need W.', fontSize: 20, color: '#000', width: 200, rotation: 0, zIndex: 1, createdAt: t, updatedAt: t }],
  });
  assert.equal(byText.problemStatement, 'Teams need W.');

  const byGroup = buildSynthesisSummary({
    ...base,
    cards: [card('g', 10, 50, 'Teams need V.', '', { clusterId: 'P' })],
    clusters: [{ id: 'P', label: 'Problem statement', x: 0, y: 0, width: 200, height: 200 }],
  });
  assert.equal(byGroup.problemStatement, 'Teams need V.');
  assert.equal(byGroup.themes.length, 0, 'the problem statement group is not a theme');

  const template = buildSynthesisSummary(INTERVIEW_SYNTHESIS_TEMPLATE.state);
  assert.equal(template.problemStatement, null);
});

test('onboarding sample produces three voted themes, loose quotes, and a problem statement', () => {
  const summary = buildSynthesisSummary(INTERVIEW_SAMPLE_STATE);
  assert.deepEqual(summary.themes.map(th => th.votes), [3, 2, 1]);
  assert.equal(summary.totalQuotes, 12);
  assert.equal(summary.unclusteredQuotes.length, 2);
  assert.deepEqual(summary.sources, ['Interview 1', 'Interview 2', 'Interview 3']);
  assert.match(summary.problemStatement ?? '', /^Student project teams need/);

  const md = toMarkdown(summary, 'Lab study');
  assert.match(md, /^# Lab study/);
  assert.match(md, /## Problem statement\n\nStudent project teams need/);
  assert.match(md, /### 1\. Nobody knows where equipment is right now — 3 votes/);
  assert.match(md, /- ".*" \(Interview \d\)/);
  assert.match(md, /2 quotes not grouped into a theme/);
});

test('interview notes become tagged, anonymised quote cards', async () => {
  const { parseInterviewNotes } = await import('../src/components/Import/interviewNotes.ts');
  const reps = [{ find: 'priya', replace: 'P1' }, { find: 'José', replace: 'P2' }, { find: '', replace: 'x' }];

  const lines = parseInterviewNotes('- Priya said the lab was shut.\n\n2. José and Priyanka waited.\n', 'Interview 3', 'line', reps);
  assert.deepEqual(lines.cards.map(c => [c.title, c.eyebrow]), [
    ['P1 said the lab was shut.', 'Interview 3'],
    ['P2 and Priyanka waited.', 'Interview 3'],
  ]);
  assert.equal(new Set(lines.cards.map(c => c.color)).size, 1);

  const paragraphs = parseInterviewNotes('First line\ncontinues here.\n\nSecond quote.', '', 'paragraph', []);
  assert.deepEqual(paragraphs.cards.map(c => [c.title, c.eyebrow]), [['First line continues here.', 'Interview'], ['Second quote.', 'Interview']]);

  assert.equal(parseInterviewNotes('  \n ', 'Interview 1', 'line', []).cards.length, 0);
});
