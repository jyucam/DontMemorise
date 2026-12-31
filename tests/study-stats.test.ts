import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'vitest';
import { TOPIC_CODES, TOPIC_BY_CODE } from '../src/lib/syllabus.ts';
import type { StudyMode, TopicCode } from '../src/lib/syllabus.ts';
import {
  applyStudyAttempt, buildDashboardModel, computeHabits, computeImprovement, computeTopicStrengths, createEmptySummary,
  DAILY_WINDOW_DAYS, formatLocalDate, MAX_TOTAL_REVIEWS, normalizeStudySummary, ordinalToDateKey, parseDateKey,
  parseExamSession, StudySummaryError, weekMondayOrdinal,
} from '../src/lib/study-stats.ts';

import type { Rating, StudySummary } from '../src/lib/study-stats.ts';

const today = '2026-05-20';
const dateOffset = (key: string, days: number) => ordinalToDateKey(parseDateKey(key)! + days);
const add = (summary: StudySummary, dateKey: string, rating: Rating = 2, topicCode: TopicCode = 'A1', mode: StudyMode = 'equations') =>
  applyStudyAttempt(summary, { topicCode, mode, rating, dateKey });
const addRatings = (summary: StudySummary, dateKey: string, ratings: Rating[], topic: TopicCode = 'A1', mode: StudyMode = 'equations') =>
  ratings.reduce((next, rating) => add(next, dateKey, rating, topic, mode), summary);

test('formatLocalDate follows the local calendar even when UTC falls on a different day', () => {
  assert.equal(formatLocalDate(new Date(2024, 1, 29, 23, 55)), '2024-02-29');
  const moduleURL = new URL('../src/lib/study-stats.ts', import.meta.url).href;
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e',
    `import {formatLocalDate} from ${JSON.stringify(moduleURL)}; console.log(formatLocalDate(new Date('2026-03-09T05:30:00Z')));`],
  { env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '2026-03-08');
});

test('ordinals reject impossible dates and cross leap days, DST and ISO year boundaries', () => {
  for (const key of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-01-00', '2026-1-01', '2026-01-01\n', null]) {
    assert.equal(parseDateKey(key), null, key ?? undefined);
  }
  assert.equal(parseDateKey('1970-01-01'), 0);
  assert.equal(ordinalToDateKey(parseDateKey('0096-02-29')!), '0096-02-29');
  assert.equal(dateOffset('2024-02-28', 1), '2024-02-29');
  assert.equal(dateOffset('2024-02-29', 1), '2024-03-01');
  assert.equal(parseDateKey('2026-03-09')! - parseDateKey('2026-03-07')!, 2);
  for (let i = 0; i < 7; i++) assert.equal(weekMondayOrdinal(parseDateKey('2025-12-29')! + i), parseDateKey('2025-12-29'));
  assert.equal(weekMondayOrdinal(parseDateKey('1969-12-28')!), parseDateKey('1969-12-22'));
});

test('the reducer validates each attempt, never mutates input, and bounds totals and recent ratings', () => {
  const empty = createEmptySummary();
  const input = { topicCode: 'A1', mode: 'equations', rating: 2, dateKey: today };
  for (const invalid of [{ topicCode: 'D5' }, { topicCode: ['A1'] }, { mode: 'other' }, { rating: '2' }, { rating: 3 }, { dateKey: '2026-02-30' }]) {
    assert.throws(() => applyStudyAttempt(empty, { ...input, ...invalid }), { name: 'StudySummaryError', message: 'Invalid study attempt.' });
  }
  const first = applyStudyAttempt(empty, input);
  assert.deepEqual(empty, createEmptySummary());
  const second = add(first, today, 1, 'A1', 'definitions');
  assert.deepEqual(first.topics.A1?.recent, [2]);
  assert.deepEqual(second.totals, { reviewed: 2, gotIt: 1, shaky: 1, again: 0, equations: 1, definitions: 1 });
  assert.deepEqual(second.daily[today], second.totals);
  const many = addRatings(second, '2026-05-19', Array(13).fill(0));
  assert.deepEqual(many.topics.A1?.recent, Array(12).fill(0));
  assert.equal(many.topics.A1?.lastPracticed, today);
  const full = { ...empty, totals: { ...empty.totals, reviewed: MAX_TOTAL_REVIEWS, gotIt: MAX_TOTAL_REVIEWS, equations: MAX_TOTAL_REVIEWS } };
  assert.throws(() => applyStudyAttempt(full, input), /review limit/);
});

