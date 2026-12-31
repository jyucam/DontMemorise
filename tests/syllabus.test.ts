import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { THEMES, SYLLABUS_TOPICS, TOPIC_BY_CODE, TOPIC_CODES, parseModeParam, parseTopicCode, parseTopicParam, practiceHref, topicsForLevel } from '../src/lib/syllabus.ts';
import type { RawDefinitionsFile, RawEquationCard } from '../src/lib/cards.ts';

const readJSON = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(`../public/${name}`, import.meta.url), 'utf8'));

test('syllabus matches the topic codes and SL/HL availability in both datasets', async () => {
  const [equations, { definitions }] = await Promise.all([readJSON<RawEquationCard[]>('equations.json'), readJSON<RawDefinitionsFile>('definitions.json')]);
  const uniqueCodes = (labels: string[]) => [...new Set(labels.map(parseTopicCode))].sort();
  assert.deepEqual(Object.keys(THEMES), ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(uniqueCodes(definitions.map(card => card.topic)), TOPIC_CODES);
  assert.deepEqual(uniqueCodes(equations.map(card => card.section)), TOPIC_CODES.filter(code => TOPIC_BY_CODE[code].hasEquations));
  assert.deepEqual(SYLLABUS_TOPICS.filter(topic => !topic.hasEquations).map(topic => topic.code), ['C4', 'E4']);
  assert.deepEqual(SYLLABUS_TOPICS.filter(topic => topic.hlOnly).map(topic => topic.code), ['A4', 'A5', 'B4', 'D4', 'E2']);
  const slCodes = topicsForLevel('SL').map(topic => topic.code);
  assert.equal(slCodes.length, 19);
  assert.deepEqual(uniqueCodes(definitions.filter(card => card.level === 'SL').map(card => card.topic)), slCodes);
  assert.deepEqual(uniqueCodes(equations.filter(card => card.level === 'Standard and Higher Level').map(card => card.section)),
    slCodes.filter(code => TOPIC_BY_CODE[code].hasEquations));
  assert.equal(topicsForLevel('HL').length, 24);
});

test('topic labels accept prefixes, bare codes and mixed case but reject non-canonical codes', () => {
  for (const [label, code] of [['A5: Galilean and special relativity ', 'A5'], [' C4  ', 'C4'], ['e4', 'E4'], ['\td3: Fields', 'D3']]) {
    assert.equal(parseTopicCode(label), code);
  }
  for (const label of ['D5: Missing code', 'F1', 'A10', 'A1_extra', 'topic C4', '', null, 0]) assert.equal(parseTopicCode(label), null);
});

test('topic params support repeated keys and commas, returning valid unique codes in syllabus order', () => {
  assert.deepEqual(parseTopicParam('?topic=e4,%20a1,D5&topic=A1%2C+b4&topic=E5&view=list'), ['A1', 'B4', 'E4', 'E5']);
  assert.deepEqual(parseTopicParam('?topic=C4%3A+Resonance&topic=%3Cimg%3E&topic=__proto__'), []);
  assert.deepEqual(parseTopicParam(''), []);
});

test('practice links target the Study route and definitions-only topics never route to equations', () => {
  assert.equal(practiceHref('A1'), '/study?mode=equations&topic=A1');
  assert.equal(practiceHref('A1', 'definitions'), '/study?mode=definitions&topic=A1');
  assert.equal(practiceHref('C4'), '/study?mode=definitions&topic=C4');
  assert.equal(practiceHref('E4', 'equations'), '/study?mode=definitions&topic=E4');
  assert.equal(practiceHref('D5'), null);
});

test('mode params select one card type or default to both', () => {
  expect(parseModeParam('?mode=equations&topic=A1')).toEqual({ equations: true, definitions: false });
  expect(parseModeParam('?mode=definitions')).toEqual({ equations: false, definitions: true });
  for (const search of ['?mode=both', '?mode=unknown', '?mode=', '?topic=B5', '']) {
    expect(parseModeParam(search)).toEqual({ equations: true, definitions: true });
  }
});
