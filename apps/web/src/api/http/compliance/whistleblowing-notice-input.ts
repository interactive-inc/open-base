import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 窓口と担当者を周知した記録の一つの版。二つ目からの版は理由を持つ。 */
export const whistleblowingNoticeInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    informed_on: date,
    method: z.enum(["posting", "email", "meeting", "training", "regulation", "other"]),
    audience: text(500),
    summary: text(3000),
    content: z
      .discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("attachment"),
          attachment_id: id,
          sha256,
        }),
        z.strictObject({ type: z.literal("text_hash"), sha256 }),
      ])
      .nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.expected_revision === 0 || value.reason !== null, {
    message: "reason required",
    path: ["reason"],
  })
