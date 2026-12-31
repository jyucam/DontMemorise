import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { DefinitionCardView } from '../components/DefinitionCardView';
import { EquationCardView } from '../components/EquationCardView';
import { DeckSummary, useDeckRatings } from '../components/RatingBar';
import type { CardControls } from '../components/CardActions';
import { DefinitionCredit, StudyDisclaimer } from '../components/StudyNotes';
import { TopicSelector } from '../components/TopicSelector';
import { useAuth } from '../context/AuthContext';
import { useBooklet } from '../context/BookletContext';
import { availableTopicsForModes, filterStudyCards, resolveInitialStudyFilters, shuffleCards } from '../lib/cards';
import type { StudyCard } from '../lib/cards';
import { formatLocalDate } from '../lib/study-stats';
import type { CourseLevel, StudyMode, StudyModes } from '../lib/syllabus';
import { levelSelectionKey } from '../components/level-selection';

const modeOptions = [['equations', 'Equations'], ['definitions', 'Definitions']] as const;
const defaultCount = ({ equations, definitions }: StudyModes) => equations && definitions ? 10 : definitions ? 12 : 5;
const emptyMessage = 'Your deck is empty. Choose your filters and generate a deck to begin.';
const noModesMessage = 'Select at least one card type to generate a deck.';

