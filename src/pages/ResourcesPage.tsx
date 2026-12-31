import { useEffect } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { OrbitIcon } from '../components/OrbitIcon';
import { useBooklet } from '../context/BookletContext';
import { parseTopicParam } from '../lib/syllabus';

export default function ResourcesPage() {
  const { search } = useLocation();
  const { openBooklet } = useBooklet();
  useEffect(() => { document.title = "Resources — Don't Memorise"; }, []);
  if (parseTopicParam(search).length > 0) return <Navigate to={`/resources/definitions${search}`} replace />;

  return (
    <main className="app">
      <div className="eyebrow">IB Diploma Physics · Reference</div>
      <h1>Resources</h1>
      <p className="lead">Look up equations in the data booklet, browse definitions, or explore interactive physics simulations.</p>
      <section className="card resources-booklet-banner" aria-labelledby="resourcesBookletHeading">
        <div>
          <h2 id="resourcesBookletHeading">Data booklet</h2>
          <p>Find equations, constants, and reference tables in one place.</p>
        </div>
        <button className="primary" type="button" onClick={event => openBooklet(event.currentTarget)}>Open data booklet</button>
      </section>
      <section className="study-options resources-options" aria-label="More resources">
        <Link className="study-option" to="/resources/definitions">
          <span className="study-icon" aria-hidden="true">≡</span>
          <h2>Definitions</h2>
          <p>Browse SL and HL definitions in syllabus order, with filters for level and topic.</p>
          <span className="study-link">Browse definitions →</span>
        </Link>
        <Link className="study-option" to="/resources/simulations">
          <span className="study-icon" aria-hidden="true"><OrbitIcon /></span>
          <h2>Simulations</h2>
          <p>Experiment with interactive physics simulations matched to IB Diploma topics.</p>
          <span className="study-link">Explore simulations →</span>
        </Link>
      </section>
    </main>
  );
}
