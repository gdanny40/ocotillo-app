export type Role = 'owner' | 'coach' | 'dancer' | 'parent'
export type MemberStatus = 'pending' | 'approved' | 'rejected'
export type AccountType = 'dancer' | 'parent'
/** Team member (company teams) or private student (privates only). */
export type MemberType = 'team' | 'private'

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  account_type: AccountType
  status: MemberStatus
  avatar_path: string | null
  /** Missing until migration 0017 has run; treat as 'team'. */
  member_type?: MemberType
}

export interface DancerInput {
  full_name: string
  birthdate: string | null
}
