import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { OrbitIcon } from '../components/OrbitIcon';
import { formatSimulationTopic, SIMULATIONS, simulationPath } from '../lib/simulations';

const icons = { orbit: OrbitIcon };

export default function SimulationsPage() {
  useEffect(() => { document.title = "Simulations — Don't Memorise"; }, []);
  return (
    <main className="app simulations-page">
      <Link className="back-link" to="/resources">← Resources</Link>
      <div className="eyebrow">IB Diploma Physics · Resources</div>
      <h1>Simulations</h1>
      <p className="lead">Explore IB Diploma Physics topics by changing variables and seeing what happens.</p>
      <section className="sim-grid" aria-label="Physics simulations">
        {SIMULATIONS.map(sim => {
          const Icon = icons[sim.icon];
          return (
            <Link className="sim-card" key={sim.slug} to={simulationPath(sim.slug)}>
              <span className="badge sim-topic-badge">{formatSimulationTopic(sim.topicCode)}</span>
              <span className="sim-icon" aria-hidden="true"><Icon /></span>
              <h2 className="sim-name">{sim.name}</h2>
              <p className="sim-description">{sim.description}</p>
            </Link>
          );
        })}
      </section>
    </main>
  );
}
