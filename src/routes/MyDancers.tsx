import { listComingSoon, listMyDancers } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { LoadState } from '../components/State'

function ComingSoon() {
  const { data } = useLoad(listComingSoon)
  if (!data?.length) return null
  return (
    <>
      <p className="eyebrow" style={{ marginTop: 22 }}>Coming soon</p>
      {data.map((t) => (
        <div className="card teaser" key={t.id}>
          <span className="pill pending">Coming soon</span>
          <h3 style={{ marginTop: 8 }}>{t.name}</h3>
          {t.style && <p className="muted" style={{ margin: '0 0 4px' }}>{t.style}</p>}
          {t.teaser && <p style={{ margin: 0 }}>{t.teaser}</p>}
        </div>
      ))}
    </>
  )
}

export function MyDancers({ title = 'My dancers', eyebrow = 'Family', showComingSoon = false }: { title?: string; eyebrow?: string; showComingSoon?: boolean }) {
  const { data, error, loading } = useLoad(listMyDancers)
  return (
    <>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="title">{title}</h1>
      <LoadState loading={loading} error={error} empty={!!data && data.length === 0} emptyText="No dancers linked to this account yet." />
      {data?.map((d) => {
        const teams = d.team_memberships.filter((m) => m.teams).map((m) => ({ ...m.teams!, captain: m.is_captain }))
        return (
          <div className="card" key={d.id}>
            <h3>{d.full_name}</h3>
            {teams.length === 0
              ? <p className="muted" style={{ margin: 0 }}>Not placed on a team yet. Danny will place {d.full_name.split(' ')[0]} soon.</p>
              : teams.map((t) => <span key={t.id} className="pill ok" style={{ marginRight: 6 }}>{t.name}{t.captain ? ' · ★ Captain' : ''}</span>)}
          </div>
        )
      })}
      {showComingSoon && <ComingSoon />}
    </>
  )
}