test('rolling history keeps 180 calendar dates relative to the latest day, even after backdated ratings', () => {
  let summary = createEmptySummary();
  for (let i = 0; i < DAILY_WINDOW_DAYS + 20; i++) summary = add(summary, dateOffset(today, i));
  const latest = dateOffset(today, DAILY_WINDOW_DAYS + 19);
  const earliest = dateOffset(latest, -(DAILY_WINDOW_DAYS - 1));
  assert.equal(Object.keys(summary.daily).length, 180);
  assert.equal(Object.keys(summary.daily)[0], earliest);
  assert.equal(Object.keys(summary.daily).at(-1), latest);
  const backdated = add(summary, today);
  assert.deepEqual(backdated.daily, summary.daily);
  assert.equal(backdated.totals.reviewed, summary.totals.reviewed + 1);
  assert.equal(backdated.topics.A1?.lastPracticed, latest);
  assert.equal(add(backdated, earliest).daily[earliest].reviewed, 2);
});

test('daily and weekly streaks distinguish reachable goals, at-risk days, and missed weeks', () => {
  const dates = ['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07'];
  const summary = dates.reduce((stats, key) => add(stats, key), createEmptySummary());
  const monday = computeHabits(summary, '2026-01-05');
  assert.equal(monday.weeklyStatus, 'in-progress');
  assert.equal(monday.currentWeekly, 1);
  assert.equal(monday.activeDaysThisWeek, 1);
  assert.equal(monday.cardsThisWeek, 1);
  assert.equal(monday.daysRemainingInWeek, 6);
  const wednesday = computeHabits(summary, '2026-01-07');
  assert.equal(wednesday.currentDaily, 3);
  assert.equal(wednesday.dailyStatus, 'active');
  assert.equal(wednesday.currentWeekly, 2);
  assert.equal(wednesday.weeklyStatus, 'complete');
  const thursday = computeHabits(summary, '2026-01-08');
  assert.equal(thursday.currentDaily, 3);
  assert.equal(thursday.dailyStatus, 'at-risk');
  assert.equal(thursday.daysRemainingInWeek, 4);
  assert.equal(thursday.longestDaily, 5);
  assert.equal(thursday.longestWeekly, 2);
  const sunday = computeHabits(summary, '2026-01-18');
  assert.equal(sunday.dailyStatus, 'inactive');
  assert.equal(sunday.currentDaily, 0);
  assert.equal(sunday.weeklyStatus, 'missed');
  assert.equal(sunday.currentWeekly, 0);
  const partial = add(summary, '2026-01-15');
  assert.equal(computeHabits(partial, '2026-01-17').currentWeekly, 2, 'today and Sunday keep the goal reachable');
  assert.equal(computeHabits(partial, '2026-01-18').currentWeekly, 0);
});

test('heatmap ends on Sunday, hides future reviews, and longest streaks survive pruning', () => {
  let summary = createEmptySummary();
  for (let i = 0; i < 10; i++) summary = add(summary, dateOffset('2025-12-29', i));
  summary = addRatings(summary, '2026-01-07', Array(9).fill(2));
  const habits = computeHabits(summary, '2026-01-06');
  assert.equal(habits.heatmap.length, 84);
  assert.equal(habits.heatmap[0].dateKey, '2025-10-20');
  assert.equal(habits.heatmap.at(-1)?.dateKey, '2026-01-11');
  assert.deepEqual(habits.heatmap.find(day => day.isToday), { dateKey: '2026-01-06', reviewed: 1, level: 1, isToday: true, isFuture: false });
  assert.deepEqual(habits.heatmap.find(day => day.dateKey === '2026-01-07'),
    { dateKey: '2026-01-07', reviewed: 0, level: 0, isToday: false, isFuture: true });
  assert.equal(computeHabits(summary, '2026-01-07').heatmap.find(day => day.isToday)?.level, 4);
  const pruned = add(summary, '2026-08-01');
  assert.deepEqual(Object.keys(pruned.daily), ['2026-08-01']);
  assert.equal(pruned.bestDailyStreak, 10);
  assert.equal(pruned.bestWeeklyStreak, 2);
  const after = computeHabits(pruned, '2026-08-01');
  assert.equal(after.longestDailyInWindow, 1);
  assert.equal(after.longestDaily, 10);
  assert.equal(after.longestWeeklyInWindow, 0);
  assert.equal(after.longestWeekly, 2);
});

