import type { SyllabusTopic, TopicCode } from '../lib/syllabus';

interface Props {
  topics: readonly SyllabusTopic[];
  selected: readonly TopicCode[];
  onChange: (codes: TopicCode[]) => void;
  hint: string;
}

export function TopicSelector({ topics, selected, onChange, hint }: Props) {
  const count = topics.filter(({ code }) => selected.includes(code)).length;
  const summary = count === 0 ? 'None selected' : count === topics.length ? 'All' : `${count} of ${topics.length}`;
  return (
    <details className="topic-filter" open>
      <summary>Topics ({summary})</summary>
      <p className="filter-hint">{hint}</p>
      <div className="topic-actions">
        <button className="tertiary" type="button" onClick={() => onChange(topics.map(({ code }) => code))}>Select all</button>
        <button className="tertiary" type="button" onClick={() => onChange([])}>Clear</button>
      </div>
      <div className="topic-options">
        {topics.map(({ code, name }) => (
          <label className="topic-option" key={code}>
            <input type="checkbox" value={code} checked={selected.includes(code)}
              onChange={event => onChange(event.target.checked ? [...selected, code] : selected.filter(value => value !== code))} />
            {code}: {name}
          </label>
        ))}
      </div>
    </details>
  );
}