function Study({ search }: { search: string }) {
  const { session, recordStudyAttempt } = useAuth();
  const { equations, definitions } = useBooklet();
  const [{ modes, topicSelection, levelChoice }, setFilters] = useState(() => resolveInitialStudyFilters(search));
  const [count, setCount] = useState<string>();
  const [deck, setDeck] = useState<StudyCard[]>([]);
  const [index, setIndex] = useState(0);
  const [visit, setVisit] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [status, setStatus] = useState(emptyMessage);
  const { ratings, start, rate } = useDeckRatings();
  const navFocus = useRef<string | null>(null);
  const loadEquations = equations.load;
  const loadDefinitions = definitions.load;

  useEffect(() => {
    if (modes.equations) loadEquations();
    if (modes.definitions) loadDefinitions();
  }, [modes.equations, modes.definitions, loadEquations, loadDefinitions]);
  useLayoutEffect(() => {
    if (navFocus.current) document.getElementById(navFocus.current)?.focus();
    navFocus.current = null;
  }, [visit]);

  const authLoading = session.status === 'loading' || (session.status === 'signed-in' && session.profileLoading);
  const level = levelChoice ?? session.profile?.courseLevel ?? 'SL';
  const topics = availableTopicsForModes(modes);
  const selected = topics.map(({ code }) => code).filter(code => topicSelection === null || topicSelection.includes(code));
  const noModes = !modes.equations && !modes.definitions;
  const loading = (modes.equations && equations.state.status === 'pending') || (modes.definitions && definitions.state.status === 'pending');
  const availableCount = (modes.equations && equations.state.status === 'ready' ? equations.state.data.length : 0)
    + (modes.definitions && definitions.state.status === 'ready' ? definitions.state.data.length : 0);
  const failed = [modes.equations && equations.state.status === 'error' ? 'equations.json' : null,
    modes.definitions && definitions.state.status === 'error' ? 'definitions.json' : null].filter(Boolean);
  const dataStatus = failed.length ? `Unable to load flashcards. Check that ${failed.join(' and ')} ${failed.length === 1 ? 'is' : 'are'} available and served over HTTP.`
    : loading ? 'Loading flashcards…' : null;
  const card = deck[index];

  function filtersChanged() {
    setStatus(deck.length ? 'Filters changed. Your current deck is unchanged until you generate a new one.' : emptyMessage);
  }

  function changeMode(mode: StudyMode, value: boolean) {
    setFilters(filters => ({ ...filters, modes: { ...filters.modes, [mode]: value } }));
    filtersChanged();
  }

  function setLevelChoice(levelChoice: CourseLevel) {
    setFilters(filters => ({ ...filters, levelChoice }));
  }

  function generateDeck() {
    if (noModes) {
      setStatus(noModesMessage);
      return;
    }
    const cards = [
      ...(modes.equations && equations.state.status === 'ready' ? equations.state.data : []),
      ...(modes.definitions && definitions.state.status === 'ready' ? definitions.state.data : []),
    ];
    const matching = filterStudyCards(cards, { modes, level, topics: selected });
    if (!matching.length) {
      setStatus('No cards match these filters. Your current deck has been kept.');
      return;
    }
    const requested = Number(count ?? defaultCount(modes));
    if (!Number.isInteger(requested) || requested < 1) {
      setStatus('Enter a whole number of cards greater than zero. Your current deck has been kept.');
      return;
    }
    const next = shuffleCards(matching).slice(0, requested);
    setDeck(next);
    setIndex(0);
    setVisit(previous => previous + 1);
    setRevealed(false);
    setLevelChoice(level);
    start();
    setStatus(`Generated ${next.length} of ${matching.length} matching cards.`);
  }

  function changeCard(offset: number, event: MouseEvent<HTMLButtonElement>) {
    if (document.activeElement === event.currentTarget) navFocus.current = event.currentTarget.id;
    setIndex((index + offset + deck.length) % deck.length);
    setVisit(previous => previous + 1);
    setRevealed(false);
    setStatus('');
  }

  const controls: CardControls | null = card ? {
    revealed,
    onReveal: () => {
      setRevealed(!revealed);
      setStatus(card.mode === 'equations'
        ? revealed ? 'Reference meanings are hidden.' : 'Reference meanings are shown beside each answer box.'
        : revealed ? 'Definition hidden.' : 'Definition revealed.');
    },
    onPrevious: (event: MouseEvent<HTMLButtonElement>) => changeCard(-1, event),
    onNext: (event: MouseEvent<HTMLButtonElement>) => changeCard(1, event),
    onClear: () => setStatus(card.mode === 'equations' ? 'Your answers have been cleared.' : 'Your answer has been cleared.'),
    ratingProps: {
      rated: ratings.get(index), authLoading,
      onRate: rating => {
        void rate(index, rating, () => recordStudyAttempt({ topicCode: card.topicCode, mode: card.mode, rating, dateKey: formatLocalDate() }));
      },
    },
  } : null;

  return (
    <main className="app">
      <div className="eyebrow">IB Diploma Physics · Active recall</div>
      <h1>Study flashcards</h1>
      <p className="lead">Recall what each variable or physics term means, then reveal the answer to check your understanding.</p>
      <section className="filters" aria-label="Deck filters">
        <fieldset className="mode-filter">
          <legend>Card types</legend>
          <div className="mode-options">
            {modeOptions.map(([mode, label]) => (
              <label className="topic-option" key={mode}>
                <input type="checkbox" checked={modes[mode]} onChange={event => changeMode(mode, event.target.checked)} />{label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="filter-controls">
          <label className="level-filter">My level
            <select id="level" value={level} onPointerDown={() => setLevelChoice(level)}
              onKeyDown={event => { if (levelSelectionKey(event.key)) setLevelChoice(level); }}
              onChange={event => { setLevelChoice(event.target.value as CourseLevel); filtersChanged(); }}>
              <option value="SL">Standard Level (SL)</option>
              <option value="HL">Higher Level (HL)</option>
            </select>
          </label>
          <label className="quantity-filter">Cards to generate
            <input id="cardCount" type="number" min={1} max={availableCount || undefined} step={1} value={count ?? defaultCount(modes)}
              onChange={event => { setCount(event.target.value); filtersChanged(); }} />
          </label>
        </div>
        <TopicSelector topics={topics} selected={selected} hint="Cards from any selected topic are included." onChange={codes => {
          setFilters(filters => ({ ...filters, topicSelection: codes.length && codes.length === topics.length ? null : codes }));
          filtersChanged();
        }} />
        <div className="generate-controls">
          <button className="primary" type="button" disabled={!!dataStatus} onClick={generateDeck}>Generate deck</button>
          <span>Filters only apply when you generate a new deck.</span>
        </div>
      </section>
      <section className="card" aria-live="polite">
        {card && controls && <>
          <div className="cardtop">
            <div className="card-badges">
              <span className="badge">{card.topicLabel} · {card.levelLabel}</span>
              <span className="card-type-badge">{card.mode === 'equations' ? 'Equation' : 'Definition'}</span>
            </div>
            <span className="count">{index + 1} / {deck.length}</span>
          </div>
          {card.mode === 'equations'
            ? <EquationCardView key={visit} card={card} {...controls} />
            : <DefinitionCardView key={visit} card={card} {...controls} />}
        </>}
        <p className="status" role="status">{dataStatus ?? (noModes ? noModesMessage : status)}</p>
        <DeckSummary ratings={ratings} size={deck.length} />
      </section>
      <StudyDisclaimer />
      <DefinitionCredit />
    </main>
  );
}

export default function StudyPage() {
  const { search } = useLocation();
  const { session } = useAuth();
  const uid = session.user?.uid ?? null;
  const [{ lastAuthUid, accountEpoch }, setAccount] = useState({ lastAuthUid: uid, accountEpoch: 0 });
  if (uid !== lastAuthUid) {
    // Discard the previous account's deck without interrupting a guest's deck during sign-in checks.
    setAccount({ lastAuthUid: uid, accountEpoch: lastAuthUid === null ? accountEpoch : accountEpoch + 1 });
  }
  useEffect(() => { document.title = "Study Flashcards — Don't Memorise"; }, []);
  return <Study key={`${search}:${accountEpoch}`} search={search} />;
}
