import type { CompanyGovernanceAuthorityResolution } from "@open-base/core/company/organization/domain/values/company-governance-authority-resolution.value"

type Resolution = CompanyGovernanceAuthorityResolution<string>
type Candidate = Resolution["candidates"][number]
type Command = Readonly<{
  resolution: Resolution
  criterionIndex: number
  taskKey: string
  openedAt: Date
  dueAt: Date | null
}>
type Props = Readonly<{
  evidence: ReadonlyArray<Resolution["snapshot"] & Candidate & { readonly criterionIndex: number }>
  terms: Readonly<{
    requiredApprovals: number
    requiredParticipants: number
    negativeDecisionRule: "any-reject" | "approval-impossible"
    delegationPolicy: "allowed" | "forbidden"
    returnPolicy: "allowed" | "forbidden"
  }>
}>

/** 一つの責務の資格だけを使い、個人判断か同一の合議体による判断かを確定する。 */
export class CompanyGovernanceDecisionPlanValue {
  readonly evidence
  readonly terms

  private constructor(props: Props) {
    this.evidence = Object.freeze(props.evidence)
    this.terms = Object.freeze(props.terms)
    Object.freeze(this)
  }

  static create(command: Command): CompanyGovernanceDecisionPlanValue | null {
    if (
      !Number.isSafeInteger(command.criterionIndex) ||
      command.criterionIndex < 0 ||
      command.taskKey.length < 1 ||
      command.taskKey.length > 100 ||
      !Number.isFinite(command.openedAt.getTime()) ||
      (command.dueAt !== null &&
        (!Number.isFinite(command.dueAt.getTime()) ||
          command.dueAt.getTime() < command.openedAt.getTime()))
    ) {
      return null
    }

    const snapshot = command.resolution.snapshot
    const evidence: Props["evidence"][number][] = []
    let first: Candidate["qualifications"][number] | undefined
    let delegationAllowed = true

    for (const candidate of command.resolution.candidates) {
      const qualifications = candidate.qualifications.filter(
        (qualification) => qualification.criterionIndex === command.criterionIndex,
      )

      if (qualifications.length === 0) {
        continue
      }

      for (const qualification of qualifications) {
        first ??= qualification
        delegationAllowed &&= qualification.delegationAllowed

        if (first.collectiveDecision === null) {
          if (qualification.collectiveDecision !== null) {
            return null
          }
        } else if (
          qualification.assignmentId !== first.assignmentId ||
          JSON.stringify(qualification.collectiveDecision) !==
            JSON.stringify(first.collectiveDecision)
        ) {
          return null
        }
      }

      evidence.push(
        Object.freeze({
          schemaVersion: snapshot.schemaVersion,
          source: snapshot.source,
          asOf: snapshot.asOf,
          organizationRevision: snapshot.organizationRevision,
          criterionIndex: command.criterionIndex,
          employeeId: candidate.employeeId,
          accountId: candidate.accountId,
          qualifications: Object.freeze(qualifications),
        }),
      )
    }

    if (first === undefined) {
      return null
    }

    const collective = first.collectiveDecision

    if (
      collective !== null &&
      (collective.votingMemberCount < evidence.length ||
        collective.quorumRequired > evidence.length ||
        collective.approvalRequired > evidence.length)
    ) {
      return null
    }

    return new CompanyGovernanceDecisionPlanValue({
      evidence,
      terms: {
        requiredApprovals: collective?.approvalRequired ?? 1,
        requiredParticipants: collective?.quorumRequired ?? 1,
        negativeDecisionRule: collective === null ? "any-reject" : "approval-impossible",
        delegationPolicy: delegationAllowed ? "allowed" : "forbidden",
        returnPolicy: collective === null ? "allowed" : "forbidden",
      },
    })
  }
}
