import { SystemD1ProposalAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-proposal.adapter"

/** Systemの提案・判断正本を読むquery口を開く。業務意味やCompany表示は組み立てない。 */
export function openSystemProposals(
  context: ConstructorParameters<typeof SystemD1ProposalAdapter>[0],
) {
  const target = new SystemD1ProposalAdapter(context)
  return Object.freeze({
    findBySeriesVersion: target.findBySeriesVersion.bind(target),
    findByNumber: target.findByNumber.bind(target),
    list: target.list.bind(target),
    listAttestations: target.listAttestations.bind(target),
    listTasks: target.listTasks.bind(target),
    findDelegation: target.findDelegation.bind(target),
    listTaskCandidateAccountIds: target.listTaskCandidateAccountIds.bind(target),
  })
}
