import type { DefinitionCard, EquationCard } from './cards';
import type { Rating } from './study-stats';

export type MarkStatus = 'correct' | 'partial' | 'incorrect' | 'blank';
type Verdict = { status: MarkStatus; note?: string };

type EquationMark = {
  variables: Verdict[];
  phenomenon: Verdict;
  correctVars: number;
  partialVars: number;
  totalVars: number;
  phenomenonStatus: MarkStatus;
  suggestedRating: Rating;
};

type DefinitionMark = {
  points: { label: string; hit: boolean }[];
  warnings: string[];
  suggestedRating: Rating;
};

const stopwords = new Set(`a an the of in on to for by from with as at is are was were be been being
  that which who what it its their this these those they them he she his her you your and or but if then
  can could would will may has have had do does did each such other any all both more some same between
  about through during over under upon into across along again also where when how so one
  object body system substance particle quantity amount describe define definition
  equation formula kinematics kinematic require need experience place given`.split(/\s+/));

const forms = new Map([
  ['be', 'is are was were'], ['body', 'bodies'], ['nucleus', 'nuclei'], ['axis', 'axes'], ['gas', 'gases'], ['lens', 'lenses'],
  ['describe', 'describes described describing'], ['define', 'defined defines defining'],
  ['require', 'required requires'], ['need', 'needed needs'], ['experience', 'experiences experienced'],
  ['place', 'placed'], ['raise', 'raises raised raising'], ['conserve', 'conserved conservation conserves'],
  ['induced', 'induce induces inducing induction'], ['oppose', 'opposes opposed opposing'],
  ['emission', 'emit emits emitted emitting emissions'], ['absorption', 'absorb absorbs absorbed absorbing absorptions'],
  ['increase', 'increases increasing increased'], ['decrease', 'decreases decreasing decreased'],
  ['attract', 'attracts attracted attracting attraction'], ['repel', 'repels repelled repelling repulsion'],
  ['transfer', 'transfers transferring transferred'],
].flatMap(([root, variants]) => variants.split(' ').map(variant => [variant, root] as const)));

function stem(word: string): string {
  const form = forms.get(word);
  if (form) return form;
  if (word.length >= 5 && word !== 'series' && word !== 'species') {
    if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
    if (/(?:ss|ch|sh|x|zz)es$/.test(word)) return word.slice(0, -2);
    if (word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) return word.slice(0, -1);
  }
  return word;
}

function normalize(text: string): string {
  return text.toLowerCase()
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—−]/g, '-')
    .replace(/\*\*|<\/?sub>/gi, '').replace(/'s\b/g, '').replace(/\s+/g, ' ').trim();
}

function words(text: string): string[] {
  return (normalize(text).replace(/δ/g, ' delta ').match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
}

const aliases = [
  ['electromotive force', 'emf'], ['potential difference', 'pd', 'voltage'],
  ['gravitational potential energy', 'gpe'], ['elastic potential energy', 'epe'],
  ['kinetic energy', 'ke'], ['potential energy', 'pe'],
  ['simple harmonic motion', 'shm'], ['alternating current', 'ac'], ['direct current', 'dc'],
  ['time', 'time interval', 'time taken', 'duration', 'elapsed time'],
  ['heat', 'heat energy', 'thermal energy'],
  ['rate', 'rate of change', 'per unit time', 'with respect to time'],
  ['speed of light', 'speed of light in vacuum', 'speed of light in a vacuum'],
  ['restoring', 'restorative'], ['temperature', 'temp'], ['frequency', 'freq'], ['amplitude', 'amp'],
  ['velocity', 'vel'], ['acceleration', 'accel'], ['displacement', 'disp'],
  ['average', 'avg', 'mean'], ['maximum', 'max'], ['minimum', 'min'], ['initial', 'init'], ['constant', 'const'],
  ['perpendicular', 'normal', 'right angle'], ['net', 'resultant', 'total'],
  ['change', 'change in', 'difference in', 'delta'], ['per', 'per unit', 'divided by'],
  ['mole', 'amount of substance', 'number of moles'],
].flatMap(([canonical, ...variants]) => [canonical, ...variants].map(variant => ({ from: words(variant), to: words(canonical) })))
  .sort((a, b) => b.from.length - a.from.length);

function keyWords(text: string): string[] {
  const tokens = words(text.replace(/\bstates that\b/gi, ' '));
  const keys: string[] = [];
  // Match phrases before dropping stopwords so e.g. "difference in" doesn't consume "potential difference".
  for (let i = 0; i < tokens.length;) {
    const alias = aliases.find(({ from }) => from.every((word, offset) => word === tokens[i + offset]));
    if (alias) {
      keys.push(...alias.to);
      i += alias.from.length;
    } else {
      keys.push(tokens[i++]);
    }
  }
  return keys.filter(word => !stopwords.has(word));
}

function stripBoilerplate(text: string): string {
  return text.replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\(\s*(?:units?\s*:|involving\b)[^)]*\)/gi, ' ')
    .replace(/,?\s*\bi\.e\.[\s\S]*$/i, '')
    .replace(/\b(?:it is|and is) given by\b[\s\S]*$/i, '');
}