test('topic strength weights recency, damps sparse ratings, and flags stale or extra HL practice', () => {
  let summary = add(createEmptySummary(), today, 2);
  summary = addRatings(summary, '2026-05-06', [0, 0, 0, 2, 2, 2], 'C4', 'definitions');
  summary = addRatings(summary, '2026-05-07', [2, 2, 2, 0, 0, 0], 'D4');
  summary = addRatings(summary, '2026-05-21', [0, 0, 0], 'A3');
  const { topics, coverage } = computeTopicStrengths(summary, 'SL', today);
  const byCode = (code: TopicCode) => topics.find(topic => topic.code === code)!;
  assert.equal(byCode('A1').strength, 67);
  assert.equal(byCode('A1').band, 'building');
  assert.equal(byCode('C4').strength, 61);
  assert.equal(byCode('C4').trendDelta, 100);
  assert.equal(byCode('C4').trend, 'improving');
  assert.equal(byCode('C4').daysSince, 14);
  assert.equal(byCode('C4').isStale, true);
  assert.equal(byCode('D4').trend, 'slipping');
  assert.equal(byCode('D4').outsideLevel, true);
  assert.equal(byCode('D4').isStale, false);
  assert.equal(byCode('A3').daysSince, 0);
  assert.equal(byCode('A3').band, 'needs-focus');
  assert.equal(byCode('A2').strength, null);
  assert.equal(byCode('A2').band, 'not-started');
  assert.deepEqual(coverage, { totalTopics: 19, practicedTopics: 3, strongTopics: 0, needsFocusTopics: 1, coveragePct: 16 });
  assert.equal(computeTopicStrengths(summary, 'HL', today).coverage.practicedTopics, 4);
});

test('improvement compares review-weighted windows, only uses active days and keeps up to 14 chart points', () => {
  let summary = createEmptySummary();
  for (let i = 0; i < 16; i++) summary = add(summary, dateOffset(today, i - 15), i < 9 ? 1 : 2);
  summary = add(summary, dateOffset(today, 1), 0);
  let { improvement } = buildDashboardModel(summary, { todayKey: today });
  assert.equal(improvement.series.length, 14);
  assert.equal(improvement.series.at(-1)?.dateKey, today);
  assert.equal(improvement.previousAccuracy, 50);
  assert.equal(improvement.recentAccuracy, 100);
  assert.equal(improvement.delta, 50);
  assert.equal(improvement.direction, 'improving');
  assert.deepEqual(improvement.improvingTopics.map(topic => topic.code), ['A1']);

  let short = add(createEmptySummary(), dateOffset(today, -4), 2);
  short = addRatings(short, dateOffset(today, -3), [0, 0, 0, 0]);
  short = addRatings(short, dateOffset(today, -1), Array(8).fill(2));
  assert.equal(computeImprovement(short, [], today).ready, false);
  short = addRatings(short, today, [1, 1]);
  improvement = computeImprovement(short, [], today);
  assert.equal(improvement.previousAccuracy, 20);
  assert.equal(improvement.recentAccuracy, 90);
  assert.equal(improvement.delta, 70);
  assert.deepEqual(improvement.series.at(-1), { dateKey: today, reviewed: 2, accuracy: 50 });

  let sparse = createEmptySummary();
  for (let i = 0; i < 4; i++) sparse = addRatings(sparse, dateOffset(today, i - 3), Array(i < 2 ? 4 : 1).fill(i < 2 ? 2 : 0));
  assert.equal(computeImprovement(sparse, [], today).ready, false, '10 total reviews are not enough if one window has fewer than 5');
  sparse = addRatings(sparse, today, [0, 0, 0]);
  assert.equal(computeImprovement(sparse, [], today).direction, 'declining');
  let steady = createEmptySummary();
  for (let i = 0; i < 4; i++) steady = addRatings(steady, dateOffset(today, i - 3), [1, 1, 1]);
  assert.equal(computeImprovement(steady, [], today).direction, 'steady');
});

test('advice is deterministic and capped at four, with in-level priority and definitions-only links', () => {
  const welcome = buildDashboardModel(null, { todayKey: today }).advice;
  assert.deepEqual(welcome.map(card => card.id), ['welcome']);
  assert.deepEqual(welcome[0].actions.map(action => action.href), ['/study?mode=equations&topic=A1', '/study?mode=definitions&topic=A1']);
  let summary = createEmptySummary();
  for (const code of ['E4', 'C4', 'D4'] as const) {
    const mode = TOPIC_BY_CODE[code].hasEquations ? 'equations' : 'definitions';
    summary = addRatings(summary, '2026-05-18', [2, 2, 2], code, mode);
    summary = addRatings(summary, '2026-05-19', [0, 0, 0], code, mode);
  }
  const { advice } = buildDashboardModel(summary, { todayKey: today });
  assert.deepEqual(advice, buildDashboardModel(summary, { todayKey: today }).advice);
  assert.deepEqual(advice.map(card => card.id), ['streak', 'weekly', 'slipping', 'weakest']);
  assert.match(advice[0].title, /2-day streak/);
  assert.match(advice[1].title, /2\/3 days/);
  assert.match(advice[2].title, /C4.*100 pts/);
  assert.match(advice[3].title, /C4.*39% strength/);
  for (const card of advice) assert.equal(card.actions[0].href, '/study?mode=definitions&topic=C4');
});

