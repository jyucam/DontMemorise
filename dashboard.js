import { initAuth, loadStudySummary, mapAuthError, onSession, resetStudyStats, signIn } from './auth.js';
import { THEMES, practiceHref } from './syllabus.js';
import { buildDashboardModel, computeTopicStrengths } from './study-stats.js';

const byId = id => document.getElementById(id);
const views = {
  loading: byId('dashboardLoading'),
  disabled: byId('dashboardDisabled'),
  'signed-out': byId('dashboardSignedOut'),
  'signed-in': byId('dashboardSignedIn'),
};
const dataView = byId('dashboardData');
const notice = byId('dashboardNotice');
const retryButton = byId('retrySummary');
const resetZone = byId('dashboardReset');
const resetButton = byId('resetStats');
const confirmButton = byId('confirmResetStats');
const cancelButton = byId('cancelReset');
const resetStatus = byId('resetStatus');
const scope = byId('topicScope');
const outputIds = ['dashboardGreeting', 'dashboardLevel', 'dashboardExam', 'dashboardStats', 'dashboardAdvice',
  'weeklyActivity', 'dashboardHeatmap', 'dashboardImprovement', 'extraTopics', 'dashboardTopics'];
const number = new Intl.NumberFormat();
const count = (n, singular, plural = `${singular}s`) => `${number.format(n)} ${n === 1 ? singular : plural}`;
const signed = n => `${n > 0 ? '+' : ''}${n}`;
const topicLabel = topic => `${topic.code}: ${topic.name}`;
let account = null;
let authBusy = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.setAttribute('class', className);
  if (text != null) node.textContent = text;
  return node;
}

function link(href, label) {
  const node = element('a', 'practice-link', label);
  node.setAttribute('href', href);
  return node;
}

function meter(value, max, label, className = '') {
  const node = element('progress', `dashboard-meter ${className}`);
  node.setAttribute('max', max);
  node.setAttribute('value', value);
  node.setAttribute('aria-label', label);
  return node;
}

function kpi(title, value, context, ...extras) {
  const card = element('article', 'stat-card');
  card.append(element('h3', '', title), element('p', 'stat-value', value),
    element('p', 'stat-context', context), ...extras);
  return card;
}

function renderOverview(model, displayName) {
  const { courseLevel, exam, totals, coverage, habits } = model;
  byId('dashboardGreeting').textContent = `Welcome back, ${displayName}`;
  byId('dashboardLevel').textContent = courseLevel;
  const examPill = byId('dashboardExam');
  examPill.hidden = !exam;
  examPill.textContent = !exam ? '' : exam.isPast ? `${exam.label} exam session`
    : exam.daysRemaining === 0 ? `Approximate start of ${exam.label} exams`
    : exam.daysRemaining < 7 ? `~${count(exam.daysRemaining, 'day')} until ${exam.label} exams`
    : `~${count(exam.weeksRemaining, 'week')} until ${exam.label} exams`;
  if (exam) examPill.setAttribute('title', 'Estimate based on the first day of the exam month.');
  const dailyBadge = { active: 'Active today', 'at-risk': 'At risk', inactive: 'No current streak' }[habits.dailyStatus];
  const weeklyBadge = { complete: 'Goal met', 'in-progress': 'In progress', missed: 'Goal missed' }[habits.weeklyStatus];
  const weeklyProgress = `${habits.activeDaysThisWeek}/${habits.weeklyGoal} days this week`;
  byId('dashboardStats').replaceChildren(
    kpi('Daily streak', count(habits.currentDaily, 'day'), `Best: ${count(habits.longestDaily, 'day')}`,
      element('span', `dashboard-pill ${habits.dailyStatus}`, dailyBadge)),
    kpi('Weekly streak', count(habits.currentWeekly, 'week'), `Best: ${count(habits.longestWeekly, 'week')} · ${weeklyBadge}`,
      element('p', 'stat-context', weeklyProgress), meter(Math.min(habits.activeDaysThisWeek, habits.weeklyGoal), habits.weeklyGoal, weeklyProgress)),
    kpi('Cards reviewed', number.format(totals.reviewed),
      `${number.format(totals.equations)} equations · ${number.format(totals.definitions)} definitions`),
    kpi('Syllabus coverage', `${coverage.practicedTopics}/${coverage.totalTopics} ${courseLevel}`,
      `Topics started · ${coverage.strongTopics} strong`, meter(coverage.coveragePct, 100, `${coverage.coveragePct}% of syllabus started`)),
  );
}

