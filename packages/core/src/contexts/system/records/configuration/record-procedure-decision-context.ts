import type { SystemClockContext, SystemD1Context } from "@/lib/database/execution-context"
import type { SystemProposalView } from "@/contexts/system/workflow/domain/definitions/workflow/system-proposal-view.definition"
import type { ApproveSystemTaskCommand } from "@/contexts/system/workflow/interface/ports/task-decision"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"

/** 人間の判断資格は外部で解決し、Systemは固定した対象に対する判断を保存する。 */
export type RecordProcedureDecisionContext = SystemD1Context &
  SystemClockContext &
  Readonly<{
    prepareDecision: (
      input: Readonly<{
        proposal: SystemProposalView
        decisionTarget: Readonly<{
          proposalVersion: number
          proposalDigest: string
          taskKey: string
          taskRound: number
        }>
        actorAccountId: AccountId
        action: "approve" | "reject"
        decidedAt: Date
      }>,
    ) => Promise<
      | (Omit<ApproveSystemTaskCommand, "comment" | "decidedAt"> &
          Readonly<{
            action: "approve" | "reject" | "return"
            guards: ReadonlyArray<D1PreparedStatement>
            approvalGuards?: ReadonlyArray<D1PreparedStatement>
          }>)
      | Error
    >
  }>
