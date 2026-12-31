import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../lib/auth';
import type { ProfilePreferences } from '../lib/profile-store';
import { buildDashboardModel, computeTopicStrengths } from '../lib/study-stats';
import type { StudySummary, TopicStrength } from '../lib/study-stats';
import { practiceHref, THEMES } from '../lib/syllabus';
import type { CourseLevel } from '../lib/syllabus';

type DashboardModel = ReturnType<typeof buildDashboardModel>;
const number = new Intl.NumberFormat();
const count = (n: number, singular: string, plural = `${singular}s`) => `${number.format(n)} ${n === 1 ? singular : plural}`;
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
const topicLabel = ({ code, name }: TopicStrength) => `${code}: ${name}`;

function Meter({ value, max, label, band = '' }: { value: number; max: number; label: string; band?: string }) {
  return <progress className={`dashboard-meter ${band}`} value={value} max={max} aria-label={label} />;
}

function StatCard({ title, value, context, children }: { title: string; value: string; context: string; children?: ReactNode }) {
  return (
    <article className="stat-card">
      <h3>{title}</h3><p className="stat-value">{value}</p><p className="stat-context">{context}</p>{children}
    </article>
  );
}

function Overview({ model, displayName }: { model: DashboardModel; displayName: string }) {
  const { courseLevel, exam, totals, coverage, habits } = model;
  const examLabel = !exam ? '' : exam.isPast ? `${exam.label} exam session`
    : exam.daysRemaining === 0 ? `Approximate start of ${exam.label} exams`
    : exam.daysRemaining < 7 ? `~${count(exam.daysRemaining, 'day')} until ${exam.label} exams`
    : `~${count(exam.weeksRemaining, 'week')} until ${exam.label} exams`;
  const dailyBadge = { active: 'Active today', 'at-risk': 'At risk', inactive: 'No current streak' }[habits.dailyStatus];
  const weeklyBadge = { complete: 'Goal met', 'in-progress': 'In progress', missed: 'Goal missed' }[habits.weeklyStatus];
  const weeklyProgress = `${habits.activeDaysThisWeek}/${habits.weeklyGoal} days this week`;
  return (
    <section className="dashboard-overview" aria-labelledby="dashboardGreeting">
      <div className="dashboard-hero">
        <h2 id="dashboardGreeting">Welcome back, {displayName}</h2>
        <span className="dashboard-pill">{courseLevel}</span>
        {exam && <span className="dashboard-pill exam-pill" title="Estimate based on the first day of the exam month.">{examLabel}</span>}
      </div>
      <div className="stat-grid">
        <StatCard title="Daily streak" value={count(habits.currentDaily, 'day')} context={`Best: ${count(habits.longestDaily, 'day')}`}>
          <span className={`dashboard-pill ${habits.dailyStatus}`}>{dailyBadge}</span>
        </StatCard>
        <StatCard title="Weekly streak" value={count(habits.currentWeekly, 'week')} context={`Best: ${count(habits.longestWeekly, 'week')} · ${weeklyBadge}`}>
          <p className="stat-context">{weeklyProgress}</p>
          <Meter value={Math.min(habits.activeDaysThisWeek, habits.weeklyGoal)} max={habits.weeklyGoal} label={weeklyProgress} />
        </StatCard>
        <StatCard title="Cards reviewed" value={number.format(totals.reviewed)}
          context={`${number.format(totals.equations)} equations · ${number.format(totals.definitions)} definitions`} />
        <StatCard title="Syllabus coverage" value={`${coverage.practicedTopics}/${coverage.totalTopics} ${courseLevel}`}
          context={`Topics started · ${coverage.strongTopics} strong`}>
          <Meter value={coverage.coveragePct} max={100} label={`${coverage.coveragePct}% of syllabus started`} />
        </StatCard>
      </div>
    </section>
  );
}

