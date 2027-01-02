/**
 * アプリを操作する主体。サインインと在籍、エージェントへの許可を確かめ終えた結果で、履歴と監査にそのまま残す。
 * grant はエージェントが許可を受けて操作しているときだけ持つ。
 */
export type AppActor = Readonly<{
  organizationId: string
  accountId: string
  channel: string
  grant?: Readonly<{
    id: string
    mode: string
    sponsorId: string
    expiresAt: number
    version: number
  }>
  employeeId: string | null
  principalId: string | null
  credentialId: string | null
  canDesign: boolean
  canPublish: boolean
  canManage: boolean
  canWrite: boolean
}>
