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
  .refine(
    (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
    "duplicate",
  )

/** 報告の要否の判定の一つの版。 */
export const incidentJudgmentInputSchema = z.strictObject({
  incident_id: id,
  expected_revision: revision,
  /** 判定に使った事故の版。 */
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(["reportable", "not_reportable"]),
  judged_at: instant,
  facts: text(5000),
  evidence,
  /** 判定を変える理由。最初の版は null。 */
  reason: text(3000).nullable(),
})
