import { z } from "zod"

/** 改行の表し方をそろえてから残す本文。同じ内容のハッシュを端末の違いで変えない。二度そろえても同じになるよう、重なった CR も一つの改行にする。 */
const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll(/(?<!\r)\r+\n/g, "\n"))

/** 作業を作る依頼。最初の版なので、前提にする版は0に限る。 */
export const taskCreateInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.literal(0),
  reason: z.string().trim().min(1).max(1000),
  id: z.uuid().lowercase(),
  title: z.string().trim().min(1).max(300),
  instructions: content,
  acceptanceCriteria: content,
  assigneeAccountId: z.uuid().lowercase(),
  dueAt: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  previousRevisionId: z.uuid().lowercase().nullable(),
})