function renderAdvice(advice) {
  const cards = advice.map(({ title, description, actions }, index) => {
    const card = element('article', 'advice-card');
    const links = element('div', 'practice-links');
    links.append(...actions.map(({ href, label }) => link(href, label)));
    card.append(element('span', 'dashboard-pill', `Priority ${index + 1}`), element('h3', '', title),
      element('p', 'dashboard-caption', description), links);
    return card;
  });
  byId('dashboardAdvice').replaceChildren(...cards);
}

function renderHabits(habits) {
  byId('weeklyActivity').textContent = `${count(habits.cardsThisWeek, 'card')} reviewed across ${count(habits.activeDaysThisWeek, 'day')} this week. Weeks run Monday to Sunday.`;
  const heatmap = element('div', 'heatmap');
  heatmap.setAttribute('role', 'group');
  heatmap.setAttribute('aria-label', 'Activity over 12 weeks');
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
    const label = element('span', 'heatmap-label', day);
    label.setAttribute('aria-hidden', 'true');
    heatmap.append(label);
  }
  for (const { dateKey, reviewed, level, isToday, isFuture } of habits.heatmap) {
    const cell = element('span', `heat-cell heat-${level}${isToday ? ' heat-today' : ''}${isFuture ? ' heat-future' : ''}`);
    const label = `${dateKey}: ${isFuture ? 'future date' : `${count(reviewed, 'card')} reviewed`}${isToday ? ' (today)' : ''}`;
    cell.setAttribute('role', 'img');
    cell.setAttribute('aria-label', label);
    cell.setAttribute('title', label);
    heatmap.append(cell);
  }
  const legend = element('div', 'heatmap-legend');
  legend.setAttribute('aria-label', 'Shading goes from fewer to more cards reviewed');
  legend.append(element('span', '', 'Less'));
  for (let level = 0; level <= 4; level++) legend.append(element('span', `heat-cell heat-${level}`));
  legend.append(element('span', '', 'More'));
  byId('dashboardHeatmap').replaceChildren(heatmap, legend);
}

function svgElement(tag, attributes, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text != null) node.textContent = text;
  return node;
}

function accuracyChart(series) {
  const chart = svgElement('svg', { class: 'accuracy-chart', viewBox: '0 0 640 225', role: 'group',
    'aria-label': 'Recall accuracy by active study day' });
  const xStart = 70;
  const xEnd = 625;
  const top = 15;
  const baseline = 168;
  const plotHeight = baseline - top;
  for (const percent of [100, 50, 0]) {
    const y = baseline - plotHeight * percent / 100;
    chart.append(svgElement('line', { x1: xStart, y1: y, x2: xEnd, y2: y, class: 'accuracy-gridline' }),
      svgElement('text', { x: xStart - 9, y: y + 5, 'text-anchor': 'end' }, `${percent}%`));
  }
  const stride = (xEnd - xStart) / series.length;
  const width = Math.min(54, stride * 0.75);
  for (const [index, { dateKey, accuracy, reviewed }] of series.entries()) {
    const x = xStart + stride * (index + 0.5);
    const height = Math.max(2, plotHeight * accuracy / 100);
    const label = `${dateKey}: ${accuracy}% recall accuracy, ${count(reviewed, 'card')} reviewed`;
    const bar = svgElement('rect', { x: x - width / 2, y: baseline - height, width, height, rx: 3, tabindex: 0,
      role: 'img', 'aria-label': label, class: 'accuracy-bar' });
    bar.append(svgElement('title', {}, label));
    chart.append(bar);
    if (index === 0 || index === series.length - 1 || (series.length >= 5 && index === Math.floor(series.length / 2))) {
      chart.append(svgElement('text', { x, y: 193, 'text-anchor': 'middle' }, dateKey.slice(5)));
    }
  }
  chart.append(svgElement('text', { x: (xStart + xEnd) / 2, y: 220, 'text-anchor': 'middle' }, 'Active study days (MM-DD)'));
  return chart;
}

