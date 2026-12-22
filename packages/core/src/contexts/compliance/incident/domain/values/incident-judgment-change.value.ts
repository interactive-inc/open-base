import { z } from "zod"
import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"

/** 報告の要否の判定の結果。報告を要する、要しない。人が判定し、この基盤は判定しない。 */
const INCIDENT_JUDGMENT_RESULTS = ["reportable", "not_reportable"] as const

/**
 * 報告の要否の判定の版。一つの事故に一つで、版の識別子は事故の識別子。判定に使った事故の版、事実、根拠の記録、
 * 判定した日時、結果を持ち、判定した人は記録した人のアカウントで持つ。後から変える版には理由が要る。
 */
const schema = z.strictObject({
  incident_id: incidentFields.id,
  expected_revision: incidentFields.revision,
  /** 判定に使った事故の版。保存の時に最新の版でなければ記録しない。 */
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(INCIDENT_JUDGMENT_RESULTS),
  judged_at: incidentFields.instant,
  facts: incidentFields.text(5000),
  evidence: incidentFields.evidence,
  /** 判定を変える理由。最初の版は null、二つ目からは必須。 */
  reason: incidentFields.text(3000).nullable(),
})

type Props = Readonly<{
  incident_id: string
  expected_revision: number
  incident_revision: number
  result: "reportable" | "not_reportable"
  judged_at: string
  facts: string
  evidence: { type: "audit_event" | "observability"; id: string }[]
  reason: string | null
}>

export class IncidentJudgmentChange {
  static readonly schema = schema
  readonly incident_id
  readonly expected_revision
  readonly incident_revision
  readonly result
  readonly judged_at
  readonly facts
  readonly evidence
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.incident_id = value.incident_id
    this.expected_revision = value.expected_revision
    this.incident_revision = value.incident_revision
    this.result = value.result
    this.judged_at = value.judged_at
    this.facts = value.facts
    this.evidence = value.evidence
    this.reason = value.reason
    Object.freeze(this)
  }
}
