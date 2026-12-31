import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { markDefinitionCard, markEquationCard } from '../src/lib/automark.ts';
import { parseDefinitionsData, parseEquationsData } from '../src/lib/cards.ts';

const readCards = (name: string): unknown => JSON.parse(readFileSync(new URL(`../public/${name}.json`, import.meta.url), 'utf8'));
const equations = parseEquationsData(readCards('equations'));
const definitions = parseDefinitionsData(readCards('definitions'));
const kinematics = equations.find(card => card.eq === 's = \\frac{u+v}{2} t')!;
const definition = (term: string) => definitions.find(card => card.term === term)!;

function markVariable(meaning: string, answer: string) {
  const card = equations.find(card => card.vars.some(variable => variable.meaning === meaning))!;
  const index = card.vars.findIndex(variable => variable.meaning === meaning);
  return markEquationCard(card, card.vars.map((_, i) => i === index ? answer : ''), '')!.variables[index];
}

test('whitespace-only mental recall has no automark on either card type', () => {
  expect(markEquationCard(kinematics, [' ', '\t', '', '\n'], ' \n')).toBeNull();
  expect(markDefinitionCard(definition('Velocity'), ' \t\n')).toBeNull();
});

describe('equation variables', () => {
  test.each([
    ['displacement', '  Displacement  '],
    ['displacement', 'displacment'],
    ['initial velocity', 'init velocities'],
    ['time interval', 'Time'],
    ['time interval', 'elapsed time'],
    ["spring restorative force / Hooke's law force", 'spring restoring forces'],
    ["spring restorative force / Hooke's law force", 'Hooke’s law force'],
    ['shell number / hydrogen energy level', 'hydrogen energy level'],
    ['gravitational force or weight', 'weight'],
    ['luminosity or total radiated power', 'net radiated power'],
    ['maximum displacement or amplitude', 'amp'],
    ['branch or component currents', 'branch current'],
    ['branch or component currents', 'component currents'],
    ['adiabatic, i.e. no heat loss to surroundings', 'no heat loss to surroundings'],
    ['electromotive force (emf)', 'emf'],
    ['induced electromotive force (emf)', 'induced emf'],
    ['diffraction order (integer)', 'diffraction order'],
    ['potential difference', 'voltage'],
    ['potential difference', 'pd'],
    ['component potential differences', 'component voltages'],
    ['total potential difference in parallel', 'total voltage in parallel'],
    ['speed of light in vacuum', 'speed of light'],
    ['normal force', 'force at a right angle'],
  ])('credits %s when the student writes %s', (meaning, answer) => {
    expect(markVariable(meaning, answer)).toEqual({ status: 'correct' });
  });

  test('keeps qualifiers meaningful and never treats one numeral as another', () => {
    expect(markVariable('initial velocity', 'velocity')).toEqual({ status: 'partial', note: 'Missing: initial' });
    expect(markVariable('induced electromotive force (emf)', 'emf')).toEqual({ status: 'partial', note: 'Missing: induced' });
    expect(markVariable('refractive index of medium 1', 'refractive index of medium 2')).toEqual({ status: 'partial', note: 'Missing: 1' });
    expect(markVariable('charge', 'change')).toEqual({ status: 'incorrect' });
  });

  test.each([
    ['initial velocity', 'initial speed', 'velocity vs speed'],
    ['initial velocity', 'final velocity', 'initial vs final'],
    ['displacement', 'distance', 'displacement vs distance'],
    ['maximum displacement or amplitude', 'min disp', 'maximum vs minimum'],
    ['gravitational force or weight', 'gravitational momentum', 'force vs momentum'],
    ['adiabatic, i.e. no heat loss to surroundings', 'isobaric, no heat loss to surroundings', 'adiabatic vs isobaric'],
  ])('rejects %s answered with %s', (meaning, answer, trap) => {
    expect(markVariable(meaning, answer)).toEqual({ status: 'incorrect', note: `Check: ${trap}` });
  });
});

describe('equation suggestions', () => {
  const meanings = ['displacment', 'initial velocity', 'final velocity', 'time'];

  test('does not penalize a skipped phenomenon when all variables match', () => {
    expect(markEquationCard(kinematics, meanings, '  ')).toMatchObject({
      correctVars: 4, partialVars: 0, totalVars: 4, phenomenonStatus: 'blank',
      phenomenon: { note: 'Phenomenon box left blank' }, suggestedRating: 2,
    });
  });

  test('uses cleaned phenomenon prose at 25% when answered', () => {
    expect(markEquationCard(kinematics, meanings, 'motion at constant acceleration')).toMatchObject({
      phenomenonStatus: 'correct', suggestedRating: 2,
    });
    expect(markEquationCard(kinematics, meanings, 'constant')).toMatchObject({
      phenomenon: { status: 'partial', note: 'Missing: acceleration' }, suggestedRating: 2,
    });
    expect(markEquationCard(kinematics, meanings, 'uniform circular motion')).toMatchObject({
      phenomenonStatus: 'incorrect', suggestedRating: 1,
    });
    expect(markEquationCard(kinematics, ['', 'velocity', '', ''], 'constant acceleration')).toMatchObject({
      variables: [{ status: 'blank' }, { status: 'partial' }, { status: 'blank' }, { status: 'blank' }],
      partialVars: 1, phenomenonStatus: 'correct', suggestedRating: 0,
    });
  });

  test('flags physics contrasts in the phenomenon, even with no variables answered', () => {
    expect(markEquationCard(kinematics, [], 'constant acceleration')).toMatchObject({
      phenomenonStatus: 'correct', suggestedRating: 0,
    });
    const card = equations.find(card => card.description === 'Current in a series circuit.')!;
    expect(markEquationCard(card, [], 'current in a parallel circuit')).toMatchObject({
      phenomenonStatus: 'incorrect', phenomenon: { note: 'Check: series vs parallel' }, suggestedRating: 0,
    });
  });
});

