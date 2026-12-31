import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import {
  availableTopicsForModes, filterDefinitionList, filterStudyCards, matchesDefinitionListLevel, matchesStudyLevel,
  parseDefinitionsData, parseEquationsData, resolveInitialStudyFilters, shuffleCards,
} from '../src/lib/cards.ts';
import type { RawDefinitionCard, RawEquationCard } from '../src/lib/cards.ts';
import { parseModeParam, TOPIC_CODES } from '../src/lib/syllabus.ts';

const rawEquation: RawEquationCard = {
  section: 'A1: Kinematics', level: 'Standard and Higher Level', eq: 'v = u + at',
  vars: [{ symbol: 'v', meaning: 'velocity', unit: 'm/s' }, { symbol: 'u', meaning: 'initial velocity', unit: null }],
  description: 'Velocity under constant acceleration.',
};
const rawDefinition: RawDefinitionCard = {
  topic: 'A1: Kinematics', level: 'SL', term: 'Velocity', definition: '**Rate of change** of displacement.',
};

const [slEquation, hlEquation] = parseEquationsData([rawEquation, { ...rawEquation, level: 'Additional Higher Level' }]);
const [slDefinition, hlDefinition, resonance, fission] = parseDefinitionsData({ definitions: [
  rawDefinition, { ...rawDefinition, level: 'HL' }, { ...rawDefinition, topic: 'C4' }, { ...rawDefinition, topic: 'E4' },
] });
const mixed = [slEquation, slDefinition, hlEquation, hlDefinition, resonance, fission];

test('validates and normalizes equation data without changing the source', () => {
  expect(slEquation).toEqual({
    id: 'equations-0', mode: 'equations', topicCode: 'A1', topicLabel: rawEquation.section,
    level: 'SL', levelLabel: 'Standard and Higher Level', eq: rawEquation.eq, description: rawEquation.description,
    vars: [{ symbol: 'v', meaning: 'velocity', unit: 'm/s' }, { symbol: 'u', meaning: 'initial velocity' }],
  });
  expect(hlEquation).toMatchObject({ level: 'HL', levelLabel: 'Additional Higher Level' });
  expect(rawEquation.vars[1].unit).toBeNull();
  for (const data of [null, {}, []]) expect(() => parseEquationsData(data)).toThrow(/non-empty array/);
  for (const patch of [{ section: ' ' }, { eq: 3 }, { description: '\t' }]) {
    expect(() => parseEquationsData([{ ...rawEquation, ...patch }])).toThrow(/section, equation, and non-empty description/);
  }
  expect(() => parseEquationsData([{ ...rawEquation, section: 'D5: Unknown' }])).toThrow(/Unknown equation topic/);
  expect(() => parseEquationsData([{ ...rawEquation, level: 'HL' }])).toThrow(/recognized level/);
  expect(() => parseEquationsData([{ ...rawEquation, vars: [{ symbol: 'v' }] }])).toThrow(/variables array/);
});

test('validates and normalizes definitions while retaining raw labels and markup', () => {
  expect(slDefinition).toEqual({
    id: 'definitions-0', mode: 'definitions', topicCode: 'A1', topicLabel: rawDefinition.topic,
    level: 'SL', levelLabel: 'Standard Level', term: rawDefinition.term, definition: rawDefinition.definition,
  });
  expect(hlDefinition).toMatchObject({ level: 'HL', levelLabel: 'Higher Level' });
  expect(resonance).toMatchObject({ topicCode: 'C4', topicLabel: 'C4' });
  for (const data of [null, [], { definitions: [] }]) expect(() => parseDefinitionsData(data)).toThrow(/non-empty definitions array/);
  for (const patch of [{ topic: null }, { level: 'all' }, { term: '' }, { definition: ' ' }]) {
    expect(() => parseDefinitionsData({ definitions: [{ ...rawDefinition, ...patch }] })).toThrow(/topic, SL\/HL level/);
  }
  expect(() => parseDefinitionsData({ definitions: [{ ...rawDefinition, topic: 'D5' }] })).toThrow(/Unknown definition topic/);
});

