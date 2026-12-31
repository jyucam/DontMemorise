import { useLayoutEffect, useRef } from 'react';
import type { EquationCard } from '../lib/cards';
import { CardActions } from './CardActions';
import type { CardControls } from './CardActions';
import { MathFormula } from './MathFormula';

export function EquationCardView({ card, revealed, visit, rating, onReveal, onPrevious, onNext, onClear }: CardControls & { card: EquationCard }) {
  const equation = useRef<HTMLDivElement>(null);
  const variables = useRef<HTMLDivElement>(null);
  const response = useRef<HTMLFormElement>(null);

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
      <form ref={response} onSubmit={event => event.preventDefault()}>
        <div className="variables" id="variables" ref={variables}>
          {card.vars.map((variable, index) => (
            <div className="variable-row" key={index}>
              <span className="symbol" aria-hidden="true"><MathFormula math={variable.symbol} /></span>
              <input key={visit} id={`answer-${index}`} type="text" autoComplete="off"
                aria-label={`Your definition of ${variable.symbol}`} placeholder="Your definition…" />
              <span className={`meaning${revealed ? '' : ' hidden'}`}>
                {variable.meaning}{variable.unit && <> (<span className="unit"><MathFormula math={variable.unit} /></span>)</>}
              </span>
            </div>
          ))}
        </div>
        <div className="card-response">
          <label htmlFor="phenomenonAnswer">Describe the phenomenon this equation describes</label>
          <textarea key={visit} id="phenomenonAnswer" rows={3} placeholder="Your description…" autoComplete="off" />
        </div>
      </form>
      <p className={`equation-description${revealed ? '' : ' hidden'}`} id="equationDescription">{card.description}</p>
      {rating}
      <CardActions className="buttons" revealLabel={revealed ? 'Hide meanings' : 'Reveal meanings'} clearLabel="Clear answers"
        onReveal={onReveal} onPrevious={onPrevious} onNext={onNext} onClear={() => { response.current!.reset(); onClear(); }} />
    </>
  );
}
