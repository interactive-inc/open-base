import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

/** 改行の表し方をそろえてから残す本文。同じ内容のハッシュを端末の違いで変えない。 */
const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll("\r\n", "\n"))

/** 作業を作る依頼。最初の版なので、前提にする版は0に限る。 */
export const taskCreateInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.literal(0),
  reason: z.string().trim().min(1).max(1000),
  id: z.uuid().lowercase(),
  title: z.string().trim().min(1).max(300),
  instructions: content,
  acceptanceCriteria: content,
  assigneeAccountId: zAccountId,
  dueAt: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  previousRevisionId: z.uuid().lowercase().nullable(),
})
