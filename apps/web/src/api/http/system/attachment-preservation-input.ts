import { z } from "zod"

/** 添付の保全を登録する入力。対象の添付と操作した人は、入口がURLと認証から決める。 */
export const attachmentPreservationInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(["hold", "retention"]),
  retainUntil: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  reason: z.string().trim().min(1).max(1000),
})
