import { isTopicCode, practiceHref, topicsForLevel } from './syllabus.ts';
import type { CourseLevel, StudyMode, SyllabusTopic, TopicCode } from './syllabus.ts';

export const STATS_SCHEMA_VERSION = 1;
export const DAILY_WINDOW_DAYS = 180;
export const TOPIC_RECENT_LIMIT = 12;
export const WEEKLY_DAY_GOAL = 3;
export const MAX_TOTAL_REVIEWS = 1_000_000;

const DAY_MS = 86_400_000;
const MAX_DAILY_STREAK = 10_000;
const MAX_WEEKLY_STREAK = 2_000;
const ratingKeys = ['again', 'shaky', 'gotIt'] as const;
const studyModes = ['equations', 'definitions'] as const;
const countKeys = ['reviewed', ...ratingKeys, ...studyModes] as const;
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export class StudySummaryError extends Error {
  name = 'StudySummaryError';
}

export type Rating = 0 | 1 | 2;
export type ReviewCounts = Record<typeof countKeys[number], number>;

export interface TopicSummary extends ReviewCounts {
  recent: Rating[];
  lastPracticed: string;
}

export interface StudySummary {
  schemaVersion: typeof STATS_SCHEMA_VERSION;
  bestDailyStreak: number;
  bestWeeklyStreak: number;
  totals: ReviewCounts;
  topics: Partial<Record<TopicCode, TopicSummary>>;
  daily: Record<string, ReviewCounts>;
}

export interface StudyAttempt {
  topicCode: TopicCode;
  mode: StudyMode;
  rating: Rating;
  dateKey: string;
}

const pad = (number: number) => String(number).padStart(2, '0');

export function formatLocalDate(date = new Date()) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateKey(key: unknown): number | null {
  if (typeof key !== 'string' || key.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year < 100 ? year + 400 : year, month - 1, day));
  if (year < 100) date.setUTCFullYear(date.getUTCFullYear() - 400);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
  return Math.floor(date.getTime() / DAY_MS);
}

