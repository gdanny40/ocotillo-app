import { supabase } from './supabase'
import type { AccountType, DancerInput } from './types'

/**
 * Creates the signed-in user's profile (status pending) and their dancer record(s)
 * in one server-side transaction. Roles are NOT set here: Danny grants them on approval.
 */
export async function submitSignup(input: {
  accountType: AccountType
  fullName: string
  phone: string | null
  dancers: DancerInput[]
}) {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  const { error } = await supabase.rpc('submit_signup', {
    p_account_type: input.accountType,
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_dancers: input.dancers
  })
  if (error) throw error
}
