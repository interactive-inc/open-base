import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

/** 保存済みの判断から読んだ一票。誰が誰の代わりに何を決めたかを示す。 */
export type SystemAttestationView = Readonly<{
  id: string
  taskKey: string
  round: number
  actorAccountId: AccountIdValue["value"]
  representedAccountId: AccountIdValue["value"]
  delegationId: string | null
  action: "approve" | "reject" | "return"
  comment: string | null
  decidedAt: Date
}>
