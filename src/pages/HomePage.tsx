import { useEffect } from 'react';
import { Link } from 'react-router-dom';

const options = [
  { title: 'Mixed flashcards', to: '/study?mode=both', icon: '±', description: 'Practise equations and definitions together in one active-recall deck.', link: 'Start a mixed deck →' },
  { title: 'Equation practice', to: '/study?mode=equations', icon: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M18 4H6l6 8-6 8h12" stroke="currentColor" strokeWidth="3" />
    </svg>
  ), description: 'Work through an equation, recall what each variable means, and describe the physics behind it.', link: 'Explore equations →' },
  { title: 'Definition flashcards', to: '/study?mode=definitions', icon: 'Aa', description: 'Recall the definition for each physics term. Reveal the answer when you’re ready.', link: 'Explore definitions →' },
  { title: 'Resources', to: '/resources', icon: '≡', description: 'Open the data booklet, look up definitions, or explore interactive physics simulations.', link: 'Browse resources →' },
];

export function HomePage() {
  useEffect(() => { document.title = "Don't Memorise — IB Physics revision"; }, []);
  return (
    <main className="app home">
      <section className="home-hero">
        <div className="eyebrow">IB Diploma Physics · Active recall</div>
        <h1>Understand it.<br />Then remember it.</h1>
        <p className="lead">Build confidence with focused practice for the equations and definitions in your Physics course. Short sessions, one card at a time.</p>
        <Link className="primary" to="/study">Start studying</Link>
      </section>
      <div className="section-heading">
        <h2>Choose your practice</h2>
        <p>Pick a deck and get straight to active recall.</p>
      </div>
      <section className="study-options" aria-label="Study options">
        {options.map(({ title, to, icon, description, link }) => (
          <Link key={to} className="study-option" to={to}>
            <span className="study-icon" aria-hidden="true">{icon}</span>
            <h3>{title}</h3>
            <p>{description}</p>
            <span className="study-link">{link}</span>
          </Link>
        ))}
      </section>
      <p className="home-dashboard-note">Rate your recall as you go. Sign in, then open your profile menu to follow your progress.</p>
      <footer className="page-footer">Made for thoughtful practice. Check the current IB Physics data booklet for authoritative syllabus wording.</footer>
    </main>
  );
}
