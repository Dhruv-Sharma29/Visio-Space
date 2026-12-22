import type { BoardState, BoardTemplate, Card, CardColor, Cluster, ClusterColor, Shape, ShapeColor, VoteDot } from '../types/board';

const now = new Date().toISOString();

const CARD_W = 220;
const CARD_H = 120;
const PAD_X = 28;
const PAD_TOP = 46;
const ROW = CARD_H + 20;

const card = (id: string, x: number, y: number, color: CardColor, eyebrow: string, title: string, body = '', clusterId?: string): Card => ({
  id, x, y, width: CARD_W, height: CARD_H, color, eyebrow, title, body, clusterId,
  rotation: 0, zIndex: 2, createdAt: now, updatedAt: now,
});

const note = (id: string, x: number, y: number, width: number, height: number, color: ShapeColor, text: string): Shape => ({
  id, type: 'rectangle', x, y, width, height, color, text, rotation: 0, zIndex: 1, createdAt: now, updatedAt: now,
});

/** A group at (x, y) with its quote cards stacked inside it. */
const group = (id: string, x: number, y: number, color: ClusterColor, label: string, cardColor: CardColor, quotes: Array<[string, string]>) => {
  const cluster: Cluster = { id, label, x, y, color, width: CARD_W + PAD_X * 2, height: Math.max(180, PAD_TOP + quotes.length * ROW + 8) };
  const cards = quotes.map(([source, quote], i) =>
    card(`${id}-q${i + 1}`, x + PAD_X, y + PAD_TOP + i * ROW, cardColor, source, quote, '', id));
  return { cluster, cards };
};

const dot = (id: string, x: number, y: number): VoteDot => ({ id, x, y, color: 'red', zIndex: 10, createdAt: now });

// ─── Guided template ────────────────────────────────────────────────
const STEPS: Array<[ShapeColor, string]> = [
  ['yellow', '1 · Paste notes\nImport → Interview notes. Each line becomes a quote card tagged with its interview. Anonymise names first.'],
  ['blue', '2 · Cluster\nDrag quotes that say the same thing next to each other and draw a group around them.'],
  ['green', '3 · Name themes\nRename each group as a theme: what its quotes have in common.'],
  ['pink', '4 · Vote\nEveryone places 3 vote dots on the themes that matter most.'],
  ['orange', '5 · Problem statement\nWrite it from the top themes, then Export → Synthesis summary.'],
];

const STEP_W = 290;
const STEP_GAP = 30;
const stepX = (i: number) => 60 + i * (STEP_W + STEP_GAP);
const themeA = group('is-theme-a', stepX(1), 200, 'blue', 'Theme A (rename me)', 'blue', [['Interview 1', '"Example quote: move me into a group."']]);
const themeB = group('is-theme-b', stepX(2), 200, 'green', 'Theme B (rename me)', 'green', []);

export const INTERVIEW_SYNTHESIS_TEMPLATE: BoardTemplate = {
  id: 'interview-synthesis',
  name: 'Interview synthesis',
  description: 'Raw interview notes → quotes tagged by interview → themes → dot vote → a problem statement and a one-page summary.',
  category: 'Start here',
  icon: 'affinity',
  state: {
    cards: [
      card('is-quote-1', stepX(0) + 35, 200, 'yellow', 'Interview 1', '"Example quote: one card per thing someone said."'),
      card('is-quote-2', stepX(0) + 35, 340, 'yellow', 'Interview 2', '"Each card keeps its interview label, so the summary can cite it."'),
      ...themeA.cards,
      {
        ...card('is-problem', stepX(4), 200, 'cream', 'PROBLEM STATEMENT', 'Problem statement', '<user> needs <need> because <insight>.'),
        width: STEP_W,
        height: 160,
      },
    ],
    shapes: STEPS.map(([color, text], i) => note(`is-step-${i + 1}`, stepX(i), 40, STEP_W, 120, color, text)),
    connectors: [],
    clusters: [themeA.cluster, themeB.cluster],
    textItems: [],
    voteDots: [],
    images: [],
  },
};

// ─── Onboarding sample (fictional, already anonymised) ──────────────
const P1 = 'Interview 1';
const P2 = 'Interview 2';
const P3 = 'Interview 3';

const sampleA = group('sample-a', 60, 240, 'orange', 'Nobody knows where equipment is right now', 'yellow', [
  [P1, '"The booking sheet said the multimeter was free, but someone had taken it home."'],
  [P2, '"Nobody knows who has the soldering kits right now."'],
  [P2, '"I message seniors on WhatsApp to ask where things are."'],
  [P3, '"Returning stuff is easy; finding it is the hard part."'],
]);
const sampleB = group('sample-b', 380, 240, 'pink', 'Equipment is broken when we need it', 'pink', [
  [P1, '"I walked to three labs to find one oscilloscope that worked."'],
  [P2, '"We lost a whole week waiting for the torque sensor to come back."'],
  [P3, '"Half the Raspberry Pis in the cupboard don\'t boot."'],
]);
const sampleC = group('sample-c', 700, 240, 'blue', "Students don't know what exists or what they may borrow", 'blue', [
  [P1, '"I only found out the 3D printer existed in my final year."'],
  [P2, '"There\'s a list of equipment somewhere, but it\'s an old PDF."'],
  [P3, '"I didn\'t know I was allowed to borrow kits from the physics lab."'],
]);

const header = (c: Cluster, i: number) => dot(`${c.id}-v${i}`, c.x + c.width - 24 - i * 22, c.y + 20);
const onCard = (c: Card) => dot(`${c.id}-v`, c.x + c.width - 20, c.y + c.height - 20);

export const INTERVIEW_SAMPLE_TITLE = 'Sample: finding lab equipment';

export const INTERVIEW_SAMPLE_STATE: BoardState = {
  cards: [
    ...sampleA.cards,
    ...sampleB.cards,
    ...sampleC.cards,
    card('sample-u1', 1020, 286, 'cream', P1, '"Lab assistants know where everything is, but they\'re only around in the mornings."'),
    card('sample-u2', 1020, 426, 'cream', P3, '"We planned our demo around whatever was available that day."'),
    {
      ...card('sample-problem', 660, 40, 'green', 'PROBLEM STATEMENT', 'Problem statement',
        'Student project teams need to see which lab equipment is free and working right now, because they lose days searching labs and asking seniors to find it.'),
      width: 340,
      height: 170,
    },
  ],
  shapes: [
    note('sample-howto', 60, 0, 560, 210, 'yellow', ''),
  ],
  connectors: [],
  clusters: [sampleA.cluster, sampleB.cluster, sampleC.cluster],
  // A text item, not shape text: shapes shrink multi-line text to fit.
  textItems: [{
    id: 'sample-howto-text', x: 84, y: 20, width: 512, fontSize: 20, color: '#2b2420', rotation: 0, zIndex: 3,
    createdAt: now, updatedAt: now,
    text: 'Fictional notes from 3 interviews. Your turn:\n1. New board → "Interview synthesis" template\n2. Import → Interview notes\n3. Group the quotes, name each theme, vote\n4. Export → Synthesis summary',
  }],
  voteDots: [header(sampleA.cluster, 0), header(sampleA.cluster, 1), onCard(sampleA.cards[1]), header(sampleB.cluster, 0), onCard(sampleB.cards[0]), header(sampleC.cluster, 0)],
  images: [],
};
