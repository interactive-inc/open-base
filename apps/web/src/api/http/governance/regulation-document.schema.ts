import { z } from "zod"

/** 原本の添付。Systemの添付の内容のハッシュと名前で版に固定する。 */
export const regulationDocumentSchema = z.strictObject({
  attachment_id: z.uuid().lowercase(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})
