import type { EquationCard } from './cards.ts';

export type ReferenceCell = string | { math: string; prefix?: string };

export type ReferenceBlock =
  | { type: 'label'; text: string }
  | { type: 'vector' }
  | { type: 'uncertainty'; rows: { if: string; then: string }[] }
  | { type: 'constants'; rows: { label: string; symbol: string; value: string }[] }
  | { type: 'table'; columns: string[]; rows: ReferenceCell[][]; header?: boolean; className?: string };

export interface ReferenceSection {
  title: string;
  blocks: ReferenceBlock[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function hasRows(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length > 0;
}

function isReferenceBlock(block: unknown): block is ReferenceBlock {
  if (!isRecord(block)) return false;
  switch (block.type) {
    case 'label': return typeof block.text === 'string' && block.text.trim() !== '';
    case 'vector': return true;
    case 'uncertainty': return hasRows(block.rows) && block.rows.every(row =>
      isRecord(row) && typeof row.if === 'string' && typeof row.then === 'string');
    case 'constants': return hasRows(block.rows) && block.rows.every(row =>
      isRecord(row) && typeof row.label === 'string' && typeof row.symbol === 'string' && typeof row.value === 'string');
    case 'table': {
      const { columns, rows } = block;
      return (!('header' in block) || typeof block.header === 'boolean')
        && (!('className' in block) || typeof block.className === 'string')
        && hasRows(columns) && columns.every(column => typeof column === 'string') && hasRows(rows)
        && rows.every(row => Array.isArray(row) && row.length === columns.length && row.every(cell =>
          typeof cell === 'string' || (isRecord(cell) && typeof cell.math === 'string'
            && (!('prefix' in cell) || typeof cell.prefix === 'string'))));
    }
    default: return false;
  }
}

function isReferenceSection(section: unknown): section is ReferenceSection {
  return isRecord(section) && typeof section.title === 'string' && section.title.trim() !== ''
    && hasRows(section.blocks) && section.blocks.every(isReferenceBlock);
}

export function parseBookletReferenceData(data: unknown): ReferenceSection[] {
  if (!hasRows(data) || !data.every(isReferenceSection)) {
    throw new Error('booklet-reference.json contains invalid section data');
  }
  return data;
}

export function formatTopicBadge(label: string): string {
  const match = label.match(/^([A-E])(\d+)(?:\s*:\s*(.+))?$/);
  return match ? `${match[1]}.${match[2]}${match[3] ? ` ${match[3]}` : ''}` : label;
}

export interface BookletEquationGroup {
  label: string;
  equations: EquationCard[];
  circuits?: { series: EquationCard[]; parallel: EquationCard[] };
}

const circuitRows = [
  { series: 'Current in a series circuit.', parallel: 'Current in a parallel circuit.' },
  { series: 'Potential difference in a series circuit.', parallel: 'Potential difference in a parallel circuit.' },
  { series: 'Equivalent resistance in series.', parallel: 'Equivalent resistance in parallel.' },
];

export function groupBookletEquations(equations: readonly EquationCard[]): BookletEquationGroup[] {
  const groups = new Map<string, EquationCard[]>();
  for (const card of equations) {
    const cards = groups.get(card.topicLabel);
    if (cards) cards.push(card);
    else groups.set(card.topicLabel, [card]);
  }
  return Array.from(groups, ([label, cards]) => {
    if (label !== 'B5: Current and Circuits') return { label, equations: cards };

    const byDescription = new Map(cards.map(card => [card.description, card]));
    const findCircuitCard = (description: string) => {
      const card = byDescription.get(description);
      if (!card) throw new Error('Circuit equations are missing from the data booklet source.');
      return card;
    };
    const series = circuitRows.map(row => findCircuitCard(row.series));
    const parallel = circuitRows.map(row => findCircuitCard(row.parallel));
    const circuitCards = new Set([...series, ...parallel]);
    return { label, equations: cards.filter(card => !circuitCards.has(card)), circuits: { series, parallel } };
  });
}
