/**
 * Words for the welcome and the team agreement. Danny edits these.
 * Mission, vision and values come from Brand Book v4.
 *
 * IMPORTANT: when you change the wording of an agreement in a way members should re-read,
 * bump its version. Everyone is then asked to read/sign again; old signatures stay on record.
 */

export const WELCOME_VERSION = 1
export const TEAM_AGREEMENT_VERSION = 1

export const WELCOME = {
  greeting: 'Welcome to the team',
  note:
    'We’re so excited you’re here. Ocotillo is more than a team you show up to. It’s a company we build together, one rehearsal at a time. Take two minutes to read who we are and where we’re going.',
  signoff: '— Danny Garcia, Founder & Artistic Director, and Mayra Galvan, Co-Director & Choreographer',
  meaning:
    'The ocotillo evokes strength through adversity, renewal after difficult seasons and the beauty of growth. Its red flower is a symbol of our ability to bloom through movement, community and intention.',
  mission:
    'To develop dancers and create performances rooted in Latin and Afro-Caribbean dance traditions, combining musicality, discipline, individuality and artistic excellence.',
  vision:
    'To build a recognizable dance company whose artistry and cultural integrity inspire pride, with the potential to expand into education, workshops and an academy as we grow.',
  values: [
    { name: 'Elegance', text: 'Refinement, intention and control without pretension.' },
    { name: 'Musicality', text: 'Listen to the music, honor its rhythms and let movement respond.' },
    { name: 'Power', text: 'Presence, discipline and confidence grounded in technique.' },
    { name: 'Artistry', text: 'Individual expression, thoughtful choreography and creative exploration.' },
    { name: 'Cultural integrity', text: 'Respect the origins, communities, music and social traditions of each dance.' },
    { name: 'Longevity', text: 'Build sustainable bodies, supportive relationships and a lasting artistic practice.' }
  ],
  inclusive:
    'We pride ourselves on being an inclusive company. Every dancer belongs here, whatever your background, body, age, identity, or experience level. We lift each other up, give feedback with respect, and leave ego at the door. Harassment or exclusion of any kind isn’t tolerated.',
  motto: 'One company. Many expressions. One standard.'
}

export interface AgreementPoint { title: string; text: string }

/**
 * Each point gets its own checkbox. Draft for Danny to confirm (2026-12-20).
 * Still open: monthly amount, what happens if a card payment fails, leaving early.
 */
export const TEAM_AGREEMENT: { intro: string; points: AgreementPoint[] } = {
  intro: 'Ocotillo is a team, and teams run on commitment. Please read and agree to each point below.',
  points: [
    {
      title: '4-month team commitment',
      text:
        'Joining a team is a 4-month commitment. Your dues cover all 4 months, so they’re owed for the full commitment even if you stop attending partway through.'
    },
    {
      title: 'Monthly dues on the 1st',
      text:
        'Team dues are due at the very beginning of each month, on the 1st. Once card payments are set up in the app, you’ll put a card on file and dues will draft automatically on the 1st for the 4 months. Until then, Danny will tell you how to pay.'
    },
    {
      title: 'After the 4 months',
      text: 'Automatic drafts stop when the 4 months end. To continue, renew or change anything, talk to Danny.'
    },
    {
      title: 'Missing a class',
      text: 'If you’re going to miss a class, report it in the app under “I’ll miss a class”, before the class whenever possible.'
    },
    {
      title: 'Make-up private',
      text:
        'Every missed class is made up with a private lesson with Danny or Mayra. After you report an absence, it stays as a pending item on your home screen until you request your private in the app and it’s approved.'
    },
    {
      title: 'Respect and inclusion',
      text: 'I’ll treat teammates, coaches and families with respect and help keep Ocotillo a place where everyone belongs.'
    }
  ]
}
