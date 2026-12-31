export const THEMES = Object.freeze({
  A: 'Space, time and motion',
  B: 'The particulate nature of matter',
  C: 'Wave behaviour',
  D: 'Fields',
  E: 'Nuclear and quantum physics',
});

const topicRows = [
  ['A1', 'Kinematics'],
  ['A2', 'Forces and Momentum'],
  ['A3', 'Work, Energy and Power'],
  ['A4', 'Rigid Body Mechanics', true],
  ['A5', 'Galilean and Special Relativity', true],
  ['B1', 'Thermal Energy Transfers'],
  ['B2', 'Greenhouse Effect'],
  ['B3', 'Gas Laws'],
  ['B4', 'Thermodynamics', true],
  ['B5', 'Current and Circuits'],
  ['C1', 'Simple Harmonic Motion'],
  ['C2', 'Wave Model'],
  ['C3', 'Wave Phenomena'],
  ['C4', 'Standing Waves and Resonance', false, false],
  ['C5', 'Doppler Effect'],
  ['D1', 'Gravitational Fields'],
  ['D2', 'Electric and Magnetic Fields'],
  ['D3', 'Motion in Electromagnetic Fields'],
  ['D4', 'Induction', true],
  ['E1', 'Structure of the Atom'],
  ['E2', 'Quantum Physics', true],
  ['E3', 'Radioactive Decay'],
  ['E4', 'Fission', false, false],
  ['E5', 'Fusion and Stars'],
] as const;

export type ThemeId = keyof typeof THEMES;
export type TopicCode = typeof topicRows[number][0];
export type CourseLevel = 'SL' | 'HL';
export type StudyMode = 'equations' | 'definitions';
export type StudyModes = Record<StudyMode, boolean>;

export interface SyllabusTopic {
  readonly code: TopicCode;
  readonly name: string;
  readonly theme: ThemeId;
  readonly hlOnly: boolean;
  readonly hasEquations: boolean;
}

export const SYLLABUS_TOPICS = Object.freeze(topicRows.map<SyllabusTopic>(([code, name, hlOnly = false, hasEquations = true]) =>
  Object.freeze({ code, name, theme: code[0] as ThemeId, hlOnly, hasEquations })));

export const TOPIC_CODES = Object.freeze(SYLLABUS_TOPICS.map(topic => topic.code));
export const TOPIC_BY_CODE = Object.freeze(Object.fromEntries(SYLLABUS_TOPICS.map(topic => [topic.code, topic])) as Record<TopicCode, SyllabusTopic>);
const slTopics = Object.freeze(SYLLABUS_TOPICS.filter(topic => !topic.hlOnly));

export function isTopicCode(code: unknown): code is TopicCode {
  return typeof code === 'string' && Object.hasOwn(TOPIC_BY_CODE, code);
}

export function parseTopicCode(rawLabel: unknown): TopicCode | null {
  if (typeof rawLabel !== 'string') return null;
  const code = /^\s*([A-E][1-5])(?:\b|:)/i.exec(rawLabel)?.[1].toUpperCase();
  return isTopicCode(code) ? code : null;
}

export function parseTopicParam(search: string): TopicCode[] {
  const requested = new Set(new URLSearchParams(search).getAll('topic')
    .flatMap(value => value.split(',').map(code => code.trim().toUpperCase())));
  return TOPIC_CODES.filter(code => requested.has(code));
}

export function parseModeParam(search: string): StudyModes {
  const mode = new URLSearchParams(search).get('mode');
  return { equations: mode !== 'definitions', definitions: mode !== 'equations' };
}

export function topicsForLevel(courseLevel: CourseLevel): readonly SyllabusTopic[] {
  return courseLevel === 'HL' ? SYLLABUS_TOPICS : slTopics;
}

export function practiceHref(code: TopicCode, preferredMode?: StudyMode): string;
export function practiceHref(code: unknown, preferredMode?: StudyMode): string | null;
export function practiceHref(code: unknown, preferredMode: StudyMode = 'equations'): string | null {
  if (!isTopicCode(code)) return null;
  const mode = !TOPIC_BY_CODE[code].hasEquations || preferredMode === 'definitions' ? 'definitions' : 'equations';
  return `/study?mode=${mode}&topic=${code}`;
}
