import { z } from "zod"

/** 事故の版と追記で共通の検証規則。 */
const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 根拠として指す記録。Systemの監査の記録（`audit_event`）と運用監視の記録（`observability`、要求の識別子など）の
 * 識別子だけを持ち、中身は写さない。
 */
const evidenceItem = z.strictObject({
  type: z.enum(["audit_event", "observability"]),
  id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
})
const evidence = distinct(evidenceItem, 50)

export const incidentFields = Object.freeze({ id, revision, instant, text, distinct, evidence })
