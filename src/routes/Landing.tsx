import { Link } from 'react-router-dom'

export function Landing() {
  return (
    <section className="hero">
      <p className="eyebrow" style={{ color: 'var(--gold)' }}>El Paso, Texas</p>
      <h1>OCOTILLO</h1>
      <p style={{ letterSpacing: '.48em', fontSize: 10, color: 'var(--gold)', margin: 0 }}>DANCE COMPANY</p>
      <div className="rule" />
      <p className="tag">Rooted in rhythm. Made to bloom.</p>
      <p style={{ opacity: .8, lineHeight: 1.6 }}>
        The member hub for Ocotillo dancers and their families. Sign up, and once you're approved you'll see your teams and schedule here.
      </p>
      <Link className="btn block" to="/join">Join Ocotillo</Link>
      <Link className="btn ghost block" to="/join?mode=signin">I already have an account</Link>
    </section>
  )
}
