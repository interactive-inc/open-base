import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 根拠として指す記録。Systemの監査の記録（`audit_event`）と運用監視の記録（`observability`、要求の識別子など）の
 * 識別子だけを持ち、中身は写さない。
 */
const evidence = z
  .array(
    z.strictObject({
      type: z.enum(["audit_event", "observability"]),
      id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
    }),
  )
  .max(50)
  .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/** 報告の要否の判定の結果。報告を要する、要しない。人が判定し、この基盤は判定しない。 */
const INCIDENT_JUDGMENT_RESULTS = ["reportable", "not_reportable"] as const

/**
 * 報告の要否の判定の版。一つの事故に一つで、版の識別子は事故の識別子。判定に使った事故の版、事実、根拠の記録、
 * 判定した日時、結果を持ち、判定した人は記録した人のアカウントで持つ。後から変える版には理由が要る。
 */
const schema = z.strictObject({
  incident_id: id,
  expected_revision: revision,
  /** 判定に使った事故の版。保存の時に最新の版でなければ記録しない。 */
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(INCIDENT_JUDGMENT_RESULTS),
  judged_at: instant,
  facts: text(5000),
  evidence,
  /** 判定を変える理由。最初の版は null、二つ目からは必須。 */
  reason: text(3000).nullable(),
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
