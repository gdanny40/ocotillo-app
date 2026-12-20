export type Role = 'owner' | 'coach' | 'dancer' | 'parent'
export type MemberStatus = 'pending' | 'approved' | 'rejected'
export type AccountType = 'dancer' | 'parent'

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  account_type: AccountType
  status: MemberStatus
  avatar_path: string | null
}

export interface DancerInput {
  full_name: string
  birthdate: string | null
}