const contrasts = [
  'vector scalar', 'velocity speed', 'displacement distance', 'mass weight', 'energy power', 'work power',
  'resistance resistivity', 'current charge', 'frequency period', 'fission fusion', 'transverse longitudinal',
  'constructive destructive', 'series parallel', 'initial final', 'maximum minimum', 'emission absorption',
  'elastic inelastic', 'isothermal adiabatic isobaric isochoric isovolumetric', 'gravitational electric magnetic',
  'kinetic potential', 'directly inversely', 'increase decrease', 'positive negative', 'attract repel',
  'proton neutron electron', 'alpha beta gamma', 'real virtual', 'conductor insulator', 'static dynamic',
  'internal external', 'heat temperature', 'force momentum impulse pressure',
].map(group => group.split(' '));

const opposites = new Map<string, Set<string>>();
for (const group of contrasts) {
  for (const member of group) {
    const others = opposites.get(member) ?? new Set<string>();
    for (const other of group) if (other !== member) others.add(other);
    opposites.set(member, others);
  }
}

const physicsWords = new Set([...opposites.keys(), ...aliases.flatMap(({ to }) => to)]);

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
    }
    previous = row;
  }
  return previous[b.length];
}

function tokenMatches(expected: string, answer: string): boolean {
  if (expected === answer) return true;
  const limit = expected.length >= 8 ? 2 : expected.length >= 5 ? 1 : 0;
  // A different, correctly spelled physics term is not a typo (e.g. "change" for "charge").
  if (!limit || Math.abs(expected.length - answer.length) > limit || /\p{N}/u.test(expected + answer) || physicsWords.has(answer)) return false;
  const related = opposites.get(expected);
  const distance = editDistance(expected, answer);
  if (distance > limit) return false;
  // A misspelling that is at least as close to the opposite term isn't safe to credit.
  return !related || [...related].every(other => editDistance(other, answer) > distance);
}

function missingWords(expected: readonly string[], answer: ReadonlySet<string>): string[] {
  const keys = [...new Set(expected)];
  const unmatched = new Set(answer);
  return keys.filter(word => !unmatched.delete(word)).filter(word => {
    for (const candidate of unmatched) {
      if (tokenMatches(word, candidate)) {
        unmatched.delete(candidate);
        return false;
      }
    }
    return true;
  });
}

function trapWarnings(expected: readonly string[], answer: ReadonlySet<string>): string[] {
  const keys = new Set(expected);
  const warnings: string[] = [];
  for (const word of keys) {
    const related = opposites.get(word);
    if (!related || [...answer].some(candidate => tokenMatches(word, candidate))) continue;
    for (const other of related) {
      // Both terms can be intentional, e.g. "heat ... to raise the temperature".
      if (!keys.has(other) && answer.has(other)) warnings.push(`Check: ${word} vs ${other}`);
    }
  }
  return warnings;
}

function variableAlternatives(meaning: string): string[][] {
  // Parentheses are optional; known acronyms expand to the full name, keeping any qualifier.
  const alternatives = meaning.replace(/\([^)]*\)/g, '').split(/\s*\/\s*|\s+or\s+|,\s*i\.e\.\s*/i);
  if (alternatives.length === 2 && /\bor\b/i.test(meaning)) {
    const left = words(alternatives[0]);
    const right = words(alternatives[1]);
    // "branch or component currents" shares the final noun.
    if (left.length === 1 && right.length === 2) alternatives[0] += ` ${right[1]}`;
  }
  return alternatives.map(option => [...new Set(keyWords(option))]);
}

function markAnswer(answer: string, alternatives: string[][]): Verdict {
  if (!answer.trim()) return { status: 'blank' };
  const given = new Set(keyWords(answer));
  const [trap] = trapWarnings(alternatives.flat(), given);
  if (trap) return { status: 'incorrect', note: trap };

  const [best] = alternatives.map(keys => {
    const missing = missingWords(keys, given);
    return { missing, coverage: keys.length ? 1 - missing.length / keys.length : 0 };
  }).sort((a, b) => b.coverage - a.coverage);
  if (best.coverage >= 0.85) return { status: 'correct' };
  if (best.coverage >= 0.5) return { status: 'partial', note: `Missing: ${best.missing.slice(0, 3).join(', ')}` };
  return { status: 'incorrect' };
}