test('advice surfaces stale practice, mode balance, syllabus gaps and positive momentum in order', () => {
  let summary = createEmptySummary();
  for (const [code, date] of [['C4', today], ['E4', '2026-04-20'], ['D3', today]] as const) {
    summary = addRatings(summary, date, Array(5).fill(2), code, 'definitions');
  }
  const advice = buildDashboardModel(summary, { todayKey: today }).advice;
  assert.deepEqual(advice.map(card => card.id), ['stale', 'balance', 'gap', 'momentum']);
  assert.equal(advice[0].actions[0].href, '/study?mode=definitions&topic=E4');
  assert.equal(advice[1].actions[0].href, '/study?mode=equations&topic=D3');
  assert.equal(advice[2].actions[0].href, '/study?mode=equations&topic=A1');
  assert.deepEqual(advice[3].actions[0], { label: 'Practise a mixed deck', href: '/study?mode=both&topic=C4,D3,E4' });
  const nearComplete = TOPIC_CODES.filter(code => code !== 'E4' && !TOPIC_BY_CODE[code].hlOnly)
    .reduce((stats, code, i) => add(stats, today, 1, code, TOPIC_BY_CODE[code].hasEquations && i % 2 ? 'equations' : 'definitions'), createEmptySummary());
  assert.equal(buildDashboardModel(nearComplete, { todayKey: today }).advice.find(card => card.id === 'gap')?.actions[0].href,
    '/study?mode=definitions&topic=E4');
});

test('exam countdown validates month and year and uses the first of the month', () => {
  assert.deepEqual(parseExamSession(' nov 2026 ', '2026-10-22'), { label: 'November 2026', daysRemaining: 10, weeksRemaining: 2, isPast: false });
  assert.deepEqual(parseExamSession('May 2027', '2027-05-01'), { label: 'May 2027', daysRemaining: 0, weeksRemaining: 0, isPast: false });
  assert.deepEqual(parseExamSession('November 2026', '2026-11-03'), { label: 'November 2026', daysRemaining: -2, weeksRemaining: 0, isPast: true });
  for (const text of ['', 'x', 'May 27', 'November 2024', 'Dec 2041', '22 May 2027', 'Novemberr 2026', 'May 2027 exams', null]) {
    assert.equal(parseExamSession(text, today), null);
  }
});

test('normalization rejects unsupported formats and drops malformed nested entries without mutation', () => {
  assert.deepEqual(normalizeStudySummary(null), createEmptySummary());
  for (const invalid of [[], 1, {}, new Date(), { schemaVersion: '1' }, { schemaVersion: 2 }]) {
    assert.throws(() => normalizeStudySummary(invalid), { name: 'StudySummaryError', message: 'Unsupported study statistics format.' });
  }
  const valid = add(createEmptySummary(), today);
  const raw = {
    schemaVersion: 1, updatedAt: 'sentinel', bestDailyStreak: -1, bestWeeklyStreak: 2001,
    totals: { ...valid.totals, gotIt: 1.5 },
    topics: {
      A1: valid.topics.A1, D5: valid.topics.A1,
      C4: { ...valid.topics.A1, recent: [0, 3] }, D1: { ...valid.topics.A1, recent: Array(1) },
      E4: { ...valid.topics.A1, lastPracticed: '2026-04-31' }, A2: { ...valid.topics.A1, equations: 2 },
      B4: { ...valid.topics.A1, recent: Array(13).fill(2) }, E5: { ...valid.topics.A1, reviewed: MAX_TOTAL_REVIEWS + 1 },
    },
    daily: { [today]: valid.totals, '2026-02-30': valid.totals, '2026-05-19': { ...valid.totals, again: 1 } },
  };
  const result = normalizeStudySummary(raw);
  assert.deepEqual(result, { ...createEmptySummary(), topics: valid.topics, daily: valid.daily });
  result.topics.A1!.recent.push(0);
  assert.deepEqual(raw.topics.A1?.recent, [2]);
  assert.throws(() => applyStudyAttempt(valid, { topicCode: 'D5', mode: 'equations', rating: 2, dateKey: today }), StudySummaryError);
});
