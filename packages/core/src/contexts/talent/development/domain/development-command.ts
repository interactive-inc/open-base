import { z } from "zod"

const label = z.string().trim().min(1).max(200)
export const developmentCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    kind: z.enum(["skill", "qualification", "training"]),
    action: z.enum(["record", "enroll", "complete", "amend", "withdraw"]),
    on: z.iso.date(),
    expires_on: z.iso.date().nullable(),
    evidence: label.nullable(),
    level: z.number().int().min(1).max(5).nullable(),
  })
  .refine(
    (c) =>
      (!c.expires_on || c.on < c.expires_on) &&
      (c.kind === "qualification" || !c.expires_on) &&
      (c.kind === "skill") === (c.level !== null) &&
      (c.kind !== "qualification" || !!c.evidence),
  )
export type DevelopmentCommand = z.infer<typeof developmentCommandSchema>
