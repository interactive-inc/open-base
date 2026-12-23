import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

/** 安全委員会、衛生委員会、安全衛生委員会の構成の一つの版。 */
export const committeeInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(["safety", "health", "safety_and_health"]),
    name: text(200),
    workplace: text(200),
    members: z
      .array(
        z.strictObject({
          employee_id: id,
          seat: z.enum([
            "chair",
            "safety_manager",
            "health_supervisor",
            "occupational_physician",
            "safety_experienced",
            "health_experienced",
            "measurement_expert",
            "other",
          ]),
          /** 労働組合か労働者の過半数を代表する者の推薦に基づいて指名したか。 */
          recommended: z.boolean(),
        }),
      )
      .min(1)
      .max(100),
    status: z.enum(["active", "dissolved"]),
    reason,
  })
  .refine(
    (value) =>
      new Set(value.members.map((member) => member.employee_id)).size === value.members.length,
    { message: "duplicate member", path: ["members"] },
  )

/** 委員会の開催と議事の一つの版。個人の健康の情報は書かない。 */
export const committeeMeetingInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  committee_id: id,
  held_on: z.iso.date(),
  /** 版を記録する会社の今日。 */
  recorded_on: z.iso.date(),
  attendee_employee_ids: z
    .array(id)
    .min(1)
    .max(100)
    .refine((values) => new Set(values).size === values.length, "duplicate"),
  /** 委員会の意見と、それを踏まえて講じた措置の内容。 */
  opinions_and_measures: text(10000),
  important_matters: text(10000).nullable(),
  /** 議事録の原本。 */
  minutes: z
    .strictObject({ attachment_id: id, sha256: z.string().regex(/^[0-9a-f]{64}$/u) })
    .nullable(),
  /** 議事の概要を労働者に周知した日と方法。 */
  notice: z
    .strictObject({
      informed_on: z.iso.date(),
      method: z.enum(["posting", "document", "electronic"]),
    })
    .nullable(),
  status: z.enum(["recorded", "voided"]),
  reason,
})