function trendTopics(title, topics, className) {
  const group = element('div', 'trend-topics');
  const pills = element('div', 'trend-pills');
  if (topics.length === 0) pills.append(element('span', 'dashboard-caption', 'None yet'));
  for (const topic of topics) {
    pills.append(element('span', `dashboard-pill ${className}`, `${topicLabel(topic)} · ${signed(topic.trendDelta)} pts`));
  }
  group.append(element('h3', '', title), pills);
  return group;
}

function renderImprovement({ ready, direction, series, delta, recentAccuracy, previousAccuracy, improvingTopics, slippingTopics }) {
  const title = !ready ? 'Keep practising to unlock trend'
    : direction === 'steady' ? 'Steady' : `${signed(delta)}% vs prior window`;
  const detail = ready ? `Recent recall accuracy: ${recentAccuracy}%. Prior window: ${previousAccuracy}%.`
    : 'The trend needs at least 4 active days and 5 ratings in each comparison window.';
  const content = [element('p', 'trend-headline', title), element('p', 'dashboard-caption', detail)];
  if (series.length) {
    content.push(accuracyChart(series), element('p', 'dashboard-caption', 'Recall accuracy counts Got it as full credit, Shaky as half, and Again as zero. Only active days are shown.'));
  }
  const groups = element('div', 'trend-groups');
  groups.append(trendTopics('Improving', improvingTopics, 'strong'), trendTopics('Needs attention', slippingTopics, 'needs-focus'));
  byId('dashboardImprovement').replaceChildren(...content, groups);
}

const bandLabels = { strong: 'Strong', building: 'Building', 'needs-focus': 'Needs focus', 'not-started': 'Not started' };

function topicRow(topic) {
  const row = element('li', 'topic-row');
  const title = element('div', 'topic-row-title');
  title.append(element('strong', '', topicLabel(topic)));
  if (topic.hlOnly) title.append(element('span', 'dashboard-pill', 'HL only'));
  const score = element('div', 'topic-score');
  score.append(element('span', 'dashboard-caption', topic.strength == null ? '—' : `${topic.strength}%`));
  if (topic.strength != null) score.append(meter(topic.strength, 100, `${topicLabel(topic)} strength: ${topic.strength}%`, topic.band));
  const details = element('div', 'topic-row-details');
  details.append(element('span', `dashboard-pill ${topic.band}`, bandLabels[topic.band]),
    element('span', 'dashboard-caption', count(topic.reviewed, 'review')));
  if (topic.trendDelta != null) {
    const delta = element('span', `dashboard-pill ${topic.trend}`, `${signed(topic.trendDelta)}%`);
    delta.setAttribute('title', `Recent recall ${topic.trend}: ${signed(topic.trendDelta)} percentage points`);
    details.append(delta);
  }
  const links = element('div', 'practice-links');
  if (topic.hasEquations) links.append(link(practiceHref(topic.code), 'Equations'));
  links.append(link(practiceHref(topic.code, 'definitions'), 'Definitions'));
  row.append(title, score, details, links);
  return row;
}

function renderTopics(model, summary) {
  const showAll = model.courseLevel === 'HL' || scope.value === 'HL';
  const topics = showAll && model.courseLevel === 'SL' ? computeTopicStrengths(summary, 'HL', model.todayKey).topics
    : model.topics.filter(topic => !topic.outsideLevel);
  byId('scopeLabel').hidden = model.courseLevel === 'HL';
  const extras = model.topics.filter(topic => topic.outsideLevel).length;
  byId('extraTopics').hidden = showAll || !extras;
  byId('extraTopics').textContent = `You’ve also practised ${count(extras, 'HL-only topic')}. Choose All topics (HL) to see them.`;
  byId('dashboardTopics').replaceChildren(...Object.entries(THEMES).map(([code, name]) => {
    const theme = element('section', 'theme-group');
    const list = element('ul', 'topic-list');
    list.append(...topics.filter(topic => topic.theme === code).map(topicRow));
    theme.append(element('h3', '', `${code} · ${name}`), list);
    return theme;
  }));
}

