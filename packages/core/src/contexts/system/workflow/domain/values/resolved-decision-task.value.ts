import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"

/** 会社などの資格の持ち主が決めた、次に判断する段階とその候補。Systemは意味を解釈せずに固定する。 */
export type ResolvedDecisionTask = Readonly<{
  key: string
  requiredApprovals: number
  requiredParticipants?: number
  negativeDecisionRule?: "any-reject" | "approval-impossible"
  delegationPolicy?: "allowed" | "forbidden"
  returnPolicy?: "allowed" | "forbidden"
  openedAt: Date
  dueAt: Date | null
  candidates: ReadonlyArray<
    Readonly<{
      accountId: AccountIdValue["value"]
      source: "primary" | "escalation"
      evidenceContext: string
      evidenceKind: string
      evidenceId: string
      evidenceVersion: string
      eligibilityDigest: ProposalDigestValue["value"]
      eligibleFrom: Date | null
      resolvedAt: Date
    }>
  >
  excludedAccountIds: ReadonlyArray<AccountIdValue["value"]>
}>
