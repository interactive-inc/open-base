import type { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"

/** 判断するときに送り返してもらう対象を、応答の形にする。 */
export function toApplicationDecisionTarget(state: ApplicationStateValue) {
  return {
    proposal_version: state.decisionTarget.proposalVersion,
    proposal_digest: state.decisionTarget.proposalDigest,
    task_key: state.decisionTarget.taskKey,
    task_round: state.decisionTarget.taskRound,
  }
}
