import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StudyAttemptResult } from '../lib/auth';
import type { Rating } from '../lib/study-stats';

const options = [[0, 'Again'], [1, 'Shaky'], [2, 'Got it']] as const;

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
    const label = options[rating][1];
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

export function RatingBar({ revealed, rated, authLoading, onRate }: {
  revealed: boolean; rated?: RatedSlot; authLoading: boolean; onRate: (rating: Rating) => void;
}) {
  return (
    <div className="rating-bar" hidden={!revealed}>
      <p>How well did you recall this?</p>
      <div className="rating-options" role="group" aria-label="Recall rating">
        {options.map(([rating, label]) => (
          <button type="button" key={rating} aria-pressed={rated?.rating === rating} disabled={!!rated || authLoading}
            onClick={() => onRate(rating)}>{label}</button>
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
