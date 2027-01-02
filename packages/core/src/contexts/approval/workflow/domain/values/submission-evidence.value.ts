import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"

/** 申請番号から読んだ申請と、その案件に残っている判断。 */
export type SubmissionEvidence = Readonly<{
  proposal: SystemProposalView
  decisions: ReadonlyArray<
    Readonly<{
      taskKey: string
      round: number
      action: string
      actorAccountId: string
      representedAccountId: string
    }>
  >
}>