function Advice({ advice }: { advice: DashboardModel['advice'] }) {
  return (
    <section className="card dashboard-panel" aria-labelledby="adviceTitle">
      <h2 id="adviceTitle">Next best steps</h2>
      <p className="dashboard-caption">Suggestions based on your self-ratings and study habits.</p>
      <div className="advice-grid">
        {advice.map(({ id, title, description, actions }, index) => (
          <article className="advice-card" key={id}>
            <span className="dashboard-pill">Priority {index + 1}</span>
            <h3>{title}</h3><p className="dashboard-caption">{description}</p>
            <div className="practice-links">
              {actions.map(action => <Link key={action.href} className="practice-link" to={action.href}>{action.label}</Link>)}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Habits({ habits }: { habits: DashboardModel['habits'] }) {
  return (
    <section className="card dashboard-panel" aria-labelledby="habitsTitle">
      <h2 id="habitsTitle">Habits &amp; activity</h2>
      <p className="dashboard-caption">{count(habits.cardsThisWeek, 'card')} reviewed across {count(habits.activeDaysThisWeek, 'day')} this week. Weeks run Monday to Sunday.</p>
      <div className="heatmap" role="group" aria-label="Activity over 12 weeks">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span className="heatmap-label" key={day} aria-hidden="true">{day}</span>)}
        {habits.heatmap.map(({ dateKey, reviewed, level, isToday, isFuture }) => {
          const label = `${dateKey}: ${isFuture ? 'future date' : `${count(reviewed, 'card')} reviewed`}${isToday ? ' (today)' : ''}`;
          return <span key={dateKey} className={`heat-cell heat-${level}${isToday ? ' heat-today' : ''}${isFuture ? ' heat-future' : ''}`}
            role="img" aria-label={label} title={label} />;
        })}
      </div>
      <div className="heatmap-legend" role="group" aria-label="Shading goes from fewer to more cards reviewed">
        <span>Less</span>{[0, 1, 2, 3, 4].map(level => <span className={`heat-cell heat-${level}`} key={level} />)}<span>More</span>
      </div>
    </section>
  );
}

function AccuracyChart({ series }: { series: DashboardModel['improvement']['series'] }) {
  const xStart = 70;
  const xEnd = 625;
  const baseline = 168;
  const plotHeight = baseline - 15;
  const stride = (xEnd - xStart) / series.length;
  const width = Math.min(54, stride * 0.75);
  return (
    <svg className="accuracy-chart" viewBox="0 0 640 225" role="group" aria-label="Recall accuracy by active study day">
      {[100, 50, 0].map(percent => {
        const y = baseline - plotHeight * percent / 100;
        return <Fragment key={percent}>
          <line x1={xStart} y1={y} x2={xEnd} y2={y} className="accuracy-gridline" />
          <text x={xStart - 9} y={y + 5} textAnchor="end">{percent}%</text>
        </Fragment>;
      })}
      {series.map(({ dateKey, accuracy, reviewed }, index) => {
        const x = xStart + stride * (index + 0.5);
        const height = Math.max(2, plotHeight * accuracy / 100);
        const label = `${dateKey}: ${accuracy}% recall accuracy, ${count(reviewed, 'card')} reviewed`;
        const tick = index === 0 || index === series.length - 1 || (series.length >= 5 && index === Math.floor(series.length / 2));
        return <Fragment key={dateKey}>
          <rect className="accuracy-bar" x={x - width / 2} y={baseline - height} width={width} height={height}
            rx={3} tabIndex={0} role="img" aria-label={label}><title>{label}</title></rect>
          {tick && <text x={x} y="193" textAnchor="middle">{dateKey.slice(5)}</text>}
        </Fragment>;
      })}
      <text x={(xStart + xEnd) / 2} y="220" textAnchor="middle">Active study days (MM-DD)</text>
    </svg>
  );
}

function TrendTopics({ title, topics, band }: { title: string; topics: TopicStrength[]; band: string }) {
  return (
    <div className="trend-topics">
      <h3>{title}</h3>
      <div className="trend-pills">
        {!topics.length && <span className="dashboard-caption">None yet</span>}
        {topics.map(topic => <span className={`dashboard-pill ${band}`} key={topic.code}>{topicLabel(topic)} · {signed(topic.trendDelta!)} pts</span>)}
      </div>
    </div>
  );
}

function Improvement({ data }: { data: DashboardModel['improvement'] }) {
  const { direction, series, delta, recentAccuracy, previousAccuracy, improvingTopics, slippingTopics } = data;
  return (
    <section className="card dashboard-panel" aria-labelledby="improvementTitle">
      <h2 id="improvementTitle">Improvement &amp; accuracy</h2>
      <p className="trend-headline">{delta === null ? 'Keep practising to unlock trend' : direction === 'steady' ? 'Steady' : `${signed(delta)}% vs prior window`}</p>
      <p className="dashboard-caption">{data.ready ? `Recent recall accuracy: ${recentAccuracy}%. Prior window: ${previousAccuracy}%.`
        : 'The trend needs at least 4 active days and 5 ratings in each comparison window.'}</p>
      {series.length > 0 && <>
        <AccuracyChart series={series} />
        <p className="dashboard-caption">Recall accuracy counts Got it as full credit, Shaky as half, and Again as zero. Only active days are shown.</p>
      </>}
      <div className="trend-groups">
        <TrendTopics title="Improving" topics={improvingTopics} band="strong" />
        <TrendTopics title="Needs attention" topics={slippingTopics} band="needs-focus" />
      </div>
    </section>
  );
}

const bandLabels = { strong: 'Strong', building: 'Building', 'needs-focus': 'Needs focus', 'not-started': 'Not started' };

function TopicRow({ topic }: { topic: TopicStrength }) {
  return (
    <li className="topic-row">
      <div className="topic-row-title">
        <strong>{topicLabel(topic)}</strong>{topic.hlOnly && <span className="dashboard-pill">HL only</span>}
      </div>
      <div className="topic-score">
        <span className="dashboard-caption">{topic.strength === null ? '—' : `${topic.strength}%`}</span>
        {topic.strength !== null && <Meter value={topic.strength} max={100} label={`${topicLabel(topic)} strength: ${topic.strength}%`} band={topic.band} />}
      </div>
      <div className="topic-row-details">
        <span className={`dashboard-pill ${topic.band}`}>{bandLabels[topic.band]}</span>
        <span className="dashboard-caption">{count(topic.reviewed, 'review')}</span>
        {topic.trendDelta !== null && (
          <span className={`dashboard-pill ${topic.trend}`} title={`Recent recall ${topic.trend}: ${signed(topic.trendDelta)} percentage points`}>
            {signed(topic.trendDelta)}%
          </span>
        )}
      </div>
      <div className="practice-links">
        {topic.hasEquations && <Link className="practice-link" to={practiceHref(topic.code)}>Equations</Link>}
        <Link className="practice-link" to={practiceHref(topic.code, 'definitions')}>Definitions</Link>
      </div>
    </li>
  );
}

function Topics({ model, summary }: { model: DashboardModel; summary: StudySummary }) {
  const [scope, setScope] = useState<CourseLevel>('SL');
  const showAll = model.courseLevel === 'HL' || scope === 'HL';
  const topics = showAll && model.courseLevel === 'SL' ? computeTopicStrengths(summary, 'HL', model.todayKey).topics
    : model.topics.filter(topic => !topic.outsideLevel);
  const extras = model.topics.filter(topic => topic.outsideLevel).length;
  return (
    <section className="card dashboard-panel" aria-labelledby="strengthTitle">
      <div className="dashboard-section-heading">
        <div>
          <h2 id="strengthTitle">Topic strength</h2>
          <p className="dashboard-caption">Recent ratings weigh more, and topics with only a few reviews stay conservative until you practise more.</p>
        </div>
        {model.courseLevel === 'SL' && <label className="topic-scope" htmlFor="topicScope">Show
          <select id="topicScope" value={scope} onChange={event => setScope(event.target.value as CourseLevel)}>
            <option value="SL">My level (SL)</option><option value="HL">All topics (HL)</option>
          </select>
        </label>}
      </div>
      {!showAll && extras > 0 && <p className="dashboard-caption" id="extraTopics">You’ve also practised {count(extras, 'HL-only topic')}. Choose All topics (HL) to see them.</p>}
      {Object.entries(THEMES).map(([code, name]) => (
        <section className="theme-group" key={code}>
          <h3>{code} · {name}</h3>
          <ul className="topic-list">{topics.filter(topic => topic.theme === code).map(topic => <TopicRow topic={topic} key={topic.code} />)}</ul>
        </section>
      ))}
    </section>
  );
}

function Notice({ children, retry, retryDisabled, profile }: {
  children: ReactNode; retry?: () => void; retryDisabled?: boolean; profile?: boolean;
}) {
  return (
    <section className="card dashboard-panel">
      <p role="status">{children}</p>
      {retry && <button className="secondary" type="button" disabled={retryDisabled} onClick={retry}>Try again</button>}
      {profile && <Link to="/profile">Open profile →</Link>}
    </section>
  );
}

type SummaryState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; summary: StudySummary };

function AccountDashboard({ profile, displayName }: { profile: ProfilePreferences; displayName: string }) {
  const { session: { busy }, loadStudySummary, resetStudyStats } = useAuth();
  const [state, setState] = useState<SummaryState>({ status: 'loading' });
  const [request, setRequest] = useState(0);
  const requestGeneration = useRef(0);
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetStatus, setResetStatus] = useState('');
  const resetButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    const generation = ++requestGeneration.current;
    void loadStudySummary().then(summary => {
      if (generation === requestGeneration.current) setState(summary ? { status: 'ready', summary }
        : { status: 'error', message: 'The study session changed before the statistics could be loaded.' });
    }, error => {
      if (generation === requestGeneration.current) {
        setState({ status: 'error', message: mapAuthError(error, 'Unable to load your study statistics.') });
      }
    });
    return () => { requestGeneration.current++; };
  }, [request, loadStudySummary]);

  useLayoutEffect(() => {
    if (confirming) confirmButton.current?.focus();
    else if (restoreFocus.current) resetButton.current?.focus();
    restoreFocus.current = false;
  }, [confirming]);

  function closeConfirmation() {
    restoreFocus.current = true;
    setConfirming(false);
  }

  async function reset() {
    setResetting(true);
    setResetStatus('Resetting study statistics…');
    const result = await resetStudyStats();
    setResetting(false);
    if (result.ok) {
      requestGeneration.current++;
      setState({ status: 'ready', summary: result.summary });
      closeConfirmation();
    }
    setResetStatus(result.ok ? 'Study statistics reset.' : result.message);
  }

  const model = state.status === 'ready' ? buildDashboardModel(state.summary, profile) : null;
  const resetDisabled = !!busy || resetting;
  return (
    <>
      {state.status === 'loading' && <Notice>Loading your saved study statistics…</Notice>}
      {state.status === 'error' && <Notice retryDisabled={resetting} retry={() => {
        setState({ status: 'loading' });
        setRequest(previous => previous + 1);
      }}>{state.message}</Notice>}
      {model && state.status === 'ready' && <>
        <Overview model={model} displayName={displayName} />
        <Advice advice={model.advice} />
        <Habits habits={model.habits} />
        <Improvement data={model.improvement} />
        <Topics model={model} summary={state.summary} />
      </>}
      {state.status !== 'loading' && (
        <section className="danger-zone" aria-labelledby="resetTitle">
          <h2 id="resetTitle">Reset study statistics</h2>
          <p>Delete your saved ratings, streaks, and activity. Your profile and sign-in account will stay as they are.</p>
          <button className="danger" ref={resetButton} type="button" aria-controls="confirmReset" aria-expanded={confirming}
            hidden={confirming} disabled={resetDisabled} onClick={() => { setResetStatus(''); setConfirming(true); }}>Reset study statistics</button>
          <div id="confirmReset" hidden={!confirming}>
            <p>This cannot be undone. Start over with an empty dashboard?</p>
            <div className="buttons">
              <button className="danger" ref={confirmButton} type="button" disabled={resetDisabled} onClick={() => void reset()}>Confirm reset</button>
              <button className="secondary" type="button" disabled={resetDisabled} onClick={closeConfirmation}>Cancel</button>
            </div>
          </div>
          <p className="status" role="status">{resetStatus}</p>
        </section>
      )}
    </>
  );
}

