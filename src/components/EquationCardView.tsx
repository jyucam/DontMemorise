import { useLayoutEffect, useRef, useState } from 'react';
import { markEquationCard } from '../lib/automark';
import type { EquationCard } from '../lib/cards';
import { CardActions } from './CardActions';
import type { CardControls } from './CardActions';
import { MathFormula } from './MathFormula';
import { RatingBar } from './RatingBar';

const statusLabels = { correct: 'Correct', partial: 'Close', incorrect: 'Check', blank: 'Blank' };

export function EquationCardView({ card, revealed, ratingProps, onReveal, onPrevious, onNext, onClear }: CardControls & { card: EquationCard }) {
  const equation = useRef<HTMLDivElement>(null);
  const variables = useRef<HTMLDivElement>(null);
  const [answers, setAnswers] = useState(() => card.vars.map(() => ''));
  const [phenomenon, setPhenomenon] = useState('');
  const automark = revealed ? markEquationCard(card, answers, phenomenon) : null;

  useLayoutEffect(() => {
    const formula = equation.current!;
    const rows = variables.current!;
    const symbols = rows.querySelectorAll('.variable-row .symbol .katex');

    function fit() {
      formula.style.fontSize = '';
      const { clientWidth, scrollWidth } = formula;
      if (clientWidth && scrollWidth > clientWidth) {
        const size = parseFloat(getComputedStyle(formula).fontSize);
        formula.style.fontSize = `${Math.max(12, Math.floor(size * clientWidth / scrollWidth * 0.96))}px`;
      }
      const width = Math.ceil(Math.max(0, ...Array.from(symbols, symbol => symbol.getBoundingClientRect().width)));
      rows.style.setProperty('--symbol-width', `${width + 16}px`);
    }

    fit();
    formula.scrollLeft = 0;
    const observer = new ResizeObserver(fit);
    observer.observe(formula);
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [card]);

  const lengthClass = card.eq.length > 120 ? ' equation-extra-long' : card.eq.length > 70 ? ' equation-long' : '';
  return (
    <>
      <div className={`equation${lengthClass}`} id="equation" ref={equation}><MathFormula math={card.eq} displayMode /></div>
      <p className="prompt">Write a meaning for every variable in its own row.</p>
      <form onSubmit={event => event.preventDefault()}>
        <div className="variables" id="variables" ref={variables}>
          {card.vars.map((variable, index) => {
            const verdict = automark?.variables[index];
            return (
              <div className={`variable-row${verdict ? ` var-${verdict.status}` : ''}`} key={index}>
                <span className="symbol" aria-hidden="true"><MathFormula math={variable.symbol} /></span>
                <input id={`answer-${index}`} type="text" autoComplete="off" value={answers[index]}
                  onChange={({ target: { value } }) => setAnswers(previous => previous.map((answer, i) => i === index ? value : answer))}
                  aria-label={`Your definition of ${variable.symbol}`} aria-describedby={verdict ? `var-verdict-${index}` : undefined}
                  placeholder="Your definition…" />
                <span className={`meaning${revealed ? '' : ' hidden'}`}>
                  {variable.meaning}{variable.unit && <> (<span className="unit"><MathFormula math={variable.unit} /></span>)</>}
                  {verdict && <span className="var-verdict" id={`var-verdict-${index}`}>
                    <span className={`var-badge is-${verdict.status}`}>{statusLabels[verdict.status]}</span>
                    {verdict.note && <span>{verdict.note}</span>}
                  </span>}
                </span>
              </div>
            );
          })}
        </div>
        <div className="card-response">
          <label htmlFor="phenomenonAnswer">Describe the phenomenon this equation describes</label>
          <textarea id="phenomenonAnswer" rows={3} value={phenomenon} onChange={event => setPhenomenon(event.target.value)}
            placeholder="Your description…" autoComplete="off" />
        </div>
      </form>
      <p className={`equation-description${revealed ? '' : ' hidden'}`} id="equationDescription">{card.description}</p>
      {automark && <div className="automark-summary">
        <p><strong>Automark: {automark.correctVars}/{automark.totalVars} variables matched</strong>
          {automark.partialVars > 0 && ` · ${automark.partialVars} close`}</p>
        <p>{automark.phenomenonStatus === 'blank' ? automark.phenomenon.note : <>
          Phenomenon: {statusLabels[automark.phenomenonStatus]}{automark.phenomenon.note && ` · ${automark.phenomenon.note}`}
        </>}</p>
      </div>}
      <RatingBar {...ratingProps} revealed={revealed} suggestedRating={automark?.suggestedRating} />
      <CardActions className="buttons" revealLabel={revealed ? 'Hide meanings' : 'Reveal meanings'} clearLabel="Clear answers"
        onReveal={onReveal} onPrevious={onPrevious} onNext={onNext} onClear={() => {
          setAnswers(card.vars.map(() => ''));
          setPhenomenon('');
          onClear();
        }} />
    </>
  );
}
