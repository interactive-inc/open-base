import {
  incidentJudgmentCommandSchema,
  type IncidentJudgmentCommand,
  type IncidentStatus,
} from "@open-base/core/compliance/incident/domain/incident-command"

export type IncidentJudgmentFailure =
  | "incident_judgment_revision_conflict"
  | "incident_human_decision_required"
  | "incident_closed"
  | "incident_revision_stale"
  | "incident_judged_in_future"
  | "incident_judged_before_discovery"
  | "incident_judgment_reason_required"

/** 判定を記録するときに読む、事故の最新の版と要求の主体。 */
export type IncidentJudgmentContext = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  status: IncidentStatus
  /** 事故の最新の版の番号。 */
  incidentRevision: number
  discoveredAt: string
}>

/**
 * 報告の要否の判定の版。人が本人のセッションで記録し、判定した人は記録した人のアカウントになる。判定に使った事故の
 * 版は最新の版に限り、判定した日時は発見した日時より前にも今より後にもしない。後から変える版には理由が要り、前の
 * 版は残す。この基盤は報告が要るかどうかを判定しない。
 */
export class IncidentJudgmentEntity {
  private constructor(readonly snapshot: Readonly<IncidentJudgmentCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: IncidentJudgmentCommand | null,
    input: IncidentJudgmentCommand,
    context: IncidentJudgmentContext,
  ): IncidentJudgmentEntity | IncidentJudgmentFailure {
    const next = Object.freeze(incidentJudgmentCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "incident_judgment_revision_conflict"
    if (!context.decidedByHuman) return "incident_human_decision_required"
    if (context.status === "closed") return "incident_closed"
    if (next.incident_revision !== context.incidentRevision) return "incident_revision_stale"
    const judgedAt = Date.parse(next.judged_at)
    if (judgedAt > context.now.getTime()) return "incident_judged_in_future"
    if (judgedAt < Date.parse(context.discoveredAt)) return "incident_judged_before_discovery"
    if (previous && next.reason === null) return "incident_judgment_reason_required"
    return new IncidentJudgmentEntity(next)
  }
}
