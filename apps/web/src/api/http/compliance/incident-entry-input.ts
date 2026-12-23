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
  .refine(
    (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
    "duplicate",
  )

/** 経過の一件。訂正は同じ事故の同じ種類の記録を `corrects_id` で指す。 */
export const incidentEntryInputSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  incident_id: id,
  kind: z.enum(["investigation", "containment", "recovery", "prevention"]),
  occurred_at: instant,
  body: text(5000),
  evidence,
  corrects_id: id.nullable(),
})
