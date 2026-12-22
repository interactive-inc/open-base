import { z } from "zod"
import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"

/** 経過の種類。影響の範囲の調査、封じ込め、復旧、再発防止の措置。 */
const INCIDENT_ENTRY_KINDS = ["investigation", "containment", "recovery", "prevention"] as const

/**
 * 経過の一件。追記だけで版を足さない。訂正は同じ事故の同じ種類の記録を `corrects_id` で一度だけ指す新しい記録で、
 * 元の記録は残す。
 */
const schema = z.strictObject({
  id: incidentFields.id,
  expected_revision: z.literal(0),
  incident_id: incidentFields.id,
  kind: z.enum(INCIDENT_ENTRY_KINDS),
  occurred_at: incidentFields.instant,
  body: incidentFields.text(5000),
  evidence: incidentFields.evidence,
  corrects_id: incidentFields.id.nullable(),
})

type Props = Readonly<{
  id: string
  expected_revision: 0
  incident_id: string
  kind: "investigation" | "containment" | "recovery" | "prevention"
  occurred_at: string
  body: string
  evidence: { type: "audit_event" | "observability"; id: string }[]
  corrects_id: string | null
}>

export class IncidentEntryChange {
  static readonly schema = schema
  readonly id
  readonly expected_revision
  readonly incident_id
  readonly kind
  readonly occurred_at
  readonly body
  readonly evidence
  readonly corrects_id

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.incident_id = value.incident_id
    this.kind = value.kind
    this.occurred_at = value.occurred_at
    this.body = value.body
    this.evidence = value.evidence
    this.corrects_id = value.corrects_id
    Object.freeze(this)
  }
}