test('loads distinct card IDs for the full datasets', async () => {
  const readData = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../public/${name}`, import.meta.url), 'utf8'));
  const equations = parseEquationsData(await readData('equations.json'));
  const definitions = parseDefinitionsData(await readData('definitions.json'));
  const mixed = filterStudyCards([...equations, ...definitions], { modes: parseModeParam('?mode=both'), level: 'HL', topics: TOPIC_CODES });
  expect(equations.length).toBeGreaterThan(0);
  expect(definitions.length).toBeGreaterThan(0);
  expect(mixed).toHaveLength(equations.length + definitions.length);
  expect(new Set(mixed.map(card => card.id)).size).toBe(mixed.length);
});

test('filters mixed study decks by mode, topic, and inclusive course level', () => {
  expect(matchesStudyLevel(slEquation, 'HL')).toBe(true);
  expect(matchesStudyLevel(hlDefinition, 'SL')).toBe(false);
  expect(filterStudyCards(mixed, { modes: parseModeParam(''), level: 'HL', topics: ['A1', 'C4'] }))
    .toEqual([slEquation, slDefinition, hlEquation, hlDefinition, resonance]);
  expect(filterStudyCards(mixed, { modes: parseModeParam(''), level: 'SL', topics: ['A1'] })).toEqual([slEquation, slDefinition]);
  expect(filterStudyCards(mixed, { modes: parseModeParam('?mode=equations'), level: 'HL', topics: ['A1', 'C4', 'E4'] }))
    .toEqual([slEquation, hlEquation]);
  expect(filterStudyCards(mixed, { modes: parseModeParam('?mode=definitions'), level: 'HL', topics: ['E4'] })).toEqual([fission]);
  expect(filterStudyCards(mixed, { modes: parseModeParam(''), level: 'HL', topics: [] })).toEqual([]);
});

test('an equation-only deep link to C4 keeps an empty topic selection', () => {
  expect(resolveInitialStudyFilters('?mode=equations&topic=C4').topicSelection).toEqual([]);
  expect(resolveInitialStudyFilters('?mode=equations&topic=C4,A1').topicSelection).toEqual(['A1']);
  expect(resolveInitialStudyFilters('?mode=equations').topicSelection).toBeNull();
});

test('filters definition list levels exactly and keeps syllabus input order', () => {
  expect(matchesDefinitionListLevel(slDefinition, 'HL')).toBe(false);
  expect(matchesDefinitionListLevel(hlDefinition, 'all')).toBe(true);
  expect(filterDefinitionList(mixed, { level: 'HL', topics: ['A1', 'C4'] })).toEqual([hlDefinition]);
  expect(filterDefinitionList(mixed, { level: 'SL', topics: ['C4', 'A1'] })).toEqual([slDefinition, resonance]);
  expect(filterDefinitionList(mixed, { level: 'all', topics: ['A1'] })).toEqual([slDefinition, hlDefinition]);
});

test('lists canonical topics for the selected modes, including definitions-only topics when available', () => {
  const codes = (search: string) => availableTopicsForModes(parseModeParam(search)).map(topic => topic.code);
  expect(codes('?mode=equations')).toEqual(TOPIC_CODES.filter(code => code !== 'C4' && code !== 'E4'));
  expect(codes('?mode=definitions')).toEqual(TOPIC_CODES);
  expect(codes('?mode=both')).toEqual(TOPIC_CODES);
  expect(availableTopicsForModes({ equations: false, definitions: false })).toEqual([]);
});

test('shuffles predictably with an injected RNG without mutating the input', () => {
  const cards = Object.freeze([slEquation, slDefinition, hlEquation, hlDefinition]);
  const shuffled = shuffleCards(cards, () => 0);
  expect(shuffled).toEqual([slDefinition, hlEquation, hlDefinition, slEquation]);
  expect(shuffleCards(cards, () => 0.999)).toEqual(cards);
  expect(shuffled).not.toBe(cards);
  expect(shuffleCards([])).toEqual([]);
});
