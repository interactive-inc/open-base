import { z } from "zod"

const id = z.uuid().lowercase()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 本人確認の記録。人が確かめた結果を送る。 */
export const privacyVerificationInputSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  subject: z.enum(["requester", "agent"]),
  method: z.enum([
    "in_person_document",
    "mailed_document",
    "registered_account",
    "registered_phone_callback",
    "other",
  ]),
  result: z.enum(["verified", "failed"]),
  verified_at: z.iso.datetime({ offset: true }),
  note: text(1000).nullable(),
})
