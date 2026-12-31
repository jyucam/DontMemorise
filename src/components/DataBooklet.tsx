import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useBooklet } from '../context/BookletContext';
import { formatTopicBadge, groupBookletEquations } from '../lib/booklet-data';
import type { ReferenceBlock } from '../lib/booklet-data';
import type { EquationCard } from '../lib/cards';
import '../styles/booklet.css';
import { MathFormula } from './MathFormula';

function VectorDiagram() {
  const arrow = useId();
  const markerEnd = `url(#${arrow})`;
  return (
    <div className="booklet-vector-diagram">
      <div className="booklet-vector-canvas">
        <svg viewBox="0 0 320 180" role="img" aria-label="Vector A with horizontal component A H and vertical component A V">
          <defs><marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" /></marker></defs>
          <path className="booklet-vector-axis" d="M60 145H245" markerEnd={markerEnd} />
          <path className="booklet-vector-axis" d="M60 145V45" markerEnd={markerEnd} />
          <path className="booklet-vector-main" d="M60 145L240 45" markerEnd={markerEnd} />
          <path className="booklet-vector-dashed" d="M240 145V45" />
          <path className="booklet-vector-dashed" d="M60 145H240" />
          <path className="booklet-vector-angle" d="M95 145A35 35 0 0 0 90.6 128" />
        </svg>
        <div className="booklet-vector-label booklet-vector-label-a"><MathFormula math="A" /></div>
        <div className="booklet-vector-label booklet-vector-label-av"><MathFormula math="A_V" /></div>
        <div className="booklet-vector-label booklet-vector-label-ah"><MathFormula math="A_H" /></div>
        <div className="booklet-vector-label booklet-vector-label-angle"><MathFormula math={'\\theta'} /></div>
      </div>
    </div>
  );
}