describe('definition rubrics', () => {
  test('shows both bold points for Velocity and recognizes per-unit-time wording', () => {
    const card = definition('Velocity');
    expect(markDefinitionCard(card, 'Vector: change in position per unit time')).toEqual({
      points: [{ label: 'Vector', hit: true }, { label: 'rate of change of position', hit: true }],
      warnings: [], suggestedRating: 2,
    });
    expect(markDefinitionCard(card, 'vector')?.suggestedRating).toBe(1);
    expect(markDefinitionCard(card, 'A scalar giving the rate of change of position')).toMatchObject({
      warnings: ['Check: vector vs scalar'], suggestedRating: 0,
    });
    expect(markDefinitionCard(card, '$$v = x/t$$')).toMatchObject({ suggestedRating: 0 });
  });

  test('matches Displacement concepts without accepting distance', () => {
    const card = definition('Displacement');
    expect(markDefinitionCard(card, 'Vector, total difference in position')).toEqual({
      points: [{ label: 'Vector', hit: true }, { label: 'net change in position', hit: true }],
      warnings: [], suggestedRating: 2,
    });
    expect(markDefinitionCard(card, 'Vector for the total distance traveled')).toMatchObject({
      points: [{ label: 'Vector', hit: true }, { label: 'net change in position', hit: false }],
      warnings: ['Check: displacement vs distance'], suggestedRating: 0,
    });
  });

  test('catches a contrast with the term and never credits fission as a typo for fusion', () => {
    const card = definition('Nuclear fusion');
    expect(markDefinitionCard(card, `Fission: ${card.definition}`)).toMatchObject({
      warnings: ['Check: fusion vs fission'], suggestedRating: 1,
    });
  });

  test('checks the prose of Specific heat capacity rather than crediting Heat alone', () => {
    const card = definition('Specific heat capacity');
    expect(markDefinitionCard(card, 'heat')).toMatchObject({ warnings: [], suggestedRating: 0 });
    expect(markDefinitionCard(card, 'Heat needed per unit mass to raise the temperature by one kelvin')).toMatchObject({
      points: expect.arrayContaining([{ label: 'temperature', hit: true }, { label: 'per unit mass', hit: true }]),
      warnings: [], suggestedRating: 2,
    });
  });

  test('drops an eponym-only bold point and checks Lenz’s law prose', () => {
    const card = definition("Lenz's law");
    const bareName = markDefinitionCard(card, 'Lenz')!;
    expect(bareName.suggestedRating).toBe(0);
    expect(bareName.points).toHaveLength(6);
    expect(bareName.points.every(point => !point.hit && !/lenz/i.test(point.label))).toBe(true);
    expect(markDefinitionCard(card, 'The direction of the induced current in a conductor opposes the change in magnetic flux.'))
      .toMatchObject({ suggestedRating: 2 });
  });

  test('retains direct proportionality and constant temperature for unbolded Ohm’s law', () => {
    const card = definition("Ohm's law");
    expect(markDefinitionCard(card, 'Current is directly proportional to voltage at constant temp')).toMatchObject({
      points: expect.arrayContaining([{ label: 'directly proportional', hit: true }, { label: 'constant temperature', hit: true }]),
      suggestedRating: 2,
    });
    expect(markDefinitionCard(card, 'current is inversely proportional to voltage at constant temperature')).toMatchObject({
      warnings: ['Check: directly vs inversely'], suggestedRating: 0,
    });
    expect(markDefinitionCard(card, 'V = IR')?.suggestedRating).toBe(0);
  });

  test('uses force per unit mass for Gravitational field strength, not the trailing formula', () => {
    const card = definition('Gravitational field strength');
    expect(markDefinitionCard(card, 'force per unit mass')).toMatchObject({
      points: expect.arrayContaining([{ label: 'force', hit: true }, { label: 'per unit mass', hit: true }]),
      warnings: [], suggestedRating: 2,
    });
    expect(markDefinitionCard(card, 'force per unit weight')).toMatchObject({
      warnings: ['Check: mass vs weight'], suggestedRating: 0,
    });
  });
});
