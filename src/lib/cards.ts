import { parseModeParam, parseTopicCode, parseTopicParam, SYLLABUS_TOPICS, TOPIC_BY_CODE } from './syllabus.ts';
import type { CourseLevel, StudyModes, SyllabusTopic, TopicCode } from './syllabus.ts';

type EquationLevel = 'Standard and Higher Level' | 'Additional Higher Level';
type EquationVariable = { symbol: string; meaning: string; unit?: string };

export interface RawEquationCard {
  section: string;
  level: EquationLevel;
  eq: string;
  vars: Array<Omit<EquationVariable, 'unit'> & { unit?: string | null }>;
  description: string;
}

export interface RawDefinitionCard {
  topic: string;
  level: CourseLevel;
  term: string;
  definition: string;
}

export interface RawDefinitionsFile {
  source?: { title: string; author: string; file: string; firstExam: number };
  definitions: RawDefinitionCard[];
}

interface CardIdentity {
  id: string;
  topicCode: TopicCode;
  topicLabel: string;
  level: CourseLevel;
  levelLabel: string;
}

export interface EquationCard extends CardIdentity {
  mode: 'equations';
  eq: string;
  vars: EquationVariable[];
  description: string;
}

export interface DefinitionCard extends CardIdentity {
  mode: 'definitions';
  term: string;
  definition: string;
}

export type StudyCard = EquationCard | DefinitionCard;
export type DefinitionListLevel = CourseLevel | 'all';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isRawVariable(value: unknown): value is RawEquationCard['vars'][number] {
  return isRecord(value) && typeof value.symbol === 'string' && typeof value.meaning === 'string'
    && (value.unit == null || typeof value.unit === 'string');
}

export function parseEquationsData(data: unknown): EquationCard[] {
  if (!Array.isArray(data) || data.length === 0) throw new Error('equations.json must contain a non-empty array');
  return data.map((card: unknown, index) => {
    if (!isRecord(card) || !hasText(card.section) || !hasText(card.eq) || !hasText(card.description)) {
      throw new Error('Every card must have a section, equation, and non-empty description');
    }
    const { section, eq, description, level, vars } = card;
    const topicCode = parseTopicCode(section);
    if (!topicCode) throw new Error(`Unknown equation topic: ${section}`);
    if (level !== 'Standard and Higher Level' && level !== 'Additional Higher Level') {
      throw new Error('Every equation must have a recognized level');
    }
    if (!Array.isArray(vars) || !vars.every(isRawVariable)) {
      throw new Error('Every equation must have a variables array with symbols and meanings');
    }
    return {
      id: `equations-${index}`, mode: 'equations', topicCode, topicLabel: section,
      level: level === 'Additional Higher Level' ? 'HL' : 'SL', levelLabel: level, eq, description,
      vars: vars.map(({ symbol, meaning, unit }) => ({ symbol, meaning, ...(unit == null ? {} : { unit }) })),
    };
  });
}

export function parseDefinitionsData(data: unknown): DefinitionCard[] {
  if (!isRecord(data) || !Array.isArray(data.definitions) || data.definitions.length === 0) {
    throw new Error('definitions.json must contain a non-empty definitions array');
  }
  return data.definitions.map((card: unknown, index): DefinitionCard => {
    if (!isRecord(card) || typeof card.topic !== 'string' || (card.level !== 'SL' && card.level !== 'HL')
        || !hasText(card.term) || !hasText(card.definition)) {
      throw new Error('Every definition must include a topic, SL/HL level, term, and non-empty definition');
    }
    const { topic, level, term, definition } = card;
    const topicCode = parseTopicCode(topic);
    if (!topicCode) throw new Error(`Unknown definition topic: ${topic}`);
    return {
      id: `definitions-${index}`, mode: 'definitions', topicCode, topicLabel: topic,
      level, levelLabel: level === 'SL' ? 'Standard Level' : 'Higher Level', term, definition,
    };
  });
}

export function matchesStudyLevel(card: StudyCard, courseLevel: CourseLevel): boolean {
  return courseLevel === 'HL' || card.level === 'SL';
}

export function matchesDefinitionListLevel(card: DefinitionCard, listLevel: DefinitionListLevel): boolean {
  return listLevel === 'all' || card.level === listLevel;
}

interface StudyFilters {
  modes: StudyModes;
  level: CourseLevel;
  topics: readonly TopicCode[];
}

export function filterStudyCards(cards: readonly StudyCard[], { modes, level, topics }: StudyFilters): StudyCard[] {
  return cards.filter(card => modes[card.mode] && matchesStudyLevel(card, level) && topics.includes(card.topicCode));
}

interface DefinitionListFilters {
  level: DefinitionListLevel;
  topics: readonly TopicCode[];
}

export function filterDefinitionList(cards: readonly StudyCard[], { level, topics }: DefinitionListFilters): DefinitionCard[] {
  return cards.filter((card): card is DefinitionCard =>
    card.mode === 'definitions' && matchesDefinitionListLevel(card, level) && topics.includes(card.topicCode));
}

export function shuffleCards<Card extends StudyCard>(cards: readonly Card[], rng = Math.random): Card[] {
  const result = [...cards];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(rng() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function availableTopicsForModes(modes: StudyModes): SyllabusTopic[] {
  return SYLLABUS_TOPICS.filter(topic => modes.definitions || (modes.equations && topic.hasEquations));
}

interface StudyFilterSelection {
  modes: StudyModes;
  topicSelection: TopicCode[] | null;
  levelChoice?: CourseLevel;
}

export function resolveInitialStudyFilters(search: string): StudyFilterSelection {
  const modes = parseModeParam(search);
  const requested = parseTopicParam(search);
  return {
    modes,
    topicSelection: requested.length
      ? availableTopicsForModes(modes).map(({ code }) => code).filter(code => requested.includes(code))
      : null,
    levelChoice: requested.some(code => TOPIC_BY_CODE[code].hlOnly) ? 'HL' : undefined,
  };
}