function ReferenceBlockView({ block }: { block: ReferenceBlock }) {
  switch (block.type) {
    case 'label': return <h3 className="booklet-reference-label">{block.text}</h3>;
    case 'vector': return <VectorDiagram />;
    case 'uncertainty': return (
      <div className="booklet-single-column booklet-uncertainties">
        {block.rows.map(row => (
          <div className="booklet-single-row booklet-uncertainty-row" key={row.if}>
            <strong>If:</strong><MathFormula math={row.if} /><strong>then:</strong><MathFormula math={row.then} />
          </div>
        ))}
      </div>
    );
    case 'constants': return (
      <div className="booklet-single-column booklet-constants">
        {block.rows.map(row => (
          <div className="booklet-single-row booklet-constant-row" key={row.label}>
            <div className="booklet-constant-heading"><span>{row.label}</span><MathFormula math={row.symbol} /></div>
            <MathFormula math={row.value} />
          </div>
        ))}
      </div>
    );
    case 'table': return (
      <table className={`booklet-data-table booklet-data-table-${block.columns.length}${block.className ? ` booklet-data-table-${block.className}` : ''}`}>
        {block.header && <thead><tr>{block.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>}
        <tbody>
          {block.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, columnIndex) => {
                const className = typeof cell === 'string' ? undefined : 'booklet-math';
                const content = typeof cell === 'string' ? cell : <>
                  {cell.prefix && <span className="booklet-math-prefix">{cell.prefix}</span>}
                  <MathFormula math={cell.math} />
                </>;
                return columnIndex === 0
                  ? <th key={columnIndex} scope="row" className={className}>{content}</th>
                  : <td key={columnIndex} className={className}>{content}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
}

function EquationList({ cards, general = false }: { cards: EquationCard[]; general?: boolean }) {
  return (
    <ol className={`booklet-equations${general ? ' booklet-circuit-general' : ''}`}>
      {cards.map(card => <li className="booklet-equation" key={card.id}><MathFormula math={card.eq} displayMode /></li>)}
    </ol>
  );
}

function makeSections(equations: EquationCard[]) {
  try {
    return groupBookletEquations(equations);
  } catch (error) {
    console.error('Unable to group data booklet equations:', error);
    return null;
  }
}

export default memo(function DataBooklet() {
  const { invoker, openBooklet, closeBooklet, equations, reference } = useBooklet();
  const open = invoker !== null;
  const [visited, setVisited] = useState(open);
  const panelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const loadEquations = equations.load;
  const loadReference = reference.load;

  useLayoutEffect(() => {
    if (invoker) {
      returnFocus.current = invoker;
      close.current!.focus();
      setVisited(true);
    } else if (returnFocus.current) {
      const target = returnFocus.current.isConnected ? returnFocus.current : toggle.current;
      target?.focus();
      returnFocus.current = null;
    }
  }, [invoker]);
  useEffect(() => {
    if (!open) return;
    loadEquations();
    loadReference();
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        closeBooklet();
      }
    }
    // Close the drawer first if the account menu is also open.
    document.addEventListener('keydown', onEscape, true);
    return () => document.removeEventListener('keydown', onEscape, true);
  }, [open, loadEquations, loadReference, closeBooklet]);

  const cards = visited && equations.state.status === 'ready' ? equations.state.data : undefined;
  const groups = useMemo(() => cards ? makeSections(cards) : undefined, [cards]);
  const sections = groups && reference.state.status === 'ready' ? reference.state.data : undefined;
  const titles = sections && groups ? [...sections.map(section => section.title), ...groups.map(group => group.label)] : [];
  const error = reference.state.status === 'error' || equations.state.status === 'error' || groups === null;
  const sectionId = (index: number) => `${panelId}-section-${index}`;

  function jumpToSection(event: ChangeEvent<HTMLSelectElement>) {
    const section = document.getElementById(event.currentTarget.value);
    if (!section) return;
    const scroller = content.current!;
    scroller.scrollTo({ top: scroller.scrollTop + section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12,
      behavior: 'smooth' });
    event.currentTarget.value = '';
  }

  return (
    <div className="data-booklet">
      <button className={`booklet-toggle${open ? ' is-open' : ''}`} id={`${panelId}-toggle`} ref={toggle} type="button"
        aria-controls={panelId} aria-expanded={open} aria-label="Data booklet"
        inert={open} onClick={event => openBooklet(event.currentTarget)}>
        <svg className="booklet-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z" />
          <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5v-16Z" />
        </svg>
        <span className="booklet-toggle-label">Data booklet</span>
      </button>
      <aside className={`booklet-panel${open ? ' is-open' : ''}`} id={panelId} aria-labelledby={`${panelId}-title`}
        aria-hidden={!open} tabIndex={-1} inert={!open}>
        <header className="booklet-header">
          <div className="booklet-header-top">
            <div><div className="eyebrow">Reference</div><h2 id={`${panelId}-title`}>Data booklet</h2></div>
            <button className="booklet-close" ref={close} type="button" aria-label="Close booklet" onClick={closeBooklet}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <label className="booklet-section-jump">
            <span>Jump to section</span>
            <select defaultValue="" aria-label="Jump to data booklet section" onChange={jumpToSection}>
              <option value="">Choose a section</option>
              {titles.map((title, index) => <option value={sectionId(index)} key={title}>{formatTopicBadge(title)}</option>)}
            </select>
          </label>
        </header>
        <div className="booklet-content" ref={content}>
          {sections && groups ? (
            <div className="booklet-sections">
              {sections.map(({ title, blocks }, index) => (
                <section className="booklet-section" id={sectionId(index)} key={title}>
                  <span className="booklet-section-badge">{formatTopicBadge(title)}</span>
                  {blocks.map((block, blockIndex) => <ReferenceBlockView block={block} key={blockIndex} />)}
                </section>
              ))}
              {groups.map(({ label, equations: cardsInGroup, circuits }, index) => (
                <section className="booklet-section" id={sectionId(sections.length + index)} key={label}>
                  <span className="booklet-section-badge">{formatTopicBadge(label)}</span>
                  <EquationList cards={cardsInGroup} general={!!circuits} />
                  {circuits && <>
                    <div className="booklet-circuit-split"><h3>Series circuits</h3><EquationList cards={circuits.series} /></div>
                    <div className="booklet-circuit-split"><h3>Parallel circuits</h3><EquationList cards={circuits.parallel} /></div>
                  </>}
                </section>
              ))}
            </div>
          ) : <p className="booklet-status" role="status">{error ? 'Unable to load the data booklet.' : 'Loading reference…'}</p>}
        </div>
      </aside>
    </div>
  );
});
