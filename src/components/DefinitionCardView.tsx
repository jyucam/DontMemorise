import { useRef } from 'react';
import type { DefinitionCard } from '../lib/cards';
import { tokenizeRichText } from '../lib/rich-text';
import type { RichTextToken } from '../lib/rich-text';
import { CardActions } from './CardActions';
import type { CardControls } from './CardActions';
import { RichText } from './RichText';

function tokenLabel(token: RichTextToken): string {
  return 'value' in token ? token.value : token.children.map(tokenLabel).join('');
}

export function DefinitionCardView({ card, revealed, visit, rating, onReveal, onPrevious, onNext, onClear }: CardControls & { card: DefinitionCard }) {
  const response = useRef<HTMLTextAreaElement>(null);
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
          </div>
        </div>
      </div>
      <div className="card-response">
        <label htmlFor="definitionAnswer">Write a definition for this term</label>
        <textarea key={visit} id="definitionAnswer" ref={response} rows={3} placeholder="Your definition…" autoComplete="off" />
      </div>
      {rating}
      <CardActions className="flashcard-actions" revealLabel={revealed ? 'Hide definition' : 'Reveal definition'} clearLabel="Clear answer"
        onReveal={onReveal} onPrevious={onPrevious} onNext={onNext} onClear={() => { response.current!.value = ''; onClear(); }} />
    </>
  );
}
