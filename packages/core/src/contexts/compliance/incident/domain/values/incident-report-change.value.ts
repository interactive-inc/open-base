import { z } from "zod"
import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { reportingInputRules } from "@open-base/core/compliance/incident/lib/reporting/reporting-input-rules"

/** 送った相手。委員会や監督機関、影響を受けた本人、その他。 */
const INCIDENT_RECIPIENTS = ["regulator", "affected_people", "other"] as const

/**
 * 報告と通知を送った記録。送るのはこの基盤の外で、ここには誰に、いつ、何を送ったかだけを残す。内容はSystemの添付の
 * 識別子と内容のハッシュか、送った本文のハッシュで指し、本文は写さない。訂正は同じ事故の同じ種類の記録を一度だけ
 * 指す新しい記録で、元の記録は残す。
 */
const schema = z.strictObject({
  id: incidentFields.id,
  expected_revision: z.literal(0),
  incident_id: incidentFields.id,
  kind: z.enum(reportingInputRules.INCIDENT_REPORT_KINDS),
  recipient: z.strictObject({
    type: z.enum(INCIDENT_RECIPIENTS),
    /** 宛先の説明。委員会の窓口、事業所管大臣、通知した方法など。その他の相手では必須。 */
    description: incidentFields.text(500).nullable(),
  }),
  sent_at: incidentFields.instant,
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: incidentFields.id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  ]),
  note: incidentFields.text(1000).nullable(),
  corrects_id: incidentFields.id.nullable(),
})

type Props = Readonly<{
  id: string
  expected_revision: 0
  incident_id: string
  kind: "other" | "preliminary_report" | "final_report" | "gdpr_notification" | "person_notice"
  recipient: { type: "other" | "affected_people" | "regulator"; description: string | null }
  sent_at: string
  content:
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "text_hash"; sha256: string }
  note: string | null
  corrects_id: string | null
}>

export class IncidentReportChange {
  static readonly schema = schema
  readonly id
  readonly expected_revision
  readonly incident_id
  readonly kind
  readonly recipient
  readonly sent_at
  readonly content
  readonly note
  readonly corrects_id

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.incident_id = value.incident_id
    this.kind = value.kind
    this.recipient = value.recipient
    this.sent_at = value.sent_at
    this.content = value.content
    this.note = value.note
    this.corrects_id = value.corrects_id
    Object.freeze(this)
  }
}
