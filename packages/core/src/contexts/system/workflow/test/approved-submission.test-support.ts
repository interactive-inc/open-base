import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"

/** `author` が提出し、代理を含む別の人が最終回で承認した申請の証跡。 */
export function submissionEvidence(
  input: Readonly<{ number: number; body: unknown }>,
): Parameters<typeof ApprovedSubmission.verify>[0] {
  return {
    proposal: {
      number: input.number,
      status: "approved",
      lastTaskOutcome: "approved",
      createdByAccountId: "author",
      createdAt: new Date("2026-05-02T00:00:00Z"),
      procedureKey: "review",
      procedureRevision: 1,
      bodyJson: JSON.stringify(input.body),
      lastTaskKey: "review",
      lastTaskRound: 2,
    } as unknown as SystemProposalView,
    decisions: [
      {
        taskKey: "review",
        round: 2,
        action: "approve",
        actorAccountId: "reviewer",
        representedAccountId: "manager",
      },
    ],
    procedure: "review@1",
    author: "author",
    submittedAt: "2026-05-01T00:00:00Z",
  }
}
