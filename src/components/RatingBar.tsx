import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StudyAttemptResult } from '../lib/auth';
import type { Rating } from '../lib/study-stats';

const options = [[0, 'Again', 'rating-again'], [1, 'Shaky', 'rating-shaky'], [2, 'Got it', 'rating-got-it']] as const;

const ratingLabel = (rating: Rating) => options[rating][1];

type RatedSlot = { rating: Rating; feedback: string };
type DeckRatings = ReadonlyMap<number, RatedSlot>;

export function useDeckRatings() {
  const [ratings, setRatings] = useState<DeckRatings>(() => new Map());
  const slots = useRef(ratings);
  const deckGeneration = useRef(0);

  function update(next: DeckRatings) {
    slots.current = next;
    setRatings(next);
  }

  function start() {
    deckGeneration.current++;
    update(new Map());
  }

  async function rate(slot: number, rating: Rating, save: () => Promise<StudyAttemptResult>) {
    if (slots.current.has(slot)) return;
    const generation = deckGeneration.current;
    const label = ratingLabel(rating);
    update(new Map(slots.current).set(slot, { rating, feedback: `Rated: ${label} · saving…` }));

    const result = await save();
    if (generation !== deckGeneration.current) return;
    const feedback = result.saved ? 'Saved to dashboard'
      : result.reason === 'guest' ? `Rated: ${label} (sign in to save to your dashboard)`
      : result.reason === 'no-profile' ? 'Rated locally — a saved profile is required to save to dashboard'
      : 'Rated locally — could not save to dashboard';
    update(new Map(slots.current).set(slot, { rating, feedback }));
  }

  return { ratings, start, rate };
}

export type RatingBarProps = {
  revealed: boolean;
  rated?: RatedSlot;
  authLoading: boolean;
  onRate: (rating: Rating) => void;
  suggestedRating?: Rating | null;
};

export function RatingBar({ revealed, rated, authLoading, onRate, suggestedRating }: RatingBarProps) {
  const suggestion = rated ? null : suggestedRating;
  return (
    <div className="rating-bar" hidden={!revealed}>
      <div className="rating-header">
        <p>How well did you recall this?</p>
        {suggestion != null && <span className="rating-suggestion">Suggested: {ratingLabel(suggestion)}</span>}
      </div>
      <div className="rating-options" role="group" aria-label="Recall rating">
        {options.map(([rating, label, className]) => (
          <button type="button" key={rating} className={className + (suggestion === rating ? ' is-suggested' : '')}
            aria-pressed={rated?.rating === rating} disabled={!!rated || authLoading} onClick={() => onRate(rating)}>{label}</button>
        ))}
      </div>
      <p className="rating-feedback" role="status">{rated?.feedback ?? (authLoading ? 'Checking account status…' : '')}</p>
    </div>
  );
}

export function DeckSummary({ ratings, size }: { ratings: DeckRatings; size: number }) {
  const counts = [0, 0, 0];
  for (const { rating } of ratings.values()) counts[rating]++;
  return (
    <div className="deck-summary" hidden={!size}>
      <strong className="deck-progress">{ratings.size} / {size} rated</strong>
      <span className="deck-breakdown">Got it {counts[2]} · Shaky {counts[1]} · Again {counts[0]}</span>
      <Link to="/dashboard">Dashboard</Link>
    </div>
  );
}
