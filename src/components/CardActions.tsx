import type { MouseEventHandler, ReactNode } from 'react';

export interface CardControls {
  revealed: boolean;
  visit: number;
  rating: ReactNode;
  onReveal: () => void;
  onPrevious: MouseEventHandler<HTMLButtonElement>;
  onNext: MouseEventHandler<HTMLButtonElement>;
  onClear: () => void;
}

interface Props extends Pick<CardControls, 'onReveal' | 'onPrevious' | 'onNext'> {
  className: string;
  revealLabel: string;
  clearLabel: string;
  onClear: () => void;
}

export function CardActions({ className, revealLabel, clearLabel, onReveal, onPrevious, onNext, onClear }: Props) {
  return (
    <div className={className}>
      <button className="primary" id="reveal" type="button" onClick={onReveal}>{revealLabel}</button>
      <button className="secondary" id="prev" type="button" onClick={onPrevious}>Previous</button>
      <button className="secondary" id="next" type="button" onClick={onNext}>Next</button>
      <button className="secondary" id="clear" type="button" onClick={onClear}>{clearLabel}</button>
    </div>
  );
}
