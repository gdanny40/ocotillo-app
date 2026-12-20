/**
 * Words for the welcome and the team agreement. Danny edits these.
 * Mission, vision and values come from Brand Book v4.
 *
 * IMPORTANT: when you change the wording of an agreement in a way members should re-read,
 * bump its version. Everyone is then asked to read/sign again; old signatures stay on record.
 */

export const WELCOME_VERSION = 1
export const TEAM_AGREEMENT_VERSION = 2 // v2 (2026-12-20): 3-month commitment

export const WELCOME = {
  greeting: 'Welcome to the team',
  note:
    'We’re so excited you’re here. Ocotillo is more than a team you show up to. It’s a company we build together, one rehearsal at a time. Take two minutes to read who we are and where we’re going.',
  signoff: '— Danny Garcia, Founder & Artistic Director',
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

/** Dues terms. Change these numbers here and the agreement text follows. */
export const DUES = {
  /** Monthly amount, e.g. '$120'. null = not announced yet (set before the January launch). */
  monthlyAmount: null as string | null,
  commitmentMonths: 3,
  /** Days after the 1st before a late fee applies. Danny was deciding between 3 and 5. */
  graceDays: 5,
  lateFee: '$25'
}

export const PRIVATES = { single: '$75', package: '$350', packageCount: 5 }

const amount = DUES.monthlyAmount ? `Team dues are ${DUES.monthlyAmount} a month` : 'Monthly team dues (amount to be announced before the January launch)'

/** Each point gets its own checkbox. Confirmed with Danny 2026-12-20. */
export const TEAM_AGREEMENT: { intro: string; points: AgreementPoint[] } = {
  intro: 'Ocotillo is a team, and teams run on commitment. Please read and agree to each point below.',
  points: [
    {
      title: `${DUES.commitmentMonths}-month (90-day) team commitment`,
      text:
        `Joining a team is a ${DUES.commitmentMonths}-month commitment. You can stop attending, but you still owe dues for all ${DUES.commitmentMonths} months (monthly dues × ${DUES.commitmentMonths}). After the first ${DUES.commitmentMonths} months, you can end your agreement by talking to Danny.`
    },
    {
      title: 'Monthly dues on the 1st',
      text:
        `${amount} are due at the beginning of each month, on the 1st. Once card payments are live in the app, you’ll keep a card on file and dues will draft automatically on the 1st. Until then, Danny will tell you how to pay.`
    },
    {
      title: 'Grace period and late fee',
      text:
        `If a payment doesn’t go through, you have a ${DUES.graceDays}-day grace period to fix it. After that, a ${DUES.lateFee} late fee is added.`
    },
    {
      title: 'Missing a class',
      text: 'If you’re going to miss a class, report it in the app under “I’ll miss a class”, before the class whenever possible.'
    },
    {
      title: 'Paid make-up private',
      text:
        `Every missed class is made up with a paid private lesson with Danny or Mayra to cover the material you missed: ${PRIVATES.single} for one lesson, or ${PRIVATES.package} for a package of ${PRIVATES.packageCount}. If a teammate missed the same class, you can book the private together. After you report an absence, it stays as a pending item on your home screen until you request your private in the app and it’s approved.`
    },
    {
      title: 'Respect and inclusion',
      text: 'I’ll treat teammates, coaches and families with respect and help keep Ocotillo a place where everyone belongs.'
    }
  ]
}
