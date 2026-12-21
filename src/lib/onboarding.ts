import { useCallback, useEffect, useState } from 'react'
import { listMyAgreements, signAgreement, type AgreementKey, type SignedAgreement } from './api'
import { isConfigured } from './supabase'
import { useSession } from './session'
import type { Profile, Role } from './types'
import { TEAM_AGREEMENT_VERSION, WELCOME_VERSION } from '../content/onboarding'

export const CURRENT_VERSION: Record<AgreementKey, number> = { welcome: WELCOME_VERSION, team: TEAM_AGREEMENT_VERSION }

/** Which agreements this member has to complete. Danny signs nothing; coaches and private students only read the welcome. */
export function requiredAgreements(primaryRole: Role | null, profile: Profile | null): AgreementKey[] {
  if (!profile || primaryRole === 'owner') return []
  if (primaryRole === 'coach') return ['welcome']
  // Private students don't join a team, so there's no team agreement (dues, attendance) to sign.
  if (profile.member_type === 'private') return ['welcome']
  return ['welcome', 'team']
}

// Preview mode (no Supabase): keep signatures in this tab only.
const PREVIEW_KEY = 'preview-agreements'
function previewList(): SignedAgreement[] {
  return JSON.parse(sessionStorage.getItem(PREVIEW_KEY) ?? '[]')
}

export function useOnboarding() {
  const { profile, primaryRole } = useSession()
  const [signed, setSigned] = useState<SignedAgreement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const userId = profile?.id

  const reload = useCallback(async () => {
    if (!userId) { setLoading(false); return }
    setLoading(true); setError(null)
    try { setSigned(isConfigured ? await listMyAgreements(userId) : previewList()) }
    catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t load your agreements.') }
    finally { setLoading(false) }
  }, [userId])

  useEffect(() => { void reload() }, [reload])

  const required = requiredAgreements(primaryRole, profile)
  const isDone = (k: AgreementKey) => signed.some((s) => s.agreement === k && s.version === CURRENT_VERSION[k])
  const remaining = required.filter((k) => !isDone(k))

  async function sign(k: AgreementKey, signedName: string | null) {
    if (!userId) return
    if (isConfigured) await signAgreement(userId, k, CURRENT_VERSION[k], signedName)
    else sessionStorage.setItem(PREVIEW_KEY, JSON.stringify([...previewList(), { agreement: k, version: CURRENT_VERSION[k], signed_name: signedName, signed_at: new Date().toISOString() }]))
    await reload()
  }

  return { loading, error, signed, required, remaining, isDone, sign, reload }
}
