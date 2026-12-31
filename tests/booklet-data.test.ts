import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { formatTopicBadge, groupBookletEquations, parseBookletReferenceData } from '../src/lib/booklet-data.ts';
import { parseEquationsData } from '../src/lib/cards.ts';

const readData = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(new URL(`../public/${file}`, import.meta.url), 'utf8'));

test('validates the real reference sections in order and preserves the column heading flags', async () => {
  const sections = parseBookletReferenceData(await readData('booklet-reference.json'));
  expect(sections.map(section => section.title)).toEqual([
    'Mathematical equations', 'Uncertainties', 'Fundamental constants', 'Metric (SI) multipliers', 'Unit conversions',
  ]);
  expect(new Set(sections.flatMap(section => section.blocks.map(block => block.type))))
    .toEqual(new Set(['table', 'label', 'vector', 'uncertainty', 'constants']));
  expect(sections[0].blocks[0]).toMatchObject({ type: 'table', header: false });
  expect(sections[3].blocks[0]).toMatchObject({ type: 'table', header: true, columns: ['Prefix', 'Abbreviation', 'Value'] });
});

test('rejects malformed section titles, block types and rows', () => {
  expect(() => parseBookletReferenceData([])).toThrow(/invalid section data/);
  expect(() => parseBookletReferenceData([{ title: ' ', blocks: [{ type: 'vector' }] }])).toThrow(/invalid section data/);
  for (const block of [
    { type: 'label', text: '' }, { type: 'unknown' }, { type: 'uncertainty', rows: [{ if: 'x' }] },
    { type: 'constants', rows: [] }, { type: 'table', columns: ['', ''], rows: [['x']] },
    { type: 'table', columns: [''], rows: [[{ math: 2 }]] },
  ]) {
    expect(() => parseBookletReferenceData([{ title: 'Reference', blocks: [block] }])).toThrow(/invalid section data/);
  }
});

test.each([
  ['prefix', { rows: [[{ math: 'x', prefix: 1 }]] }],
  ['header', { header: 'yes' }],
  ['className', { className: [] }],
])('rejects invalid optional table %s values', (_field, invalid) => {
  const block = { type: 'table', columns: ['Value'], rows: [[{ math: 'x' }]], ...invalid };
  expect(() => parseBookletReferenceData([{ title: 'Reference', blocks: [block] }])).toThrow(/invalid section data/);
});

test('formats topic badges while preserving non-topic titles', () => {
  expect(formatTopicBadge('B5: Current and Circuits')).toBe('B.5 Current and Circuits');
  expect(formatTopicBadge('D4')).toBe('D.4');
  expect(formatTopicBadge('A1 :   Kinematics')).toBe('A.1 Kinematics');
  expect(formatTopicBadge('Fundamental constants')).toBe('Fundamental constants');
});

test('groups by source topic and splits B5 circuit equations by exact description in booklet order', async () => {
  const equations = parseEquationsData(await readData('equations.json'));
  const groups = groupBookletEquations(equations);
  expect(groups.map(group => group.label)).toEqual([...new Set(equations.map(card => card.topicLabel))]);
  expect(groups[0].equations).toEqual(equations.filter(card => card.topicCode === 'A1'));
  const b5 = groups.find(group => group.label === 'B5: Current and Circuits')!;
  expect(b5.equations.map(card => card.description)).toEqual([
    'Current.', 'Potential difference.', 'Resistance.', 'Resistance of a conductor.', 'Electric power.', 'Emf and internal resistance.',
  ]);
  expect(b5.circuits?.series.map(card => card.description)).toEqual([
    'Current in a series circuit.', 'Potential difference in a series circuit.', 'Equivalent resistance in series.',
  ]);
  expect(b5.circuits?.parallel.map(card => card.description)).toEqual([
    'Current in a parallel circuit.', 'Potential difference in a parallel circuit.', 'Equivalent resistance in parallel.',
  ]);
  const edited = equations.map(card => card.description === 'Equivalent resistance in parallel.'
    ? { ...card, description: 'Equivalent resistance in parallel' } : card);
  expect(() => groupBookletEquations(edited)).toThrow('Circuit equations are missing from the data booklet source.');
});
