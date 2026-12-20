import { z } from "zod"

/**
 * 版を追記する台帳の記録を全ての版ごと消す命令。`expected_revision` は読んだ最新の版で、間に版が足されていれば
 * 消さない。危険度の低い記録を片付けるためのもので、消したことは監査に残す。
 */
export const catalogDeletionCommandSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(1).max(2147483647),
})
export type CatalogDeletionCommand = z.infer<typeof catalogDeletionCommandSchema>
