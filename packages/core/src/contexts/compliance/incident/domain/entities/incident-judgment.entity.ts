import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"

/** 判定を記録するときに読む、事故の最新の版と要求の主体。 */
type IncidentJudgmentContext = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  status: IncidentEntity["status"]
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

  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の判定。 */
  static open(
    command: IncidentJudgmentChange,
    context: IncidentJudgmentContext,
  ): IncidentJudgmentEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("incident_judgment_revision_conflict")
    }

    const judgment = IncidentJudgmentEntity.from(command)

    return judgment.check(context) ?? judgment
  }

  /** 後から変える判定。理由が要る。 */
  change(
    command: IncidentJudgmentChange,
    context: IncidentJudgmentContext,
  ): IncidentJudgmentEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("incident_judgment_revision_conflict")
    }

    const next = IncidentJudgmentEntity.from(command)
    const refused = next.check(context)

    if (refused) {
      return refused
    }

    return next.reason === null ? new ConflictError("incident_judgment_reason_required") : next
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: IncidentJudgmentChange) {
    return new IncidentJudgmentEntity({
      incidentId: command.incident_id,
      baseRevision: command.expected_revision,
      incidentRevision: command.incident_revision,
      result: command.result,
      judgedAt: command.judged_at,
      facts: command.facts,
      evidence: command.evidence,
      reason: command.reason,
    })
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: IncidentJudgmentChange) {
    return sameJson(this, IncidentJudgmentEntity.from(command))
  }

  /** この判定を今の事故に記録できない理由。 */
  private check(context: IncidentJudgmentContext): ApplicationError | null {
    if (!context.decidedByHuman) {
      return new ForbiddenError("incident_human_decision_required")
    }

    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (this.incidentRevision !== context.incidentRevision) {
      return new ConflictError("incident_revision_stale")
    }

    const judgedAt = Date.parse(this.judgedAt)

    if (judgedAt > context.now.getTime()) {
      return new ConflictError("incident_judged_in_future")
    }

    if (judgedAt < Date.parse(context.discoveredAt)) {
      return new ConflictError("incident_judged_before_discovery")
    }

    return null
  }
}