function renderSummary(current, summary) {
  current.summary = summary;
  current.model = buildDashboardModel(summary, current.profile);
  const { model } = current;
  renderOverview(model, current.profile.displayName || current.displayName || 'Student');
  renderAdvice(model.advice);
  renderHabits(model.habits);
  renderImprovement(model.improvement);
  renderTopics(model, summary);
  notice.hidden = true;
  dataView.hidden = false;
}

function showNotice(message, { retry = false, profile = false } = {}) {
  dataView.hidden = true;
  byId('dashboardMessage').textContent = message;
  retryButton.hidden = !retry;
  byId('dashboardProfileLink').hidden = !profile;
  notice.hidden = false;
}

function showConfirmation(show) {
  byId('confirmReset').hidden = !show;
  resetButton.hidden = show;
  resetButton.setAttribute('aria-expanded', String(show));
}

function updateResetControls() {
  resetZone.hidden = !account || account.loading;
  resetButton.disabled = confirmButton.disabled = cancelButton.disabled = authBusy || !!account?.resetting;
}

async function refresh(current) {
  current.loading = true;
  showNotice('Loading your saved study statistics…');
  updateResetControls();
  try {
    const summary = await loadStudySummary();
    if (account === current && summary) renderSummary(current, summary);
  } catch (error) {
    if (account === current) showNotice(mapAuthError(error, 'Unable to load your study statistics.'), { retry: true });
  } finally {
    current.loading = false;
    if (account === current) updateResetControls();
  }
}

function renderSession({ status, profile, user, profileLoading, profileError, deletionIncomplete, busy, error }) {
  for (const [name, view] of Object.entries(views)) view.hidden = name !== status;
  byId('dashboardSignIn').disabled = !!busy;
  byId('dashboardSignInStatus').textContent = error?.operation === 'sign-in' ? error.message : '';
  if (status === 'disabled' && error) byId('dashboardSetup').textContent = error.message;
  authBusy = !!busy;
  const uid = status === 'signed-in' && !deletionIncomplete ? user.uid : null;
  if (account && (account.uid !== uid || account.profile !== profile)) {
    account = null;
    for (const id of outputIds) byId(id).replaceChildren();
    resetStatus.textContent = '';
    showConfirmation(false);
    scope.value = 'SL';
  }
  if (uid && profile && !account) {
    account = { uid, profile, displayName: user.displayName };
    void refresh(account);
  } else if (status === 'signed-in' && !account) {
    const message = deletionIncomplete ? 'Your profile and study statistics were deleted. You can finish deleting your sign-in account from your profile page.'
      : profileLoading ? 'Loading your profile…' : profileError || 'Save your profile before tracking study statistics.';
    showNotice(message, { profile: !profileLoading });
  }
  updateResetControls();
}

byId('dashboardSignIn').addEventListener('click', () => { void signIn(); });
retryButton.addEventListener('click', () => { void refresh(account); });
scope.addEventListener('change', () => renderTopics(account.model, account.summary));
resetButton.addEventListener('click', () => {
  resetStatus.textContent = '';
  showConfirmation(true);
  confirmButton.focus();
});
cancelButton.addEventListener('click', () => {
  showConfirmation(false);
  resetButton.focus();
});
confirmButton.addEventListener('click', async () => {
  const current = account;
  current.resetting = true;
  updateResetControls();
  resetStatus.textContent = 'Resetting study statistics…';
  const result = await resetStudyStats();
  if (account !== current) return;
  current.resetting = false;
  updateResetControls();
  if (result.ok) {
    renderSummary(current, result.summary);
    showConfirmation(false);
    resetButton.focus();
  }
  resetStatus.textContent = result.ok ? 'Study statistics reset.' : result.message;
});
// A cached dashboard may belong to the account used before leaving this page.
window.addEventListener('pagehide', event => {
  if (event.persisted) views['signed-in'].hidden = true;
});
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});
onSession(renderSession);
void initAuth();
