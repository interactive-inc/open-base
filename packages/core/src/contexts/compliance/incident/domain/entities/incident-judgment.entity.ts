import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"

/** 判定を記録するときに読む、事故の最新の版と要求の主体。 */
type IncidentJudgmentContext = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  status: IncidentChange["status"]
  /** 事故の最新の版の番号。 */
  incidentRevision: number
  discoveredAt: string
}>
type IncidentJudgmentEvidence = { type: "audit_event" | "observability"; id: string }[]

type Props = Readonly<{
  incidentId: string
  baseRevision: number
  incidentRevision: number
  result: "reportable" | "not_reportable"
  judgedAt: string
  facts: string
  evidence: IncidentJudgmentEvidence
  reason: string | null
}>

/**
 * 報告の要否の判定の版。人が本人のセッションで記録し、判定した人は記録した人のアカウントになる。判定に使った事故の
 * 版は最新の版に限り、判定した日時は発見した日時より前にも今より後にもしない。後から変える版には理由が要り、前の
 * 版は残す。この基盤は報告が要るかどうかを判定しない。
 */
export class IncidentJudgmentEntity {
  readonly incidentId
  readonly baseRevision
  readonly incidentRevision
  readonly result
  readonly judgedAt
  readonly facts
  readonly evidence
  readonly reason

  private constructor(props: Props) {
    this.incidentId = props.incidentId
    this.baseRevision = props.baseRevision
    this.incidentRevision = props.incidentRevision
    this.result = props.result
    this.judgedAt = props.judgedAt
    this.facts = props.facts
    this.evidence = props.evidence
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: IncidentJudgmentChange | null,
    input: IncidentJudgmentChange,
    context: IncidentJudgmentContext,
  ): IncidentJudgmentEntity | ApplicationError {
    const next = new IncidentJudgmentChange(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("incident_judgment_revision_conflict")
    }

    if (!context.decidedByHuman) {
      return new ForbiddenError("incident_human_decision_required")
    }

    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (next.incident_revision !== context.incidentRevision) {
      return new ConflictError("incident_revision_stale")
    }

    const judgedAt = Date.parse(next.judged_at)

    if (judgedAt > context.now.getTime()) {
      return new ConflictError("incident_judged_in_future")
    }

    if (judgedAt < Date.parse(context.discoveredAt)) {
      return new ConflictError("incident_judged_before_discovery")
    }

    if (previous && next.reason === null) {
      return new ConflictError("incident_judgment_reason_required")
    }

    return new IncidentJudgmentEntity({
      incidentId: next.incident_id,
      baseRevision: next.expected_revision,
      incidentRevision: next.incident_revision,
      result: next.result,
      judgedAt: next.judged_at,
      facts: next.facts,
      evidence: next.evidence,
      reason: next.reason,
    })
  }
}
