import { useState } from 'react';
import { markDefinitionCard } from '../lib/automark';
import type { DefinitionCard } from '../lib/cards';
import { tokenizeRichText } from '../lib/rich-text';
import type { RichTextToken } from '../lib/rich-text';
import { CardActions } from './CardActions';
import type { CardControls } from './CardActions';
import { RatingBar } from './RatingBar';
import { RichText } from './RichText';

function tokenLabel(token: RichTextToken): string {
  return 'value' in token ? token.value : token.children.map(tokenLabel).join('');
}

export function DefinitionCardView({ card, revealed, ratingProps, onReveal, onPrevious, onNext, onClear }: CardControls & { card: DefinitionCard }) {
  const [answer, setAnswer] = useState('');
  const automark = revealed ? markDefinitionCard(card, answer) : null;
  return (
    <>
      <div className="flashcard">
        <div className="flashcard-face">
          <p className="flashcard-prompt">What does this term mean?</p>
          <div className="flashcard-term" id="term" aria-label={tokenizeRichText(card.term).map(tokenLabel).join('')}>
            <RichText text={card.term} />
          </div>
          <div id="answer" hidden={!revealed}>
            <p className="flashcard-meaning" id="definition"><RichText text={card.definition} /></p>
            {automark && <div className="automark-panel">
              <p><strong>Automark: definition points</strong></p>
              <ul className="automark-points" role="list" aria-label="Definition marking points">
                {automark.points.map(({ label, hit }, index) => (
                  <li key={index} className={`automark-chip ${hit ? 'is-hit' : 'is-missed'}`}>
                    <span aria-hidden="true">{hit ? '✓' : '✗'}</span>
                    <span className="visually-hidden">{hit ? 'Matched: ' : 'Missed: '}</span>{label}
                  </li>
                ))}
              </ul>
              {automark.warnings.map(warning => <p className="automark-warning" key={warning}>{warning}</p>)}
            </div>}
          </div>
        </div>
      </div>
      <div className="card-response">
        <label htmlFor="definitionAnswer">Write a definition for this term</label>
        <textarea id="definitionAnswer" rows={3} value={answer} onChange={event => setAnswer(event.target.value)}
          placeholder="Your definition…" autoComplete="off" />
      </div>
      <RatingBar {...ratingProps} revealed={revealed} suggestedRating={automark?.suggestedRating} />
      <CardActions className="flashcard-actions" revealLabel={revealed ? 'Hide definition' : 'Reveal definition'} clearLabel="Clear answer"
        onReveal={onReveal} onPrevious={onPrevious} onNext={onNext} onClear={() => { setAnswer(''); onClear(); }} />
    </>
  );
}