export default function DashboardPage() {
  const { session: { status, user, profile, profileLoading, profileError, deletionIncomplete, busy, error }, signIn } = useAuth();
  const signedIn = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.title = "Study Dashboard — Don't Memorise";
    // Don't show cached account data before Auth checks the current user again.
    function hideCached(event: PageTransitionEvent) {
      if (event.persisted && signedIn.current) signedIn.current.hidden = true;
    }
    function reloadCached(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener('pagehide', hideCached);
    window.addEventListener('pageshow', reloadCached);
    return () => {
      window.removeEventListener('pagehide', hideCached);
      window.removeEventListener('pageshow', reloadCached);
    };
  }, []);

  return (
    <main className="app dashboard">
      <p className="eyebrow">IB Diploma Physics · Your revision</p>
      <h1>Study dashboard</h1>
      <p className="lead">See what you remember, build a regular study habit, and pick what to practise next.</p>
      {status === 'loading' && <section className="card dashboard-panel" aria-label="Loading dashboard"><p role="status">Loading your dashboard…</p></section>}
      {status === 'disabled' && (
        <section className="card dashboard-panel">
          <h2>Sign-in unavailable</h2>
          <p>{error?.message || 'Google sign-in is not configured for this site.'}</p>
          <p>You can still <Link to="/study?mode=equations">practise equations</Link> or <Link to="/study?mode=definitions">revise definitions</Link> as a guest.</p>
        </section>
      )}
      {status === 'signed-out' && (
        <section className="card dashboard-panel">
          <h2>Make your practice count</h2>
          <p>Sign in, then rate your recall after revealing an answer to save practice to your dashboard.</p>
          <dl className="dashboard-preview">
            <div><dt>Habits</dt><dd>Keep track of daily and weekly streaks.</dd></div>
            <div><dt>Topic Strength</dt><dd>See which syllabus topics you’ve started and which need more practice.</dd></div>
            <div><dt>Improvement Tracking</dt><dd>Compare recall across recent study days.</dd></div>
            <div><dt>Study Advice</dt><dd>Get specific next steps based on your ratings.</dd></div>
          </dl>
          <button className="primary" type="button" disabled={!!busy} onClick={() => void signIn()}>Sign in with Google</button>
          <p className="status" role="status">{error?.operation === 'sign-in' ? error.message : ''}</p>
        </section>
      )}
      {status === 'signed-in' && user && (
        <div ref={signedIn}>
          {profile && !deletionIncomplete ? (
            <AccountDashboard key={JSON.stringify([user.uid, profile])} profile={profile} displayName={profile.displayName || user.displayName || 'Student'} />
          ) : (
            <Notice profile={!profileLoading}>{deletionIncomplete
              ? 'Your profile and study statistics were deleted. You can finish deleting your sign-in account from your profile page.'
              : profileLoading ? 'Loading your profile…' : profileError || 'Save your profile before tracking study statistics.'}</Notice>
          )}
        </div>
      )}
    </main>
  );
}
