import { z } from "zod"

/** 改行の表し方をそろえてから残す本文。同じ内容のハッシュを端末の違いで変えない。二度そろえても同じになるよう、重なった CR も一つの改行にする。 */
const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll(/(?<!\r)\r+\n/g, "\n"))

/** 成果の根拠の添付。並べた順で内容のハッシュが変わらないよう、識別子の順にそろえる。 */
const evidence = z
  .array(
    z
      .strictObject({
        attachmentId: z.string().min(1).max(64),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .readonly(),
  )
  .refine((items) => new Set(items.map((item) => item.attachmentId)).size === items.length)
  .transform((items) =>
    items.toSorted((left, right) =>
      left.attachmentId < right.attachmentId ? -1 : left.attachmentId > right.attachmentId ? 1 : 0,
    ),
  )
  .readonly()

/** 作業の成果を出す依頼。 */
export const taskResultInputSchema = z.strictObject({
  commandId: z.uuid().lowercase(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
  result: z.strictObject({ summary: content, evidence }),
})
