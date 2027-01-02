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
          employee_id: z.string().regex(/^\S{1,128}$/),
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
