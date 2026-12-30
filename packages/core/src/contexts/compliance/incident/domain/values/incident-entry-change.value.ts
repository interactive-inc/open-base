import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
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

/** 経過の種類。影響の範囲の調査、封じ込め、復旧、再発防止の措置。 */
const INCIDENT_ENTRY_KINDS = ["investigation", "containment", "recovery", "prevention"] as const

/**
 * 経過の一件。追記だけで版を足さない。訂正は同じ事故の同じ種類の記録を `corrects_id` で一度だけ指す新しい記録で、
 * 元の記録は残す。
 */
const schema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  incident_id: id,
  kind: z.enum(INCIDENT_ENTRY_KINDS),
  occurred_at: instant,
  body: text(5000),
  evidence,
  corrects_id: id.nullable(),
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
