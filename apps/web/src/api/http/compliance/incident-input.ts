import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const instant = z.iso
  .datetime({ offset: true })
  .refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 事故の一つの版。題名と概要には個人データを書かず、影響を受けた記録は参照で送る。 */
export const incidentInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  summary: text(3000),
  kind: z.enum(["leak", "loss", "damage", "unauthorized_access", "mis_sending", "other"]),
  discovered_at: instant,
  discoverer: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("principal"), principal_id: id }),
    z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
  ]),
  /** 期限を知らせる担当者の従業員。未定なら null。 */
  assignee_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .nullable(),
  /** 持ち主の種類（`external/person` のような、HTTPの先頭と集約の名前）、識別子、版。 */
  affected_records: z
    .array(
      z.strictObject({
        owner: z.string().regex(/^[a-z][a-z0-9-]{0,49}(?:\/[a-z][a-z0-9-]{0,49})?$/u, "owner kind"),
        id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
        revision: z.number().int().positive().max(2147483647),
      }),
    )
    .max(200)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    ),
  affected_people: z
    .strictObject({
      estimate: z.number().int().min(0).max(1_000_000_000),
      basis: text(1000),
    })
    .nullable(),
  categories: z.strictObject({
    special_care: z.boolean(),
    financial_damage: z.boolean(),
    unlawful_purpose: z.boolean(),
    over_thousand: z.boolean(),
  }),
  status: z.enum(["open", "closed"]),
  reason: text(3000),
})