export function ordinalToDateKey(ordinal: number) {
  const date = new Date(ordinal * DAY_MS);
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function weekMondayOrdinal(ordinal: number) {
  // 1970-01-01 (ordinal zero) was a Thursday.
  return ordinal - (((ordinal + 3) % 7 + 7) % 7);
}

const emptyTotals = () => ({ reviewed: 0, gotIt: 0, shaky: 0, again: 0, equations: 0, definitions: 0 });

export function createEmptySummary(): StudySummary {
  return { schemaVersion: STATS_SCHEMA_VERSION, bestDailyStreak: 0, bestWeeklyStreak: 0, totals: emptyTotals(), topics: {}, daily: {} };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const isCount = (value: unknown, max = MAX_TOTAL_REVIEWS): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
const isRating = (value: unknown): value is Rating => value === 0 || value === 1 || value === 2;
const entries = (value: unknown) => isPlainObject(value) ? Object.entries(value) : [];

function hasValidCounts(raw: unknown): raw is ReviewCounts & Record<string, unknown> {
  if (!isPlainObject(raw) || !countKeys.every(key => Object.hasOwn(raw, key) && isCount(raw[key]))) return false;
  const { reviewed, gotIt, shaky, again, equations, definitions } = raw as ReviewCounts;
  return gotIt + shaky + again === reviewed && equations + definitions === reviewed;
}

function copyCounts({ reviewed, gotIt, shaky, again, equations, definitions }: ReviewCounts): ReviewCounts {
  return { reviewed, gotIt, shaky, again, equations, definitions };
}

export function normalizeStudySummary(raw: unknown): StudySummary {
  if (raw == null) return createEmptySummary();
  if (!isPlainObject(raw) || !Object.hasOwn(raw, 'schemaVersion') || raw.schemaVersion !== STATS_SCHEMA_VERSION) {
    throw new StudySummaryError('Unsupported study statistics format.');
  }
  const summary = createEmptySummary();
  if (hasValidCounts(raw.totals)) summary.totals = copyCounts(raw.totals);
  if (isCount(raw.bestDailyStreak, MAX_DAILY_STREAK)) summary.bestDailyStreak = raw.bestDailyStreak;
  if (isCount(raw.bestWeeklyStreak, MAX_WEEKLY_STREAK)) summary.bestWeeklyStreak = raw.bestWeeklyStreak;
  for (const [code, rawTopic] of entries(raw.topics)) {
    if (!isTopicCode(code) || !hasValidCounts(rawTopic)) continue;
    const { recent, lastPracticed } = rawTopic;
    if (!Array.isArray(recent) || recent.length > TOPIC_RECENT_LIMIT || ![...recent].every(isRating)
        || typeof lastPracticed !== 'string' || parseDateKey(lastPracticed) === null) continue;
    summary.topics[code] = { ...copyCounts(rawTopic), recent: [...recent], lastPracticed };
  }
  for (const [dateKey, rawDay] of entries(raw.daily)) {
    if (parseDateKey(dateKey) === null) continue;
    if (hasValidCounts(rawDay)) summary.daily[dateKey] = copyCounts(rawDay);
  }
  return summary;
}

function incrementCounts(counts: ReviewCounts, mode: StudyMode, rating: Rating): ReviewCounts {
  if (counts.reviewed >= MAX_TOTAL_REVIEWS) throw new StudySummaryError('The study statistics review limit has been reached.');
  const ratingKey = ratingKeys[rating];
  return { ...counts, reviewed: counts.reviewed + 1, [ratingKey]: counts[ratingKey] + 1, [mode]: counts[mode] + 1 };
}

export function applyStudyAttempt(summary: StudySummary, { topicCode, mode, rating, dateKey }: Record<keyof StudyAttempt, unknown>): StudySummary {
  const dateOrdinal = parseDateKey(dateKey);
  if (!isTopicCode(topicCode) || (mode !== 'equations' && mode !== 'definitions')
      || !isRating(rating) || typeof dateKey !== 'string' || dateOrdinal === null) {
    throw new StudySummaryError('Invalid study attempt.');
  }

  const totals = incrementCounts(summary.totals, mode, rating);
  const oldTopic = summary.topics[topicCode];
  const topics = { ...summary.topics, [topicCode]: {
    ...incrementCounts(oldTopic ?? emptyTotals(), mode, rating),
    recent: [...(oldTopic?.recent ?? []), rating].slice(-TOPIC_RECENT_LIMIT),
    lastPracticed: oldTopic && oldTopic.lastPracticed > dateKey ? oldTopic.lastPracticed : dateKey,
  } };
  const withAttempt = { ...summary.daily, [dateKey]: incrementCounts(summary.daily[dateKey] ?? emptyTotals(), mode, rating) };
  const datedEntries = Object.entries(withAttempt).map(([key, counts]) => [key, parseDateKey(key)!, counts] as const);
  const latestOrdinal = datedEntries.reduce((latest, [, ordinal]) => Math.max(latest, ordinal), dateOrdinal);
  const daily = Object.fromEntries(datedEntries
    .filter(([, ordinal]) => ordinal >= latestOrdinal - (DAILY_WINDOW_DAYS - 1))
    .map(([key, , counts]) => [key, counts]));
  const days = activeDays(daily, latestOrdinal);
  const { longestDailyInWindow, longestWeeklyInWindow } = habitRuns(days, latestOrdinal);
  return {
    schemaVersion: STATS_SCHEMA_VERSION, totals, topics, daily,
    bestDailyStreak: Math.max(summary.bestDailyStreak, longestDailyInWindow),
    bestWeeklyStreak: Math.max(summary.bestWeeklyStreak, longestWeeklyInWindow),
  };
}

type ActiveDay = ReviewCounts & { dateKey: string; ordinal: number };

function activeDays(daily: StudySummary['daily'], todayOrdinal: number): ActiveDay[] {
  return Object.entries(daily)
    .filter(([, day]) => day.reviewed > 0)
    .map(([dateKey, day]) => ({ ...day, dateKey, ordinal: parseDateKey(dateKey) }))
    .filter((day): day is ActiveDay => day.ordinal !== null && day.ordinal <= todayOrdinal)
    .sort((a, b) => a.ordinal - b.ordinal);
}

function longestRun(sorted: Iterable<number>, step: number) {
  let best = 0;
  let run = 0;
  let previous = -Infinity;
  for (const ordinal of sorted) {
    run = ordinal - previous === step ? run + 1 : 1;
    best = Math.max(best, run);
    previous = ordinal;
  }
  return best;
}

function runEndingAt(ordinals: { has(ordinal: number): boolean }, end: number, step: number) {
  let count = 0;
  for (let ordinal = end; ordinals.has(ordinal); ordinal -= step) count++;
  return count;
}

function habitRuns(days: ActiveDay[], todayOrdinal: number) {
  const thisMonday = weekMondayOrdinal(todayOrdinal);
  const weeks = new Map<number, { days: number; cards: number }>();
  const active = new Map<number, number>();
  for (const { ordinal, reviewed } of days) {
    active.set(ordinal, reviewed);
    const monday = weekMondayOrdinal(ordinal);
    const week = weeks.get(monday) ?? { days: 0, cards: 0 };
    week.days++;
    week.cards += reviewed;
    weeks.set(monday, week);
  }
  const qualifiedWeeks = new Set([...weeks].filter(([, week]) => week.days >= WEEKLY_DAY_GOAL).map(([monday]) => monday));
  return {
    thisMonday, weeks, active, qualifiedWeeks,
    longestDailyInWindow: longestRun(active.keys(), 1),
    longestWeeklyInWindow: longestRun(qualifiedWeeks, 7),
  };
}

export function computeHabits(summary: StudySummary, todayKey: string) {
  const today = parseDateKey(todayKey)!;
  const { thisMonday, weeks, active, qualifiedWeeks, longestDailyInWindow, longestWeeklyInWindow } =
    habitRuns(activeDays(summary.daily, today), today);
  const reviewedToday = active.get(today) ?? 0;
  const currentDaily = runEndingAt(active, reviewedToday ? today : today - 1, 1);
  const dailyStatus = reviewedToday ? 'active' : currentDaily ? 'at-risk' : 'inactive';
  const { days: activeDaysThisWeek, cards: cardsThisWeek } = weeks.get(thisMonday) ?? { days: 0, cards: 0 };
  const daysRemainingInWeek = thisMonday + 6 - today + (reviewedToday === 0 ? 1 : 0);
  const weekComplete = qualifiedWeeks.has(thisMonday);
  const weeklyStatus = weekComplete ? 'complete'
    : activeDaysThisWeek + daysRemainingInWeek >= WEEKLY_DAY_GOAL ? 'in-progress' : 'missed';
  const currentWeekly = weeklyStatus === 'missed' ? 0 : runEndingAt(qualifiedWeeks, weekComplete ? thisMonday : thisMonday - 7, 7);
  const heatmap = Array.from({ length: 84 }, (_, index) => {
    const ordinal = thisMonday - 11 * 7 + index;
    const reviewed = active.get(ordinal) ?? 0;
    return {
      dateKey: ordinalToDateKey(ordinal), reviewed,
      level: reviewed >= 10 ? 4 : reviewed >= 6 ? 3 : reviewed >= 3 ? 2 : reviewed > 0 ? 1 : 0,
      isToday: ordinal === today, isFuture: ordinal > today,
    };
  });
  return {
    currentDaily, dailyStatus, reviewedToday, longestDailyInWindow,
    longestDaily: Math.max(summary.bestDailyStreak, longestDailyInWindow),
    currentWeekly, weeklyStatus, activeDaysThisWeek, cardsThisWeek, daysRemainingInWeek,
    weeklyGoal: WEEKLY_DAY_GOAL, longestWeeklyInWindow,
    longestWeekly: Math.max(summary.bestWeeklyStreak, longestWeeklyInWindow),
    heatmap,
  };
}

type PracticedTopic = SyllabusTopic & {
  outsideLevel: boolean;
  reviewed: number;
  strength: number;
  band: 'building' | 'strong' | 'needs-focus';
  trend: 'improving' | 'slipping' | 'steady' | null;
  trendDelta: number | null;
  daysSince: number;
  isStale: boolean;
  equations: number;
  definitions: number;
};

export type TopicStrength = PracticedTopic | (SyllabusTopic & {
  outsideLevel: boolean;
  reviewed: 0;
  strength: null;
  band: 'not-started';
  trend: null;
  trendDelta: null;
  daysSince: null;
  isStale: false;
  equations: 0;
  definitions: 0;
});

function topicStrength(topic: SyllabusTopic, record: TopicSummary | undefined, today: number, outsideLevel: boolean): TopicStrength {
  const base = { ...topic, outsideLevel };
  if (!record?.reviewed) return {
    ...base, reviewed: 0, strength: null, band: 'not-started', trend: null, trendDelta: null,
    daysSince: null, isStale: false, equations: 0, definitions: 0,
  };
  const { reviewed, gotIt, shaky, equations, definitions, recent, lastPracticed } = record;
  const overallAvg = (gotIt + 0.5 * shaky) / reviewed;
  const weight = recent.length * (recent.length + 1) / 2;
  let raw = overallAvg;
  if (weight) {
    const recentAvg = recent.reduce<number>((sum, rating, index) => sum + (rating / 2) * (index + 1), 0) / weight;
    raw = 0.7 * recentAvg + 0.3 * overallAvg;
  }
  const strength = Math.round(((raw * reviewed + 1) / (reviewed + 2)) * 100);
  const band = reviewed < 3 ? 'building' : strength >= 75 ? 'strong' : strength >= 50 ? 'building' : 'needs-focus';
  let trend: PracticedTopic['trend'] = null;
  let trendDelta = null;
  if (recent.length >= 6) {
    const midpoint = Math.floor(recent.length / 2);
    const avg = (half: Rating[]) => half.reduce<number>((sum, rating) => sum + rating, 0) / (2 * half.length);
    trendDelta = Math.round((avg(recent.slice(midpoint)) - avg(recent.slice(0, midpoint))) * 100);
    trend = trendDelta >= 10 ? 'improving' : trendDelta <= -10 ? 'slipping' : 'steady';
  }
  const daysSince = Math.max(0, today - parseDateKey(lastPracticed)!);
  return { ...base, reviewed, strength, band, trend, trendDelta, daysSince, isStale: daysSince >= 14, equations, definitions };
}

export function computeTopicStrengths(summary: StudySummary, courseLevel: CourseLevel, todayKey: string) {
  const today = parseDateKey(todayKey)!;
  const inLevel = new Set(topicsForLevel(courseLevel));
  const topics = topicsForLevel('HL')
    .filter(topic => inLevel.has(topic) || (summary.topics[topic.code]?.reviewed ?? 0) > 0)
    .map(topic => topicStrength(topic, summary.topics[topic.code], today, !inLevel.has(topic)));
  const coverage = { totalTopics: inLevel.size, practicedTopics: 0, strongTopics: 0, needsFocusTopics: 0 };
  for (const topic of topics) {
    if (topic.outsideLevel || topic.reviewed === 0) continue;
    coverage.practicedTopics++;
    if (topic.band === 'strong') coverage.strongTopics++;
    if (topic.band === 'needs-focus') coverage.needsFocusTopics++;
  }
  return { topics, coverage: { ...coverage, coveragePct: Math.round(100 * coverage.practicedTopics / coverage.totalTopics) } };
}

const accuracy = (points: number, reviewed: number) => Math.round(100 * points / reviewed);

function windowAccuracy(days: ActiveDay[]) {
  const counts = days.reduce((sum, day) => ({
    points: sum.points + day.gotIt + 0.5 * day.shaky, reviewed: sum.reviewed + day.reviewed,
  }), { points: 0, reviewed: 0 });
  return counts.reviewed >= 5 ? accuracy(counts.points, counts.reviewed) : null;
}

export function computeImprovement(summary: StudySummary, topicStats: TopicStrength[], todayKey: string) {
  const days = activeDays(summary.daily, parseDateKey(todayKey)!);
  const series = days.slice(-14).map(({ dateKey, reviewed, gotIt, shaky }) => ({
    dateKey, reviewed, accuracy: accuracy(gotIt + 0.5 * shaky, reviewed),
  }));
  let previousAccuracy = null;
  let recentAccuracy = null;
  if (days.length >= 14) {
    previousAccuracy = windowAccuracy(days.slice(-14, -7));
    recentAccuracy = windowAccuracy(days.slice(-7));
  } else if (days.length >= 4) {
    const mid = Math.floor(days.length / 2);
    previousAccuracy = windowAccuracy(days.slice(0, mid));
    recentAccuracy = windowAccuracy(days.slice(mid));
  }
  const delta = previousAccuracy !== null && recentAccuracy !== null ? recentAccuracy - previousAccuracy : null;
  const ready = delta !== null;
  return {
    ready, previousAccuracy: ready ? previousAccuracy : null, recentAccuracy: ready ? recentAccuracy : null, delta, series,
    direction: delta === null ? null : delta >= 5 ? 'improving' : delta <= -5 ? 'declining' : 'steady',
    improvingTopics: topicStats.filter(topic => !topic.outsideLevel && topic.trend === 'improving'),
    slippingTopics: topicStats.filter(topic => !topic.outsideLevel && topic.trend === 'slipping'),
  };
}

export function parseExamSession(examSession: unknown, todayKey: unknown) {
  if (typeof examSession !== 'string') return null;
  const match = /^([a-z]+) +(\d{4})$/i.exec(examSession.trim());
  if (!match) return null;
  const name = match[1].toLowerCase();
  const month = months.findIndex(value => value.toLowerCase() === name || value.slice(0, 3).toLowerCase() === name);
  const year = Number(match[2]);
  const today = parseDateKey(todayKey);
  if (month < 0 || year < 2025 || year > 2040 || today === null) return null;
  const daysRemaining = parseDateKey(`${year}-${pad(month + 1)}-01`)! - today;
  return { label: `${months[month]} ${year}`, daysRemaining, weeksRemaining: Math.ceil(Math.max(0, daysRemaining) / 7), isPast: daysRemaining < 0 };
}

const label = (topic: SyllabusTopic) => `${topic.code}: ${topic.name}`;
const weakerMode = (topic: TopicStrength): StudyMode => topic.hasEquations && topic.equations <= topic.definitions ? 'equations' : 'definitions';
const action = (topic: TopicStrength, mode = weakerMode(topic)) => ({ label: `Practise ${mode}`, href: practiceHref(topic.code, mode) });
const pick = <Topic extends SyllabusTopic>(topics: Topic[], compare: (a: Topic, b: Topic) => number): Topic | undefined =>
  [...topics].sort((a, b) => compare(a, b) || Number(a.code > b.code) - Number(a.code < b.code))[0];

interface AdviceInputs {
  totals: ReviewCounts;
  habits: ReturnType<typeof computeHabits>;
  topics: TopicStrength[];
  coverage: ReturnType<typeof computeTopicStrengths>['coverage'];
  improvement: ReturnType<typeof computeImprovement>;
}

interface AdviceCard {
  id: string;
  title: string;
  description: string;
  actions: ReturnType<typeof action>[];
}

export function generateAdvice({ totals, habits, topics, coverage, improvement }: AdviceInputs,
  { courseLevel }: { courseLevel: CourseLevel }): AdviceCard[] {
  const inLevel = topics.filter(topic => courseLevel === 'HL' || !topic.hlOnly);
  const practiced = inLevel.filter((topic): topic is PracticedTopic => topic.reviewed > 0);
  const first = inLevel.find(topic => topic.code === 'A1')!;
  const cards: AdviceCard[] = [];
  const add = (id: string, title: string, description: string, actions: AdviceCard['actions']) =>
    cards.push({ id, title, description, actions });
  if (totals.reviewed === 0) {
    add('welcome', 'Start with A1: Kinematics', 'Reveal an answer and rate your recall. Your first rating will start your dashboard.',
      [action(first, 'equations'), action(first, 'definitions')]);
    return cards;
  }

  const weakest = pick(practiced.filter(topic => topic.reviewed >= 3 && topic.strength < 65), (a, b) => a.strength - b.strength);
  const rescue = pick(practiced, (a, b) => a.strength - b.strength) ?? first;
  if (habits.dailyStatus === 'at-risk' && habits.currentDaily >= 2) {
    add('streak', `Protect your ${habits.currentDaily}-day streak`, 'Rate at least one card today to keep it going.', [action(rescue)]);
  }
  if (habits.activeDaysThisWeek < WEEKLY_DAY_GOAL && habits.reviewedToday === 0) {
    const left = habits.daysRemainingInWeek;
    add('weekly', `${habits.activeDaysThisWeek}/${WEEKLY_DAY_GOAL} days this week`,
      `There ${left === 1 ? 'is' : 'are'} ${left} study ${left === 1 ? 'day' : 'days'} left this week, including today. A short session counts.`, [action(rescue)]);
  }
  const slipping = pick(practiced.filter(topic => topic.trend === 'slipping'), (a, b) => a.trendDelta! - b.trendDelta!);
  if (slipping) add('slipping', `Revisit ${label(slipping)} — recent recall dipped ${-slipping.trendDelta!} pts`,
    'Your latest ratings were lower than your earlier ones in this topic.', [action(slipping)]);
  if (weakest) add('weakest', `Focus on ${label(weakest)} (${weakest.strength}% strength)`,
    `Based on ${weakest.reviewed} cards, this is your lowest-strength topic with at least 3 reviews.`, [action(weakest)]);
  const stale = pick(practiced.filter(topic => topic.isStale), (a, b) => b.daysSince - a.daysSince);
  if (stale) add('stale', `Refresh ${label(stale)} — last practised ${stale.daysSince} days ago`,
    'Try recalling it again before checking the answers.', [action(stale)]);

  const missingMode = studyModes.find(mode => totals[mode] / totals.reviewed < 0.2);
  if (totals.reviewed >= 15 && missingMode) {
    const eligible = (topic: TopicStrength) => missingMode === 'definitions' || topic.hasEquations;
    const target = pick(practiced.filter(eligible), (a, b) => a.strength - b.strength) ?? inLevel.find(eligible)!;
    add('balance', `Make time for ${missingMode}`, `Only ${totals[missingMode]} of your ${totals.reviewed} reviews are ${missingMode}.`, [action(target, missingMode)]);
  }
  if (coverage.practicedTopics < coverage.totalTopics) {
    const gap = pick(inLevel.filter(topic => topic.reviewed === 0), () => 0)!;
    add('gap', `Explore ${label(gap)}`, `You’ve started ${coverage.practicedTopics} of ${coverage.totalTopics} ${courseLevel} topics.`, [action(gap)]);
  }
  const strongMastery = coverage.practicedTopics >= 3 && coverage.strongTopics / coverage.practicedTopics >= 0.75;
  const improved = improvement.delta !== null && improvement.delta >= 5;
  if (improved || strongMastery) {
    const codes = [...practiced, ...inLevel.filter(topic => topic.reviewed === 0)].slice(0, 3).map(topic => topic.code);
    const mixedLink = `/study?mode=both&topic=${codes.join(',')}`;
    add('momentum', 'Keep your progress going', improved
      ? `Your recall accuracy is up ${improvement.delta} points from the prior window.`
      : `${coverage.strongTopics} of your ${coverage.practicedTopics} practised topics are strong.`,
    [{ label: 'Practise a mixed deck', href: mixedLink }]);
  }
  return cards.slice(0, 4);
}

interface DashboardOptions {
  courseLevel?: CourseLevel;
  examSession?: string;
  todayKey?: string;
}

export function buildDashboardModel(summary: unknown,
  { courseLevel = 'SL', examSession = '', todayKey = formatLocalDate() }: DashboardOptions = {}) {
  const normalized = normalizeStudySummary(summary);
  const level = courseLevel === 'HL' ? 'HL' : 'SL';
  const { topics, coverage } = computeTopicStrengths(normalized, level, todayKey);
  const model = {
    courseLevel: level, todayKey, totals: normalized.totals, topics, coverage,
    habits: computeHabits(normalized, todayKey), improvement: computeImprovement(normalized, topics, todayKey),
    exam: parseExamSession(examSession, todayKey),
  };
  return { ...model, advice: generateAdvice(model, { courseLevel: level }) };
}
