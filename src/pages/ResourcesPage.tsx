import { Fragment, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { levelSelectionKey } from '../components/level-selection';
import { RichText } from '../components/RichText';
import { DefinitionCredit } from '../components/StudyNotes';
import { TopicSelector } from '../components/TopicSelector';
import { useAuth } from '../context/AuthContext';
import { useBooklet } from '../context/BookletContext';
import { filterDefinitionList } from '../lib/cards';
import type { DefinitionCard, DefinitionListLevel } from '../lib/cards';
import { parseTopicParam, SYLLABUS_TOPICS, TOPIC_CODES } from '../lib/syllabus';
import type { TopicCode } from '../lib/syllabus';

function DefinitionList({ search }: { search: string }) {
  const { session } = useAuth();
  const { definitions } = useBooklet();
  const load = definitions.load;
  const requested = parseTopicParam(search);
  const [showFilters, setShowFilters] = useState(false);
  const [topics, setTopics] = useState(() => requested.length ? requested : [...TOPIC_CODES]);
  const [levelChoice, setLevelChoice] = useState<DefinitionListLevel | undefined>(() => requested.length ? 'all' : undefined);
  useEffect(() => { load(); }, [load]);

  const level = levelChoice ?? session.profile?.courseLevel ?? 'all';
  const definitionsData = definitions.state.status === 'ready' ? definitions.state.data : null;
  const matching = useMemo(() => definitionsData ? filterDefinitionList(definitionsData, { level, topics }) : [],
    [definitionsData, level, topics]);
  const groups = useMemo(() => {
    const byTopic = new Map<TopicCode, DefinitionCard[]>();
    for (const card of matching) {
      const cards = byTopic.get(card.topicCode);
      if (cards) cards.push(card);
      else byTopic.set(card.topicCode, [card]);
    }
    return byTopic;
  }, [matching]);
  const status = definitions.state.status === 'error' ? 'Unable to load definitions. Check that definitions.json is available and served over HTTP.'
    : !definitionsData ? 'Loading definitions…'
    : matching.length ? `Showing ${matching.length} of ${definitionsData.length} definitions in syllabus order.`
    : level !== 'all' && definitionsData.some(card => topics.includes(card.topicCode))
      ? `No ${level} definitions match these filters. Try switching Level to All levels.`
      : 'No definitions match these filters.';

  return (
    <section className="definition-list" aria-labelledby="listHeading">
      <div className="definition-list-heading">
        <div className="definition-list-title-row">
          <h2 id="listHeading">All definitions</h2>
          <button className="filter-toggle" type="button" aria-label={`${showFilters ? 'Hide' : 'Show'} definition filters`}
            aria-controls="listFilters" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6.5 7.2V19l-3 1.5v-8.3L4 5Z" /></svg>
          </button>
        </div>
        <p>Every term in syllabus order, including both SL and HL definitions.</p>
      </div>
      <div id="listFilters" className={`definition-list-filters${showFilters ? '' : ' hidden'}`} aria-label="Definition filters">
        <label>Level
          <select id="listLevel" value={level} onPointerDown={() => setLevelChoice(level)}
            onKeyDown={event => { if (levelSelectionKey(event.key)) setLevelChoice(level); }}
            onChange={event => setLevelChoice(event.target.value as DefinitionListLevel)}>
            <option value="all">All levels</option>
            <option value="SL">SL only</option>
            <option value="HL">HL only</option>
          </select>
        </label>
        <TopicSelector topics={SYLLABUS_TOPICS} selected={topics} onChange={setTopics} hint="Definitions from any selected topic are included." />
      </div>
      <p className="status" role="status">{status}</p>
      <div id="definitionList">
        {SYLLABUS_TOPICS.map(({ code }) => {
          const cards = groups.get(code);
          return cards && (
            <Fragment key={code}>
              <h3 className="definition-topic-heading">Topic {cards[0].topicLabel}</h3>
              {cards.map(card => (
                <article className="definition-list-item" key={card.id}>
                  <h4><RichText text={card.term} /></h4>
                  <p className="definition-list-text"><RichText text={card.definition} /></p>
                  <span className="definition-level">{card.level}</span>
                </article>
              ))}
            </Fragment>
          );
        })}
      </div>
      <DefinitionCredit />
    </section>
  );
}

export default function ResourcesPage() {
  const { search } = useLocation();
  const { openBooklet } = useBooklet();
  useEffect(() => { document.title = "Resources — Don't Memorise"; }, []);
  return (
    <main className="app">
      <div className="eyebrow">IB Diploma Physics · Reference</div>
      <h1>Resources</h1>
      <p className="lead">Look up equations in the data booklet or browse definitions in syllabus order.</p>
      <section className="card resources-booklet-banner" aria-labelledby="resourcesBookletHeading">
        <div>
          <h2 id="resourcesBookletHeading">Data booklet</h2>
          <p>Find equations, constants, and reference tables in one place.</p>
        </div>
        <button className="primary" type="button" onClick={event => openBooklet(event.currentTarget)}>Open data booklet</button>
      </section>
      <DefinitionList key={search} search={search} />
    </main>
  );
}
