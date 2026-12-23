import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const reason = z.string().trim().min(1).max(3000)

/** 台帳にいない相手を社外の人物か組織に結び付ける記録の一つの版。 */
export const inquiryLinkInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    inquiry_id: id,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("organization"), organization_id: id }),
    ]),
    basis: z.enum(["human_confirmed", "corporate_number_match"]),
    evidence: z.enum(["reply", "call", "document", "meeting", "corporate_number", "other"]),
    status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
    reason,
  })
  .refine(
    (value) =>
      value.basis !== "corporate_number_match" ||
      (value.target.type === "organization" && value.evidence === "corporate_number"),
    "a corporate number match links an organization with the corporate number as evidence",
  )