export function markEquationCard(
  card: Pick<EquationCard, 'vars' | 'description'>, variableAnswers: readonly string[], phenomenonAnswer: string,
): EquationMark | null {
  if (!variableAnswers.some(answer => answer.trim()) && !phenomenonAnswer.trim()) return null;

  const variables = card.vars.map(({ meaning }, index) => markAnswer(variableAnswers[index] ?? '', variableAlternatives(meaning)));
  const phenomenon = phenomenonAnswer.trim()
    ? markAnswer(phenomenonAnswer, [[...new Set(keyWords(stripBoilerplate(card.description)))]])
    : { status: 'blank', note: 'Phenomenon box left blank' } as const;
  const correctVars = variables.filter(({ status }) => status === 'correct').length;
  const partialVars = variables.filter(({ status }) => status === 'partial').length;
  const totalVars = variables.length;
  const variableScore = totalVars ? (correctVars + 0.5 * partialVars) / totalVars : 0;
  const phenomenonScore = phenomenon.status === 'correct' ? 1 : phenomenon.status === 'partial' ? 0.5 : 0;
  const score = phenomenon.status === 'blank' ? variableScore : totalVars ? 0.75 * variableScore + 0.25 * phenomenonScore : phenomenonScore;
  return { variables, phenomenon, correctVars, partialVars, totalVars, phenomenonStatus: phenomenon.status,
    suggestedRating: score >= 0.85 ? 2 : score >= 0.45 ? 1 : 0 };
}

type Point = { label: string; keys: string[]; weight: number };

const corePhrases: Point[] = [
  { label: 'directly proportional', weight: 2 }, { label: 'inversely proportional', weight: 2 },
  { label: 'constant temperature', weight: 2 }, { label: 'conductor', weight: 0.5 },
  { label: 'per unit mass', weight: 2 }, { label: 'per unit charge', weight: 2 }, { label: 'per unit volume', weight: 2 },
  { label: 'small test mass', weight: 0.5 }, { label: 'small test charge', weight: 0.5 },
  ...['potential difference', 'magnetic flux', 'induced current', 'net force', 'kinetic energy', 'potential energy',
    'electric field', 'magnetic field', 'gravitational field', 'point mass', 'point charge'].map(label => ({ label, weight: 1 })),
].map(point => ({ ...point, keys: keyWords(point.label) }));

function corePoints(prose: string, excluded: ReadonlySet<string>): Point[] {
  const tokens = keyWords(prose
    .replace(/\b(?:at (?:a|that|the) point|(?:between|across) (?:the )?two points)\b/gi, ' ')
    .replace(/\btemperature( of the conductor)? is constant\b/gi, 'constant temperature$1'));
  const points: Point[] = [];
  const seen = new Set(excluded);
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i];
    const phrase = corePhrases.find(({ keys }) => keys.every((key, offset) => key === tokens[i + offset]));
    if (phrase) {
      if (phrase.keys.some(key => !seen.has(key))) points.push(phrase);
      phrase.keys.forEach(key => seen.add(key));
      i += phrase.keys.length - 1;
    } else if (!seen.has(word)) {
      points.push({ label: word, keys: [word], weight: word === 'constant' ? 2 : 1 });
      seen.add(word);
    }
  }
  return points;
}

export function markDefinitionCard(card: Pick<DefinitionCard, 'term' | 'definition'>, answer: string): DefinitionMark | null {
  if (!answer.trim()) return null;
  const prose = stripBoilerplate(card.definition);
  const term = keyWords(card.term);
  const bold = Array.from(prose.matchAll(/\*\*([^*]+)\*\*/g), ([, span]) => {
    const label = span.replace(/<\/?sub>/gi, '').replace(/\s+/g, ' ').trim();
    // A bold span can end midway through a relation (e.g. "probability of decay per" unit time).
    return { label, keys: [...new Set(keyWords(label.replace(/\bper$/i, '')))], weight: 1 };
  }).filter(({ keys }) => keys.some(word => !term.includes(word)));

  const points = [...bold];
  if (bold.length < 2 && (bold[0]?.keys.filter(word => !term.includes(word)).length ?? 0) < 3) {
    const excluded = new Set([...term, ...bold.flatMap(({ keys }) => keys)]);
    points.push(...corePoints(prose, excluded).slice(0, 6 - points.length));
  }

  const given = new Set(keyWords(answer));
  const warnings = trapWarnings([...keyWords(prose), ...term], given);
  let totalWeight = 0;
  let hitWeight = 0;
  const rubric = points.map(({ label, keys, weight }) => {
    const hit = missingWords(keys, given).length === 0;
    totalWeight += weight;
    if (hit) hitWeight += weight;
    return { label, hit };
  });
  const coverage = totalWeight ? (hitWeight / totalWeight) * (warnings.length ? 0.5 : 1) : 0;
  return { points: rubric, warnings, suggestedRating: coverage >= 0.8 && !warnings.length ? 2 : coverage >= 0.4 ? 1 : 0 };
}
